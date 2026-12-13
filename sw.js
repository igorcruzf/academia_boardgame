// Service worker: permite abrir/recarregar o app sem internet (o jogo continua local
// e sincroniza quando a conexão voltar).
// - Página (navegação): rede primeiro, cache como reserva.
// - Arquivos com hash (/assets/): cache primeiro (nunca mudam).
// - Fontes do Google: cache primeiro, atualizando em segundo plano.
// Lista de arquivos do build, preenchida pelo vite.config.ts (vazia no modo dev).
const ASSETS = ["assets/card-back-DSQtBQ1Z.webp","assets/crown-beNReG6s.png","assets/index-DZYTynap.js","assets/palavras-j57A1zRT.js","assets/RoomRoute-C-huMJDq.js"];
const CACHE = 'academia-v2-' + "122e115b33";
const BASE = new URL(self.registration.scope).pathname;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll([BASE, BASE + 'manifest.json', ...ASSETS.map((a) => BASE + a)])),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(BASE, response.clone());
    return response;
  } catch {
    return (await cache.match(BASE)) || Response.error();
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  const update = fetch(request)
    .then((response) => {
      if (response.ok || response.type === 'opaque') cache.put(request, response.clone());
      return response;
    })
    .catch(() => undefined);
  return cached || (await update) || Response.error();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (request.mode === 'navigate' && url.pathname.startsWith(BASE)) {
    event.respondWith(networkFirst(request));
  } else if (
    (url.origin === self.location.origin && url.pathname.startsWith(BASE)) ||
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com'
  ) {
    event.respondWith(cacheFirst(request));
  }
});
