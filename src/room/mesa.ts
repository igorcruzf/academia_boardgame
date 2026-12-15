/*
 * Ponte com a Mesa da Igoteca (mesa.js, na raiz do site): QR code da sala, estante e troca de jogo
 * com a mesa inteira. É um arquivo só para todos os jogos; se não carregar, o Academia segue sem ele.
 */
import { useEffect, useRef } from 'react';
import { uuid } from '../game/ids';
import { DEFAULT_SETTINGS, GameEvent, RoomState } from '../game/types';
import { storage } from '../storage';
import type { RoomApi } from './context';
import { roomLink } from './share';

interface Person {
  id: string;
  name: string;
}

interface MesaView {
  code: string;
  achou: boolean;
  ligado: boolean;
  eu: Person | null;
  host: Person | null;
  gente: Person[];
  goto: { id: string; ts: number; by: string; game: string; code: string } | null;
  passe: { id: string; by: string; to: string } | null;
}

export interface MesaSource {
  subscribe(listener: () => void): () => void;
  ver(): MesaView;
  ir(game: string, code: string): void;
  cancela(): void;
  passa(playerId: string): void;
}

interface Mesa {
  conecta(id: string, source: MesaSource, options: { convite: string }): void;
  desconecta(): void;
  /** Abre o QR code da sala; false se não há sala conectada. */
  convite(): boolean;
  estante(): boolean;
  /** Pergunta e, se sim, passa a organização da sala. */
  passa(playerId: string): void;
  chegada(id: string): { code: string; nome: string; cria: boolean } | null;
}

declare global {
  interface Window {
    Mesa?: Mesa;
  }
}

export const GAME_ID = 'academia';

export const mesa = (): Mesa | undefined => window.Mesa;

/**
 * A mesa veio de outro jogo: este aparelho já entra na sala nova, com o mesmo nome e sem passar pela
 * tela de entrada. Chamado uma vez, antes de o React montar.
 */
export function arriveWithTable() {
  const trip = mesa()?.chegada(GAME_ID);
  if (!trip) return;
  const session = storage.getSession();
  if (session?.code !== trip.code) {
    const playerId = uuid();
    if (trip.cria) {
      const now = Date.now();
      const { points } = DEFAULT_SETTINGS;
      const initial: GameEvent[] = [
        { id: uuid(), ts: now, by: playerId, type: 'player_joined', playerId, name: trip.nome },
        // As mesmas regras que a tela inicial sugere a quem cria a sala.
        { id: uuid(), ts: now + 1, by: playerId, type: 'settings_set', settings: { deck: 'app', voting: 'spoken', showTexts: DEFAULT_SETTINGS.showTexts, points: { ...points } } },
      ];
      storage.saveEvents(trip.code, initial);
    }
    storage.setSession({ code: trip.code, playerId, name: trip.nome });
    storage.setLastName(trip.nome);
  }
  const hash = `#/sala/${trip.code}`;
  if (window.location.hash !== hash) window.location.hash = hash;
}

/** Quem organiza: quem recebeu o papel ou quem criou a sala, se está com o app aberto; senão, o primeiro a chegar que está. */
export function tableHost(state: RoomState, isOnline: (id: string) => boolean, presenceReady: boolean): Person | null {
  const chosen = state.players.find((p) => p.id === state.hostPass?.to);
  if (chosen && (!presenceReady || isOnline(chosen.id))) return chosen;
  const creator = state.players.find((p) => p.id === state.createdBy);
  // Nos primeiros segundos ainda não dá para saber quem está com o app aberto.
  if (creator && (!presenceReady || isOnline(creator.id))) return creator;
  return state.players.find((p) => isOnline(p.id)) ?? creator ?? state.players[0] ?? null;
}

/** Liga a sala aberta na Mesa (QR code, estante e troca de jogo). */
export function useTable(room: RoomApi) {
  const latest = useRef(room);
  const listeners = useRef(new Set<() => void>());

  useEffect(() => {
    latest.current = room;
    listeners.current.forEach((l) => l());
  });

  const { code, playerId } = room;
  useEffect(() => {
    const m = mesa();
    if (!m) return;
    const source: MesaSource = {
      subscribe(listener) {
        const all = listeners.current;
        all.add(listener);
        return () => void all.delete(listener);
      },
      ver() {
        const { state, me, isOnline, presenceReady } = latest.current;
        const { moved } = state;
        return {
          code,
          achou: true,
          ligado: latest.current.status === 'online',
          eu: me && !me.removed ? me : null,
          host: tableHost(state, isOnline, presenceReady),
          // quem já saiu continua no placar, mas não está na mesa
          gente: presenceReady ? state.players.filter((p) => isOnline(p.id) || p.id === me?.id) : state.players,
          goto: moved ? { id: moved.id, ts: moved.ts, by: moved.by, game: moved.to, code: moved.code } : null,
          passe: state.hostPass ?? null,
        };
      },
      ir: (to, newCode) => latest.current.dispatch({ type: 'table_moved', to, code: newCode }),
      passa: (id) => latest.current.dispatch({ type: 'host_passed', playerId: id }),
      cancela: () => latest.current.dispatch({ type: 'table_moved', to: '', code: '' }),
    };
    m.conecta(GAME_ID, source, { convite: roomLink(code) });
    return () => m.desconecta();
  }, [code, playerId]);
}
