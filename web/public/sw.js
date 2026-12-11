/* Hora Pusa Cloud service worker: app-shell caching + offline page. API responses are NEVER cached (live server data, auth). */
const VERSION = 'v2';
const STATIC = `hpc-static-${VERSION}`;
const PAGES = `hpc-pages-${VERSION}`;
const PRECACHE = ['/offline.html', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(STATIC).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => !k.endsWith(VERSION)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/console') || url.pathname.startsWith('/novnc/')) return; // live data: network only
  // hashed build assets & icons: cache first
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/')) {
    e.respondWith(caches.open(STATIC).then(async (c) => { const hit = await c.match(req); if (hit) return hit; const res = await fetch(req); if (res.ok) c.put(req, res.clone()); return res; }));
    return;
  }
  // pages: network first, offline fallback
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => { if (res.ok && !res.redirected) caches.open(PAGES).then((c) => c.put(req, res.clone())); return res; }).catch(async () => (await caches.match(req)) || (await caches.match('/offline.html'))));
  }
});

self.addEventListener('push', (e) => {
  const d = e.data ? e.data.json() : { title: 'Hora Pusa Cloud', body: 'Server notification' };
  e.waitUntil(self.registration.showNotification(d.title, { body: d.body, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png' }));
});
