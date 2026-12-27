import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const apiOrigin = process.env.DEV_API_ORIGIN || 'http://localhost:4000';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'sw-push.js'],
      manifest: {
        name: 'Krikbuzz Pulse — Live Cricket Match Centre',
        short_name: 'Krikbuzz Pulse',
        description: 'Zero-gap real-time cricket match centre with grounded AI commentary, predictions, and offline scorecard.',
        theme_color: '#050911',
        background_color: '#050911',
        display: 'standalone',
        start_url: '/',
        icons: [
          {
            src: '/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: '/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: '/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        importScripts: ['/sw-push.js'],
        cleanupOutdatedCaches: true,
        navigateFallback: null,
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,woff2}'],
        runtimeCaching: [
          {
            // Fetch fresh HTML first when online so new deploys show immediately instead of
            // serving stale precached index.html. Falls back to cached/precached shell offline.
            urlPattern: ({ url, request }) =>
              request.mode === 'navigate' &&
              !url.pathname.startsWith('/api/') &&
              url.pathname !== '/api' &&
              !url.pathname.startsWith('/ws/') &&
              url.pathname !== '/ws',
            handler: 'NetworkFirst',
            options: {
              cacheName: 'krikbuzz-html-v1',
              networkTimeoutSeconds: 3,
              expiration: {
                maxEntries: 5,
                maxAgeSeconds: 60 * 60 * 24,
              },
              plugins: [
                {
                  handlerDidError: async () =>
                    (await caches.match('/index.html', { ignoreSearch: true })) ||
                    (await caches.match('/', { ignoreSearch: true })),
                },
              ],
            },
          },
          {
            // Cache ONLY public read-only match snapshots — never personal routes or partial ?since= deltas.
            urlPattern: ({ url, request }) => {
              if (request.method !== 'GET') return false;
              if (!/^\/api\/matches\/[^/]+(?:\/balls|\/leaderboard)?$/.test(url.pathname)) return false;
              if (url.pathname.endsWith('/balls')) {
                const since = url.searchParams.get('since');
                return !since || since === '0';
              }
              return true;
            },
            handler: 'NetworkFirst',
            options: {
              cacheName: 'krikbuzz-public-match-v2',
              networkTimeoutSeconds: 3,
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 60 * 60 * 24,
              },
              plugins: [
                {
                  // Tag responses served from the Service Worker cache so the UI knows it is
                  // showing a stale offline snapshot and does NOT clear the offline banner.
                  cachedResponseWillBeUsed: async ({ cachedResponse }) => {
                    if (!cachedResponse) return null;
                    const headers = new Headers(cachedResponse.headers);
                    headers.set('X-Krikbuzz-Cache', 'offline');
                    if (!headers.has('X-Krikbuzz-Cached-At')) {
                      headers.set('X-Krikbuzz-Cached-At', new Date().toISOString());
                    }
                    const body = await cachedResponse.clone().arrayBuffer();
                    return new Response(body, {
                      status: cachedResponse.status,
                      statusText: cachedResponse.statusText,
                      headers,
                    });
                  },
                  cacheWillUpdate: async ({ response }) => {
                    if (!response || response.status !== 200) return null;
                    const headers = new Headers(response.headers);
                    headers.set('X-Krikbuzz-Cached-At', new Date().toISOString());
                    const body = await response.clone().arrayBuffer();
                    return new Response(body, {
                      status: response.status,
                      statusText: response.statusText,
                      headers,
                    });
                  },
                },
              ],
            },
          },
        ],
      },
    }),
  ],
  server: {
    port: 5173,
    proxy: {
      '/api': apiOrigin,
      '/ws': {
        target: apiOrigin.replace(/^http/, 'ws'),
        ws: true,
      },
    },
  },
  preview: {
    port: 5173,
    proxy: {
      '/api': apiOrigin,
      '/ws': {
        target: apiOrigin.replace(/^http/, 'ws'),
        ws: true,
      },
    },
  },
});
