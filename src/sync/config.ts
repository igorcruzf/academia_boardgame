/**
 * Brokers MQTT usados como "retransmissores burros". O app se conecta a TODOS ao mesmo tempo
 * e publica em todos: se um cair (ou estiver acordando, como o Render gratuito), os outros
 * seguram a partida. O estado de verdade fica nos aparelhos, então nenhum broker precisa
 * guardar nada para sempre.
 *
 * Pode ser sobrescrito com VITE_MQTT_BROKERS (lista separada por vírgula).
 */
const DEFAULT_BROKERS = [
  // Broker próprio (repositório academia_boardgame_backend). Opcional.
  'wss://academia-4oto.onrender.com/mqtt',
  // Brokers públicos gratuitos — o app funciona só com eles, sem backend nenhum.
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];

export const BROKERS: string[] = (import.meta.env.VITE_MQTT_BROKERS as string | undefined)
  ?.split(',')
  .map((s) => s.trim())
  .filter(Boolean) ?? DEFAULT_BROKERS;
