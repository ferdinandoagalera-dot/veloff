const CACHE = 'veloff-v70';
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
  './js/api.js',
  './js/audio.js',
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
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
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

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(req, { ignoreSearch: true });
          if (cached) return cached;
          return caches.match(isLivePage(url.pathname) ? './live.html' : './index.html');
        })
    );
    return;
  }

  // Rede primeiro: com internet, o app sempre usa a versão publicada; sem internet, usa a cache.
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200 && (res.type === 'basic' || res.type === 'default')) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((cached) => cached || Response.error()))
  );
});
