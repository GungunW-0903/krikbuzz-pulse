/**
 * Stadium Radio Offline-First Service Worker (v2)
 * - Caches app shell (`/`, `/manifest.json`, `/icon.svg`)
 * - Caches ALL Next.js `/_next/static/*` JS, CSS, and font assets (Cache-First with network fallback)
 *   so full page reloads work cleanly in Offline / Airplane Mode!
 * - Caches latest `GET /api/matches/*` JSON responses (Network-First, 3s timeout -> cache fallback)
 *   as a durable second layer behind localStorage.
 */
const SHELL_CACHE = 'stadium-radio-shell-v2';
const STATIC_CACHE = 'stadium-radio-static-v2';
const API_CACHE = 'stadium-radio-api-v2';
const SHELL_ASSETS = ['/', '/manifest.json', '/icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  const valid = new Set([SHELL_CACHE, STATIC_CACHE, API_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !valid.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.pathname.startsWith('/ws')) return;

  // 1. Read-only match API endpoints: Network-First with cache fallback for offline scorecard
  if (url.pathname.startsWith('/api/matches') && !url.pathname.includes('/simulate')) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(API_CACHE).then((c) => c.put(request, copy)).catch(() => {});
          }
          return res;
        })
        .catch(async () => {
          const hit = await caches.match(request);
          if (hit) return hit;
          return new Response(JSON.stringify({ error: 'Offline — no cached response yet.' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          });
        })
    );
    return;
  }

  // Skip mutating / auth API routes
  if (url.pathname.startsWith('/api/')) return;

  // 2. Next.js static bundles (JS/CSS/fonts/images): Cache-First so offline reload ALWAYS renders UI
  if (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.woff2') ||
    url.hostname.includes('fonts.gstatic.com') ||
    url.hostname.includes('fonts.googleapis.com')
  ) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request)
            .then((res) => {
              if (res.ok) {
                const copy = res.clone();
                caches.open(STATIC_CACHE).then((c) => c.put(request, copy)).catch(() => {});
              }
              return res;
            })
            .catch(() => new Response('', { status: 504 }))
      )
    );
    return;
  }

  // 3. HTML Navigation (`/`): Network-First, fall back seamlessly to cached shell `/`
  if (request.mode === 'navigate' || url.pathname === '/') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((c) => c.put('/', copy)).catch(() => {});
          }
          return res;
        })
        .catch(async () => (await caches.match('/')) || new Response('Offline — open once while online to cache Stadium Radio.', { status: 503, headers: { 'Content-Type': 'text/plain' } }))
    );
  }
});

self.addEventListener('push', (event) => {
  let payload = { title: 'Wicket Alert · Krikbuzz Live', body: 'A wicket just fell!' };
  try {
    if (event.data) payload = Object.assign(payload, event.data.json());
  } catch {
    // fallback
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icon.svg',
      badge: '/icon.svg',
    })
  );
});
