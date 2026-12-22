// MyCommute service worker: makes the app installable and lets it open offline (saved trips still show; routes need internet).
// Network first, so a new version is used as soon as it is published. Never touches the API or other sites.
const CACHE = 'mycommute-v2';
const SHELL = ['/mycommute/', '/mycommute/css/sketch.css', '/mycommute/css/app.css', '/mycommute/js/app.js', '/mycommute/js/api.js',
  '/mycommute/js/i18n.js', '/mycommute/js/icons.js', '/mycommute/js/peak.js', '/mycommute/js/search.js', '/mycommute/js/words.js', '/mycommute/js/trip.js', '/mycommute/manifest.webmanifest',
  '/mycommute/icons/icon.svg', '/mycommute/icons/icon-192.png', '/static/theme.js', '/static/fonts/CaveatBrush-Regular.ttf', '/static/fonts/PatrickHand-Regular.ttf'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('mycommute-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  if (url.pathname.startsWith('/mycommute/data/')) return; // thousands of small files, not worth keeping on the phone
  if (!url.pathname.startsWith('/mycommute/') && !url.pathname.startsWith('/static/')) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = e.request.mode === 'navigate' ? '/mycommute/' : e.request;
    try {
      const res = await fetch(e.request);
      if (res.ok) e.waitUntil(cache.put(key, res.clone()));
      return res;
    } catch (err) {
      const old = await cache.match(key, { ignoreSearch: true });
      if (old) return old;
      throw err;
    }
  })());
});
