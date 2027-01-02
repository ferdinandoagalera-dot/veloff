const CACHE = 'veloff-v81';
// Motor de voz offline: cache própria, que sobrevive às atualizações do app. Trocar o nome ao trocar o arquivo.
const VOICE_CACHE = 'veloff-voz-1';
const PRECACHE = [
  './',
  './index.html',
  './live.html',
  './styles.css',
  './live.css',
  './app.js',
  './live.js',
  './manifest.webmanifest',
  './js/util.js',
  './js/store.js',
  './js/stages.js',
  './js/api.js',
  './js/audio.js',
  './js/odometer.js',
  './js/photos.js',
  './js/voice-gate.js',
  './js/voice-words.js',
  './js/voice-offline.js',
  './js/voice-worker.js',
  './js/voice-worklet.js',
  './fonts/oswald-700-latin.woff2',
  './fonts/rokkitt-700-latin.woff2',
  './fonts/graduate-400-latin.woff2',
  './fonts/alfa-slab-one-400-latin.woff2',
  './vendor/leaflet/leaflet.js',
  './vendor/leaflet/leaflet.css',
  './vendor/leaflet/images/layers.png',
  './vendor/leaflet/images/layers-2x.png',
  './vendor/leaflet/images/marker-icon.png',
  './vendor/leaflet/images/marker-icon-2x.png',
  './vendor/leaflet/images/marker-shadow.png',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE && key !== VOICE_CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

function isLivePage(pathname) {
  return /^(\/veloff)?\/live\/[^/]+\/?$/.test(pathname) || pathname === '/live.html' || pathname === '/veloff/live.html';
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/veloff/api/')) return;
  // Painel admin sempre da rede: nunca servir uma versão antiga da cache.
  if (/(^|\/)admin(\.html|\.js)?\/?$/.test(url.pathname)) return;
  // Site institucional: sempre da rede e fora da cache do app (o atalho do app abre direto no velocímetro).
  if (/(^|\/)site(\/|$)/.test(url.pathname)) return;

  if (url.pathname.includes('/vendor/vosk/')) {
    // O modelo (31 MB) já fica no IndexedDB do motor de voz: não duplicar na cache.
    if (!url.pathname.endsWith('.js')) return;
    event.respondWith((async () => {
      const cache = await caches.open(VOICE_CACHE);
      const cached = await cache.match(req);
      if (cached) return cached;
      const res = await fetch(req);
      if (res.ok) await cache.put(req, res.clone());
      return res;
    })());
    return;
  }

  // Rede primeiro, mas se o servidor local demorar (ex.: app em segundo plano no celular)
  // responde na hora com a cache e atualiza em segundo plano.
  const NET_TIMEOUT_MS = 700;
  const cacheLookup = async (fallbackUrl) =>
    (await caches.match(req, { ignoreSearch: true })) || (fallbackUrl ? await caches.match(fallbackUrl) : null);

  function networkFirst(fallbackUrl) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (res) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(res);
      };
      const timer = setTimeout(async () => {
        const cached = await cacheLookup(fallbackUrl);
        if (cached) finish(cached);
      }, NET_TIMEOUT_MS);
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy));
          }
          finish(res);
        })
        .catch(async () => {
          const cached = await cacheLookup(fallbackUrl);
          finish(cached || Response.error());
        });
    });
  }

  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(isLivePage(url.pathname) ? './live.html' : './index.html'));
    return;
  }

  event.respondWith(networkFirst());
});
