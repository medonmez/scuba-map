// Scuba Map service worker: çevrimdışı çalışma + delta harita önbelleği.
// Yalnız statik yayında kaydedilir (js/pwa.js). tools/build-static.mjs aşağıdaki üç satırı doldurur:
// VERSION paketin içerik özeti, ASSETS uygulama kabuğu + katalog + önizlemeler,
// MAP_ASSETS ise resmî harita JSON'ları ve içerik özetleri (güncellemede yalnız değişen haritalar iner).
const VERSION = 'dev';
const ASSETS = [];
const MAP_ASSETS = [];

const APP_CACHE = `scuba-map-app-${VERSION}`;
const MAPS_CACHE = 'scuba-map-maps-v1';
const scopeUrl = (p) => new URL(p, self.registration.scope).href;
const mapKeyUrl = (path, hash) => scopeUrl(`${path}?v=${hash}`);

// İstek yolundan (kök göreli) harita özetine hızlı erişim
const MAP_BY_URL = new Map();
function ensureMapIndex() {
  if (MAP_BY_URL.size || !MAP_ASSETS.length) return;
  for (const m of MAP_ASSETS) MAP_BY_URL.set(scopeUrl(m.path), m);
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const appCache = await caches.open(APP_CACHE);
    await appCache.addAll(ASSETS.map((a) => new Request(scopeUrl(a), { cache: 'reload' })));
    // Resmî haritalar delta önbelleğinde: yalnız yeni ya da içeriği değişmiş haritalar indirilir
    if (MAP_ASSETS.length) {
      const mapsCache = await caches.open(MAPS_CACHE);
      await Promise.all(MAP_ASSETS.map(async ({ path, hash }) => {
        const key = mapKeyUrl(path, hash);
        if (await mapsCache.match(key)) return;
        const res = await fetch(new Request(scopeUrl(path), { cache: 'reload' }));
        if (!res.ok) throw new Error(`Harita indirilemedi: ${path}`);
        await mapsCache.put(key, res);
      }));
    }
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) {
      if (k.startsWith('scuba-map-') && k !== APP_CACHE && k !== MAPS_CACHE) await caches.delete(k);
    }
    if (MAP_ASSETS.length) {
      const mapsCache = await caches.open(MAPS_CACHE);
      const keep = new Set(MAP_ASSETS.map(({ path, hash }) => mapKeyUrl(path, hash)));
      for (const req of await mapsCache.keys()) {
        if (!keep.has(req.url)) await mapsCache.delete(req);
      }
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => { if (e.data === 'skipWaiting') self.skipWaiting(); });

// Uygulama kabuğu APP_CACHE'ten, resmî haritalar versiyonlu anahtarla MAPS_CACHE'ten döner.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.includes('/api/')) return;
  ensureMapIndex();
  const cleanUrl = `${url.origin}${url.pathname}`;
  const mapEntry = MAP_BY_URL.get(cleanUrl);
  if (mapEntry) {
    e.respondWith((async () => {
      const mapsCache = await caches.open(MAPS_CACHE);
      const key = mapKeyUrl(mapEntry.path, mapEntry.hash);
      const hit = await mapsCache.match(key);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') mapsCache.put(key, res.clone());
      return res;
    })());
    return;
  }
  e.respondWith((async () => {
    const cache = await caches.open(APP_CACHE);
    const key = req.mode === 'navigate' ? scopeUrl('./') : req;
    const hit = await cache.match(key, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok && res.type === 'basic' && req.mode !== 'navigate') cache.put(req, res.clone());
    return res;
  })());
});
