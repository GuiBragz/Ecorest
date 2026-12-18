/* Service worker da PWA: somente arquivos estáticos podem ser armazenados.
 * Requisições à API, sessões e informações de estoque nunca devem entrar no cache.
 * Abrir o shell offline não significa que as operações de dados funcionem offline.
 */
const CACHE = 'ecorest-shell-v3-20261118';
const STATIC = ['/', '/index.html', '/styles.css', '/app.js', '/manifest.webmanifest', '/brand.png', '/logo-ecorest.png', '/icon-192.png', '/icon-512.png'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(STATIC)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname === '/health') return;
  if (!STATIC.includes(url.pathname)) return;
  event.respondWith(fetch(event.request).then(response => {
    if (response.ok) { const copy = response.clone(); caches.open(CACHE).then(cache => cache.put(event.request, copy)); }
    return response;
  }).catch(() => caches.match(event.request)));
});
