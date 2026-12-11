// Broker MQTT local para testes/desenvolvimento (mesmo papel do academia_boardgame_backend).
import http from 'node:http';
import aedes from 'aedes';
import { WebSocketServer, createWebSocketStream } from 'ws';

export async function startBroker(port) {
  const broker = aedes.createBroker();
  const server = http.createServer((_, res) => res.end('ok'));
  const wss = new WebSocketServer({ server, handleProtocols: (p) => (p.has('mqtt') ? 'mqtt' : false) });
  wss.on('connection', (ws, req) => broker.handle(createWebSocketStream(ws), req));
  await new Promise((r) => server.listen(port, r));
  return {
    close: () =>
      new Promise((resolve) => {
        for (const c of wss.clients) c.terminate();
        wss.close();
        broker.close(() => server.close(() => resolve()));
      }),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT ?? 3901);
  await startBroker(port);
  console.log(`broker em ws://localhost:${port}/mqtt`);
}
