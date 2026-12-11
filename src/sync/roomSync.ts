import { deriveState } from '../game/reducer';
import { GameEvent, NewEvent, RoomState } from '../game/types';
import { uuid } from '../game/ids';
import { isValidEvent } from '../game/validate';
import { storage } from '../storage';
import { BROKERS } from './config';
import { deriveKey, open, seal, topicFor } from './crypto';
import { MqttTransport } from './transport';

type WireMessage =
  | { t: 'ev'; from: string; events: GameEvent[] }
  | { t: 'hello'; from: string; have: string[] }
  /** Sinal de presença efêmero (não entra no log). */
  | { t: 'here'; from: string; playerId: string };

const PRESENCE_EVERY_MS = 20_000;
const PRESENCE_TTL_MS = 50_000;

export type SyncStatus = 'connecting' | 'online' | 'offline';

interface Link {
  transport: MqttTransport;
  /** Ids presentes no snapshot retido deste broker (para não republicar à toa). */
  snapshotIds: Set<string>;
}

/**
 * Sincroniza o log de eventos de uma sala entre aparelhos.
 *
 * - O log é salvo no localStorage: recarregar a página nunca perde nada.
 * - Cada broker guarda um "snapshot" retido com o log completo, para quem entra depois.
 * - Ao conectar, cada aparelho manda o que tem e pede o que falta ("hello").
 * - Mesclar é união por id, então mensagens duplicadas ou fora de ordem são inofensivas.
 */
export class RoomSync {
  private readonly events = new Map<string, GameEvent>();
  private readonly listeners = new Set<() => void>();
  private readonly clientId = uuid();
  private links: Link[] = [];
  private key?: CryptoKey;
  private topicMsg = '';
  private topicSnap = '';
  private state: RoomState;
  private maxTs = 0;
  private saveTimer?: number;
  private snapshotTimer?: number;
  private lastHelloAt = 0;
  private stopped = false;
  private run = 0;
  private readonly lastSeen = new Map<string, number>();
  private online: string[] = [];
  private presenceTimer?: number;
  private firstOnlineAt = 0;
  /** Já houve tempo de receber os sinais de presença dos outros (evita falso "offline"). */
  presenceReady = false;

  status: SyncStatus = 'connecting';
  /** Recebeu algum dado de outro aparelho/broker nesta sessão. */
  receivedRemote = false;

  constructor(
    readonly code: string,
    private readonly playerId: string,
  ) {
    for (const ev of storage.loadEvents(code)) this.addLocal(ev);
    this.state = deriveState(this.events.values());
  }

