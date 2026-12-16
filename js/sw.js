// Fotos service worker: keeps thumbnails (versioned by etag) on the phone for instant scrolling.
const THUMBS = 'fotos-thumbs-v1', MAX = 6000;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
let puts = 0;
async function trim() {
  const c = await caches.open(THUMBS), keys = await c.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX))) await c.delete(k);
}
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== location.origin || !/\/apps\/memories\/api\/image\/preview\//.test(u.pathname) || !u.searchParams.get('c') || !['256', '512'].includes(u.searchParams.get('x'))) return;
  e.respondWith((async () => {
    const c = await caches.open(THUMBS);
    const hit = await c.match(r);
    if (hit) return hit;
    const res = await fetch(r);
    if (res.ok && res.status === 200) { c.put(r, res.clone()); if (++puts % 200 === 0) trim(); }
    return res;
  })());
});
