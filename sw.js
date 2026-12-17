// Service worker: guarda la app para usarla sin conexión. Los datos viven en IndexedDB, no aquí.
const VERSION = 'capital-v1.6.0';
const ASSETS = [
  './', './index.html', './manifest.webmanifest', './css/styles.css',
  './js/app.js', './js/money.js', './js/dates.js', './js/seed.js', './js/ledger.js', './js/calendar.js', './js/budget.js', './js/store.js', './js/ui.js', './js/export.js', './js/parse.js', './js/financing.js', './js/projects.js', './js/scenarios.js', './js/update2027.js', './js/views/plan2027.js', './js/views/txlist.js', './js/views/setup.js', './js/siri.js', './js/cloud.js', './js/views/siri.js',
  './js/views/home.js', './js/views/movements.js', './js/views/planning.js', './js/views/wealth.js', './js/views/more.js', './js/views/quickadd.js',
  './icons/icon.svg', './icons/apple-touch-icon.png', './icons/icon-192.png', './icons/icon-512.png',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// Red primero (para recibir actualizaciones), caché si no hay conexión.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('./index.html')))
  );
});
