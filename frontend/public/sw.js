const CACHE_NAME = 'arcoenergy-shell-v3';
const APP_SHELL = ['/app/'];

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('install', (event) => event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (event) => event.waitUntil(Promise.all([self.clients.claim(), caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('arcoenergy-shell-') && key !== CACHE_NAME).map((key) => caches.delete(key))))])));

self.addEventListener('push', (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch { payload = {}; }
  const destination = typeof payload.url === 'string' && (payload.url.startsWith('/app/') || payload.url.startsWith('/crm/')) ? payload.url : '/app/';
  event.waitUntil(self.registration.showNotification(payload.title || 'ArcoEnergy', {
    body: payload.body || 'Tienes una actualización de tu operación.',
    tag: payload.tag || 'arcoenergy-update',
    data: { url: destination },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
    const destination = event.notification.data?.url || '/app/';
    const targetPrefix = destination.startsWith('/crm/') ? '/crm/' : '/app/';
    const targetClient = clients.find((client) => new URL(client.url).pathname.startsWith(targetPrefix));
    if (targetClient) return targetClient.focus();
    return self.clients.openWindow(destination);
  }));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  const isApiOrAuth = url.pathname === '/api' || url.pathname.startsWith('/api/') || url.pathname === '/auth' || url.pathname.startsWith('/auth/');
  if (request.method !== 'GET' || isApiOrAuth || request.headers.has('authorization')) return;
  if (url.origin !== self.location.origin || !url.pathname.startsWith('/app/')) return;

  event.respondWith(
    fetch(request).then((response) => {
      if (response.ok) {
        // Clone while the response body is still unused. Deferring clone() until
        // caches.open() resolves races the browser consuming the response.
        const cachedResponse = response.clone();
        void caches.open(CACHE_NAME).then((cache) => cache.put(request, cachedResponse)).catch(() => {});
      }
      return response;
    }).catch(() => caches.match(request).then((cached) => cached || caches.match('/app/'))),
  );
});
