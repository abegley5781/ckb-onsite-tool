/* Offline cache for the CKB visit tool. Bump VERSION on every deploy so tablets pick up the new page. */
var VERSION = 'ckb-visit-879f34e936';
var SHELL = ['./', 'index.html', 'styles.css', 'engine.js', 'rooms.js', 'app.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/ckb-logo-wide.png',
  'fonts/Montserrat-var.ttf', 'fonts/Lato-Regular.ttf', 'fonts/Lato-Bold.ttf'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// Cache first (works with no signal); refresh the cache in the background when online.
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(function (c) {
    return c.match(e.request, { ignoreSearch: true }).then(function (hit) {
      var url = e.request.url.split('?')[0];
      var inShell = SHELL.some(function (s) { return new URL(s, self.registration.scope).href === url; });
      var net = fetch(e.request).then(function (r) { if (r.ok && inShell) c.put(e.request, r.clone()); return r; });
      if (hit) { net.catch(function () {}); return hit; }
      return net;
    });
  }));
});
