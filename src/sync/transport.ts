import mqtt, { MqttClient } from 'mqtt';

export type TransportStatus = 'connecting' | 'online' | 'offline';

export interface TransportHandlers {
  onConnect(): void;
  onMessage(topic: string, payload: Uint8Array): void;
  onStatus(status: TransportStatus): void;
}

/** Conexão com um broker MQTT via WebSocket, com reconexão exponencial. */
export class MqttTransport {
  private client?: MqttClient;
  private retryDelay = 1000;
  status: TransportStatus = 'connecting';

  constructor(
    readonly url: string,
    private readonly topics: string[],
    private readonly handlers: TransportHandlers,
  ) {}

  start() {
    const client = mqtt.connect(this.url, {
      clientId: 'acd_' + Math.random().toString(36).slice(2, 12),
      clean: true,
      keepalive: 30,
      connectTimeout: 10_000,
      reconnectPeriod: this.retryDelay,
      protocolVersion: 4,
    });
    this.client = client;

    client.on('connect', () => {
      this.retryDelay = 1000;
      client.options.reconnectPeriod = this.retryDelay;
      client.subscribe(this.topics, { qos: 1 }, (err) => {
        if (err) return;
        this.setStatus('online');
        this.handlers.onConnect();
      });
    });
    client.on('message', (topic, payload) => this.handlers.onMessage(topic, payload));
    client.on('close', () => {
      this.setStatus('offline');
      // Backoff: 1s, 2s, 4s… até 30s, para não martelar um broker fora do ar.
      this.retryDelay = Math.min(this.retryDelay * 2, 30_000);
      client.options.reconnectPeriod = this.retryDelay;
    });
    client.on('reconnect', () => this.setStatus('connecting'));
    client.on('error', () => {
      /* tratado em 'close' */
    });
  }

  /** Força reconexão imediata (ex.: o app voltou para o primeiro plano). */
  nudge() {
    if (this.client && !this.client.connected && !this.client.disconnecting) {
      this.retryDelay = 1000;
      this.client.options.reconnectPeriod = this.retryDelay;
      this.client.reconnect();
    }
  }

  publish(topic: string, payload: Uint8Array, retain = false) {
    if (!this.client?.connected) return;
    this.client.publish(topic, payload as unknown as Buffer, { qos: 1, retain });
  }

  stop() {
    this.client?.end(true);
    this.client = undefined;
  }

  private setStatus(status: TransportStatus) {
    if (status === this.status) return;
    this.status = status;
    this.handlers.onStatus(status);
  }
}