  getState = () => this.state;
  /** Ids dos jogadores vistos recentemente (referência estável até mudar). */
  getOnline = () => this.online;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  async start() {
    const run = ++this.run;
    this.stopped = false;
    this.key = await deriveKey(this.code);
    const base = await topicFor(this.code);
    // StrictMode/desmontagem rápida: só a última chamada de start() continua.
    if (this.stopped || run !== this.run) return;
    this.topicMsg = base + '/m';
    this.topicSnap = base + '/s';

    this.links = BROKERS.map((url) => {
      const link: Link = { snapshotIds: new Set(), transport: undefined as unknown as MqttTransport };
      link.transport = new MqttTransport(url, [this.topicMsg, this.topicSnap], {
        onConnect: () => this.handleConnect(link),
        onMessage: (topic, payload) => void this.handleMessage(link, topic, payload),
        onStatus: () => this.updateStatus(),
      });
      return link;
    });
    this.links.forEach((l) => l.transport.start());
    this.presenceTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') this.announce();
      this.refreshOnline();
    }, PRESENCE_EVERY_MS / 2);
    this.refreshOnline();

    document.addEventListener('visibilitychange', this.handleWake);
    window.addEventListener('online', this.handleWake);
    window.addEventListener('pagehide', this.flush);
  }

  stop() {
    this.stopped = true;
    this.run++;
    this.flush();
    window.clearTimeout(this.snapshotTimer);
    window.clearInterval(this.presenceTimer);
    this.links.forEach((l) => l.transport.stop());
    this.links = [];
    document.removeEventListener('visibilitychange', this.handleWake);
    window.removeEventListener('online', this.handleWake);
    window.removeEventListener('pagehide', this.flush);
  }

  /** Cria um evento local, aplica imediatamente e transmite. */
  dispatch(partial: NewEvent): GameEvent {
    const ts = Math.max(Date.now(), this.maxTs + 1);
    const ev = { ...partial, id: uuid(), ts, by: this.playerId } as GameEvent;
    this.merge([ev]);
    this.flush(); // ação do próprio usuário: persiste na hora (sobrevive a um F5 imediato)
    void this.broadcast({ t: 'ev', from: this.clientId, events: [ev] });
    this.scheduleSnapshot(400);
    return ev;
  }

  // ---------------------------------------------------------------------------

  private addLocal(ev: GameEvent): boolean {
    if (this.events.has(ev.id)) return false;
    this.events.set(ev.id, ev);
    if (ev.ts > this.maxTs) this.maxTs = ev.ts;
    return true;
  }

  private merge(incoming: GameEvent[]): boolean {
    let changed = false;
    for (const ev of incoming) changed = this.addLocal(ev) || changed;
    if (changed) {
      this.state = deriveState(this.events.values());
      this.scheduleSave();
      this.emit();
      this.refreshOnline();
    }
    return changed;
  }

  private emit() {
    this.listeners.forEach((l) => l());
  }

  private updateStatus() {
    const statuses = this.links.map((l) => l.transport.status);
    const next: SyncStatus = statuses.includes('online')
      ? 'online'
      : statuses.includes('connecting') && navigator.onLine
        ? 'connecting'
        : 'offline';
    if (next !== this.status) {
      this.status = next;
      this.emit();
    }
  }

  private lastAnnounce = 0;

  /** Avisa aos outros que este jogador está com o app aberto. */
  private announce(force = false) {
    // Quem só está espiando a sala (tela de entrada) não aparece como online.
    if (!this.state.playersById[this.playerId]) return;
    if (!force && Date.now() - this.lastAnnounce < PRESENCE_EVERY_MS - 1000) return;
    this.lastAnnounce = Date.now();
    void this.broadcast({ t: 'here', from: this.clientId, playerId: this.playerId });
  }

  private refreshOnline() {
    const now = Date.now();
    const ids = [...this.lastSeen.entries()]
      .filter(([id, at]) => id !== this.playerId && now - at < PRESENCE_TTL_MS)
      .map(([id]) => id);
    if (this.state.playersById[this.playerId]) ids.push(this.playerId);
    ids.sort();
    const ready = !!this.firstOnlineAt && now - this.firstOnlineAt > PRESENCE_TTL_MS;
    if (ids.join() !== this.online.join() || ready !== this.presenceReady) {
      this.online = ids;
      this.presenceReady = ready;
      this.emit();
    }
  }

  private handleConnect(link: Link) {
    if (!this.firstOnlineAt) this.firstOnlineAt = Date.now();
    this.updateStatus();
    this.announce(true);
    void this.sendTo(link, { t: 'hello', from: this.clientId, have: [...this.events.keys()] });
    if (this.events.size) {
      void this.sendTo(link, { t: 'ev', from: this.clientId, events: [...this.events.values()] });
    }
  }

  private async handleMessage(link: Link, topic: string, payload: Uint8Array) {
    if (!this.key || payload.byteLength === 0) return;
    const msg = (await open(this.key, payload)) as WireMessage | undefined;
    if (!msg || typeof msg !== 'object') return;

    if (msg.t === 'ev' && Array.isArray(msg.events)) {
      const valid = msg.events.filter(isValidEvent);
      if (topic === this.topicSnap) link.snapshotIds = new Set(valid.map((e) => e.id));
      if (msg.from === this.clientId) return;
      if (valid.length && !this.receivedRemote) {
        this.receivedRemote = true;
        this.emit();
      }
      const changed = this.merge(valid);
      // Alguém trouxe novidade ou o snapshot está desatualizado: atualiza (com atraso aleatório
      // para que vários aparelhos não republiquem ao mesmo tempo).
      if (changed || topic === this.topicSnap) this.scheduleSnapshot(1500 + Math.random() * 2500);
      return;
    }

    if (msg.t === 'here' && typeof msg.playerId === 'string' && msg.from !== this.clientId) {
      this.lastSeen.set(msg.playerId, Date.now());
      this.refreshOnline();
      return;
    }

    if (msg.t === 'hello' && Array.isArray(msg.have) && msg.from !== this.clientId) {
      if (!this.receivedRemote) {
        this.receivedRemote = true;
        this.emit();
      }
      const theirs = new Set(msg.have);
      const missing = [...this.events.values()].filter((e) => !theirs.has(e.id));
      if (missing.length) {
        window.setTimeout(
          () => void this.sendTo(link, { t: 'ev', from: this.clientId, events: missing }),
          100 + Math.random() * 500,
        );
      }
      // Eles têm algo que eu não tenho: peço também (com limite de frequência).
      if (msg.have.some((id) => !this.events.has(id)) && Date.now() - this.lastHelloAt > 3000) {
        this.lastHelloAt = Date.now();
        void this.sendTo(link, { t: 'hello', from: this.clientId, have: [...this.events.keys()] });
      }
    }
  }

  private scheduleSnapshot(delay: number) {
    window.clearTimeout(this.snapshotTimer);
    this.snapshotTimer = window.setTimeout(() => void this.publishSnapshots(), delay);
  }

  private async publishSnapshots() {
    if (!this.key || !this.events.size) return;
    const ids = [...this.events.keys()];
    const outdated = this.links.filter(
      (l) => l.transport.status === 'online' && ids.some((id) => !l.snapshotIds.has(id)),
    );
    if (!outdated.length) return;
    const payload = await seal(this.key, { t: 'ev', from: this.clientId, events: [...this.events.values()] });
    for (const link of outdated) {
      link.transport.publish(this.topicSnap, payload, true);
      link.snapshotIds = new Set(ids);
    }
  }

  private async broadcast(msg: WireMessage) {
    if (!this.key) return;
    const payload = await seal(this.key, msg);
    this.links.forEach((l) => l.transport.publish(this.topicMsg, payload));
  }

  private async sendTo(link: Link, msg: WireMessage) {
    if (!this.key) return;
    link.transport.publish(this.topicMsg, await seal(this.key, msg));
  }

  private handleWake = () => {
    if (document.visibilityState !== 'visible') {
      this.flush();
      return;
    }
    // Celular voltou do bloqueio: reconecta já e pede o que perdeu.
    this.announce(true);
    this.links.forEach((l) => {
      l.transport.nudge();
      if (l.transport.status === 'online') this.handleConnect(l);
    });
  };

  private scheduleSave() {
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(this.flush, 250);
  }

  private flush = () => {
    window.clearTimeout(this.saveTimer);
    storage.saveEvents(this.code, [...this.events.values()]);
  };
}
