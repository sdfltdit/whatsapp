const CACHE = 'sdf-inbox-v6';
const ASSETS = [
  '/',
  '/index.html',
  '/dashboard.html',
  '/admin.html',
  '/admin/admin.css',
  '/admin/admin.js',
  '/admin/guard.js',
  '/inbox/inbox.css',
  '/inbox/inbox.js',
  '/inbox/ogg.js',
  '/inbox/guard.js',
  '/vendor/qrcode.js',
  '/vendor/fonts/inter.woff2',
  '/vendor/fonts/space-grotesk.woff2',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);

  // The API and stored files go straight to the network. A failed send must show as failed,
  // never as an empty success from a cache.
  if (url.origin !== self.location.origin || e.request.method !== 'GET') return;

  // Network-first for our own pages/scripts (index.html, dashboard.html, manifest.json, etc.)
  // so code updates are picked up immediately instead of being stuck on whatever was cached
  // the first time the app was installed. Cache is only used as an offline fallback.
  e.respondWith(
    fetch(e.request).then(res => {
      if (res.ok) {
        const clone = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, clone));
      }
      return res;
    }).catch(() =>
      caches.match(e.request).then(cached => cached || caches.match('/index.html'))
    )
  );
});

// Push notifications
self.addEventListener('push', e => {
  const data = e.data?.json() || {};
  self.registration.showNotification(data.title || 'SDF Inbox', {
    body: data.body || 'New message received',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    data: { url: data.url || '/dashboard.html' }
  });
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.openWindow(e.notification.data?.url || '/dashboard.html'));
});
