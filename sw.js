// Keeps the app opening without a connection. Fresh files win when online.
const CACHE = 'shell-18';
const FILES = ['./', 'app.css', 'app.js', 'logic.js', 'api.js', 'names.js', 'config.js', 'push.js', 'tmdb.js', 'swipe.js', 'services.js', 'friends.js', 'tmdb.svg', 'store.js', 'manifest.webmanifest', 'logo-192.png', 'heebo-he.woff2', 'heebo-la.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(async () => await caches.match(e.request) || (e.request.mode === 'navigate' && await caches.match('./')) || Response.error()));
});
self.addEventListener('push', e => {
  let m = {};
  try { m = e.data.json(); } catch { /* shown with the default text */ }
  e.waitUntil(self.registration.showNotification(m.title || 'הפרק הבא', { body: m.body || 'יצא פרק חדש', icon: 'logo-192.png', lang: 'he', dir: 'rtl', data: { id: m.id ?? null } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const { id } = e.notification.data || {};
  e.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (open) { open.postMessage({ open: id }); return open.focus(); }
    return self.clients.openWindow(id ? `./#show-${id}` : './#calendar');
  })());
});
