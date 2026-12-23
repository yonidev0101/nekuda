/* Nekuda service worker: what makes the site open like an app.
   - The page itself (a navigation) comes from the network whenever there is one, so a new version
     is never stuck behind an old copy; without a network the last copy opens.
   - The site's own files (css, js, py, icons) are served from the copy here and refreshed behind
     the scenes; a new version names them with a new ?v= anyway.
   - The engine (Pyodide, PyMuPDF, fonts) lives at fixed, versioned addresses: once kept here it is
     never downloaded again, which is what makes the second visit fast.
   - Nothing under /api/ is ever kept: nikud, OCR and the counters always go to the network. */
const VERSION = 'nekuda-2026-12-23';
const PAGES = VERSION + ':pages', FILES = VERSION + ':files', ENGINE = 'nekuda-engine-1';

/* the engine and the page shell, fetched as soon as the app is installed so the first real
   document does not wait for them */
const ENGINE_URLS = [
  'https://cdn.jsdelivr.net/pyodide/v0.28.3/full/pyodide.js',
  'https://cdn.jsdelivr.net/pyodide/v0.28.3/full/pyodide.asm.js',
  'https://cdn.jsdelivr.net/pyodide/v0.28.3/full/pyodide.asm.wasm',
  'https://cdn.jsdelivr.net/pyodide/v0.28.3/full/python_stdlib.zip',
  'https://cdn.jsdelivr.net/pyodide/v0.28.3/full/pyodide-lock.json',
  'https://files.pythonhosted.org/packages/58/8c/d897dcd32a25b58186c968b15ce4324ca029e9d96460de12325314e390be/pymupdf-1.28.2-cp313-abi3-pyemscripten_2025_0_wasm32.whl',
];
const isEngine = u => (u.hostname === 'cdn.jsdelivr.net' || u.hostname === 'files.pythonhosted.org' || u.hostname === 'fonts.gstatic.com');

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const pages = await caches.open(PAGES);
    await pages.add(new Request('/', { cache: 'reload' })).catch(() => {});
    /* the engine is warmed one file at a time and never blocks the install */
    caches.open(ENGINE).then(async c => { for (const u of ENGINE_URLS) if (!await c.match(u)) await c.add(new Request(u, { mode: 'cors' })).catch(() => {}); });
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== PAGES && k !== FILES && k !== ENGINE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin === location.origin && u.pathname.startsWith('/api/')) return;
  if (u.origin === location.origin && /^\/stats(\.html)?$/.test(u.pathname)) return;

  if (req.mode === 'navigate') { e.respondWith(page(req)); return; }
  if (isEngine(u)) { e.respondWith(kept(req, ENGINE)); return; }
  if (u.origin === location.origin || u.hostname === 'fonts.googleapis.com') { e.respondWith(fresh(req, FILES, e)); return; }
});

/* the page: the network first, so every visit gets the newest version; the last copy offline */
async function page(req){
  const c = await caches.open(PAGES);
  try {
    const res = await fetch(req);
    if (res.ok && new URL(req.url).pathname === '/') c.put('/', res.clone());   // the privacy page must not take the app's place offline
    return res;
  } catch {
    return (await c.match('/')) || new Response('<!doctype html><meta charset="utf-8"><title>נקודה</title><p dir="rtl" style="font:16px system-ui;padding:24px">אין חיבור לאינטרנט. נסו שוב כשהחיבור יחזור.</p>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
}
/* versioned engine files: from here when kept, otherwise once from the network */
async function kept(req, name){
  const c = await caches.open(name), hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') c.put(req, res.clone());
  return res;
}
/* the site's own files: the kept copy at once, a fresh one fetched for next time */
async function fresh(req, name, e){
  const c = await caches.open(name), hit = await c.match(req);
  const net = fetch(req).then(res => { if (res.ok) c.put(req, res.clone()); return res; });
  if (hit){ e.waitUntil(net.catch(() => {})); return hit; }
  return net;
}
