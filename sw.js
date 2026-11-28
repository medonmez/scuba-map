// Scuba Map service worker: çevrimdışı çalışma.
// Yalnız statik yayında kaydedilir (js/pwa.js). tools/build-static.mjs aşağıdaki iki satırı doldurur:
// VERSION paketin içerik özeti, ASSETS paketteki tüm dosyalar. Sürüm değişince yeni önbellek kurulur;
// sayfa "Güncelleme var" der ve kullanıcı onaylayınca yeni sürüme geçer.
const VERSION = 'dev';
const ASSETS = [];

const CACHE = `scuba-map-${VERSION}`;
const scopeUrl = (p) => new URL(p, self.registration.scope).href;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((a) => new Request(scopeUrl(a), { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('scuba-map-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => { if (e.data === 'skipWaiting') self.skipWaiting(); });

// Her şey önbellekten: haritalar da sürüme dahil olduğu için sürüm içinde tutarlıdır.
// Önbellekte olmayan aynı kökenli dosyalar ağdan gelir ve önbelleğe eklenir.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.includes('/api/')) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = req.mode === 'navigate' ? scopeUrl('./') : req;
    const hit = await cache.match(key, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok && res.type === 'basic' && req.mode !== 'navigate') cache.put(req, res.clone());
    return res;
  })());
});
