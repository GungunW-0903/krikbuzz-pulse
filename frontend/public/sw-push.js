/* Service Worker push handler imported by vite-plugin-pwa */
const LEGACY_PRIVATE_MATCH_CACHE = 'krikbuzz-matches-api';

// Delete the legacy over-broad runtime cache that previously captured /predictions/me.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.delete(LEGACY_PRIVATE_MATCH_CACHE).catch(() => {})
  );
});

self.addEventListener('push', (event) => {
  let payload = { title: 'Krikbuzz Pulse', body: 'Wicket alert!', url: '/' };
  try {
    if (event.data) {
      payload = Object.assign(payload, event.data.json());
    }
  } catch {
    // fallback payload
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: payload.tag || 'krikbuzz-wicket',
      data: { url: payload.url || '/' },
      vibrate: [150, 80, 150],
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const link = event.notification.data?.url;
  const targetUrl = new URL(!link || link === '/' ? '/#/scoreboard' : link, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url === targetUrl) return client.focus();
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});
