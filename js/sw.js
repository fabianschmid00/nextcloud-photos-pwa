// Fotos service worker: keeps previews (versioned by etag) on the phone and fetches missing
// thumbnails in batches, so scrolling needs one server request per ~40 thumbnails instead of 40.
// The caches belong to one Nextcloud account: the app registers the worker as sw.js?u=<uid>, the cache
// names contain that uid, and every other account's caches are deleted when the worker starts, on a 401
// (logged out) and when the app logs out. Without a uid the worker caches nothing.
const USER = new URL(self.location.href).searchParams.get('u') || '';
const THUMBS = 'fotos-thumbs-v1:' + USER, MAX = 20000;      // 256 px grid squares, ~15 KB each
const LARGE = 'fotos-large-v1:' + USER, MAX_LARGE = 400;     // 1024 px viewer/memories previews
const BATCH_WAIT = 15, BATCH_MAX = 40;

/** delete the preview caches of other accounts (and the old ones without an account), or all of them */
async function dropCaches(all) {
  const keep = all || !USER ? [] : [THUMBS, LARGE];
  for (const k of await caches.keys()) if (k.startsWith('fotos-') && !keep.includes(k)) await caches.delete(k);
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(Promise.all([self.clients.claim(), dropCaches(false).then(trimAll)])));

// --- cache size limits (oldest entries go first); runs on activate and at most hourly
let lastTrim = 0;
async function trim(name, max) {
  const c = await caches.open(name), keys = await c.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - max))) await c.delete(k);
}
function trimAll() {
  lastTrim = Date.now();
  return Promise.all([trim(THUMBS, MAX), trim(LARGE, MAX_LARGE)]).catch(() => {});
}
const maybeTrim = () => { if (Date.now() - lastTrim > 36e5) trimAll(); };

/** cache key without the retry counter the app adds after a failed load */
function keyOf(u) {
  const k = new URL(u); k.searchParams.delete('r');
  return k.toString();
}

// --- batching of thumbnail misses via Memories' multipreview endpoint
let queue = [], timer = 0;
function batchFetch(u, req) {
  return new Promise(resolve => {
    queue.push({ u, req, resolve });
    if (queue.length >= BATCH_MAX) flush();
    else if (!timer) timer = setTimeout(flush, BATCH_WAIT);
  });
}
async function flush() {
  clearTimeout(timer); timer = 0;
  const items = queue; queue = [];
  if (!items.length) return;
  const got = new Map();
  try {
    const files = items.map((it, i) => ({ reqid: i, fileid: +it.u.pathname.split('/').pop(), x: +it.u.searchParams.get('x'), y: +it.u.searchParams.get('y'), a: it.u.searchParams.get('a') === '1' ? '1' : '0' }));
    const base = items[0].u.pathname.replace(/\/image\/preview\/\d+$/, '/image/multipreview');
    const res = await fetch(base, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ files }) });
    if (res.status === 401) await dropCaches(true);
    if (res.ok) {
      const buf = new Uint8Array(await res.arrayBuffer()), dec = new TextDecoder();
      for (let i = 0; i < buf.length;) {
        const jl = buf[i], meta = JSON.parse(dec.decode(buf.subarray(i + 1, i + 1 + jl)));
        const start = i + 1 + jl;
        got.set(+meta.reqid, new Response(buf.slice(start, start + meta.len), { status: 200, headers: { 'Content-Type': meta.type || 'image/jpeg' } }));
        i = start + meta.len;
      }
    }
  } catch (e) { /* fall back to single requests below */ }
  const c = await caches.open(THUMBS);
  items.forEach((it, i) => {
    const r = got.get(i);
    if (r) { c.put(keyOf(it.u), r.clone()); it.resolve(r); }
    else it.resolve(single(it.req, THUMBS)); // not in the batch answer (e.g. no preview yet): normal request
  });
  maybeTrim();
}
async function single(req, name) {
  const res = await fetch(req);
  if (res.status === 401) await dropCaches(true); // session gone: nothing of this account stays on the device
  else if (res.ok && res.status === 200) caches.open(name).then(c => c.put(keyOf(req.url), res.clone()));
  return res;
}

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || !USER) return;
  const u = new URL(r.url);
  if (u.origin !== location.origin || !/\/apps\/memories\/api\/image\/preview\/\d+$/.test(u.pathname) || !u.searchParams.get('c')) return;
  const x = u.searchParams.get('x');
  const small = x === '256' || x === '512', large = x === '1024';
  if (!small && !large) return;
  e.respondWith((async () => {
    const name = small ? THUMBS : LARGE;
    const hit = await (await caches.open(name)).match(keyOf(u));
    if (hit) return hit;
    if (small) return batchFetch(u, r);
    const res = await single(r, LARGE);
    maybeTrim();
    return res;
  })());
});
