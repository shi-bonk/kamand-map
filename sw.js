/* Service worker: offline app shell, fresh data when online, cached map tiles. */
const VERSION = 'v4';
const SHELL = `shell-${VERSION}`;
const DATA = `data-${VERSION}`;
const TILES = 'tiles-v1';
const MAX_TILES = 3000; // vector + terrain tiles a student has actually viewed

const SHELL_FILES = [
  './', 'index.html', 'illus.css', 'illus.js', 'icons.js', 'manifest.webmanifest',
  'vendor/fonts/bebas-neue.woff2', 'icons/icon.svg', 'icons/icon-192.png',
  'data/places.geojson', 'data/bus.json', 'data/poi.json', 'data/unplaced.json',
  'data/scenes/kamand.json', 'data/scenes/road.json', 'data/scenes/mandi.json', 'data/scenes/route.json',
  // live 3D map (tiles are cached separately as they are viewed)
  'live.html', 'live.js', 'styles.css',
  'vendor/maplibre/maplibre-gl.mjs', 'vendor/maplibre/maplibre-gl-worker.mjs', 'vendor/maplibre/maplibre-gl.css',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => ![SHELL, DATA, TILES].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function trimTiles() {
  const cache = await caches.open(TILES);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_TILES; i++) await cache.delete(keys[i]);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Map style, vector tiles, fonts, sprites and terrain: cache-first, filled as the student browses.
  const isTiles = url.hostname === 'tiles.openfreemap.org' || url.pathname.startsWith('/elevation-tiles-prod/');
  if (isTiles && url.pathname.startsWith('/styles/')) {
    // Style JSON: network-first so style updates arrive, cache for offline.
    e.respondWith(fetch(req).then((res) => { caches.open(TILES).then((c) => c.put(req, res.clone())); return res; })
      .catch(() => caches.match(req)));
    return;
  }
  if (isTiles) {
    e.respondWith((async () => {
      const cache = await caches.open(TILES);
      const hit = await cache.match(req);
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res.ok || res.type === 'opaque') { cache.put(req, res.clone()); trimTiles(); }
        return res;
      } catch { return new Response('', { status: 504 }); }
    })());
    return;
  }

  if (url.origin !== location.origin) return;

  // Place and bus data: network-first so fixes show up immediately, cache as fallback.
  if (url.pathname.includes('/data/')) {
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        const cache = await caches.open(DATA);
        cache.put(req, res.clone());
        return res;
      } catch {
        return (await caches.match(req, { ignoreSearch: true })) || new Response('{}', { status: 503 });
      }
    })());
    return;
  }

  // App shell: stale-while-revalidate.
  e.respondWith((async () => {
    const cache = await caches.open(SHELL);
    const hit = await cache.match(req, { ignoreSearch: true });
    const net = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
    return hit || (await net) || (req.mode === 'navigate' ? cache.match('index.html') : new Response('', { status: 504 }));
  })());
});
