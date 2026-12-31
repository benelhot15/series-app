// The app opens from the files kept on the phone, at once and also without a connection.
// A new version is fetched whole, in the background. VERSION must match the text in app.js.
const VERSION = 25, CACHE = `shell-${VERSION}`;
const FILES = ['./', 'app.css', 'app.js', 'logic.js', 'api.js', 'names.js', 'config.js', 'push.js', 'tmdb.js', 'swipe.js', 'services.js', 'friends.js', 'tmdb.svg', 'store.js', 'manifest.webmanifest', 'logo-192.png', 'heebo-he.woff2', 'heebo-la.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))).then(async () => {
  // Never keep a half-published version: fail here, and the phone tries again on the next opening.
  if (!(await (await c.match('app.js')).text()).includes(`גרסה ${VERSION}.`)) { await caches.delete(CACHE); throw new Error('not published yet'); }
})).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), kept = await c.match(e.request.mode === 'navigate' ? './' : e.request);
    if (kept) return kept;
    try {
      const r = await fetch(e.request.url, { cache: 'no-cache' });
      if (r.ok) e.waitUntil(c.put(e.request, r.clone()));
      return r;
    } catch { return await caches.match(e.request) || Response.error(); }
  })());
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
