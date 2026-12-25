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
      includeAssets: ['icon.svg', 'sw-push.js'],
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
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        runtimeCaching: [
          {
            // Cache ONLY public read-only match routes — never personal /predictions/me, /chat, /telemetry, or /auth.
            urlPattern: ({ url, request }) =>
              request.method === 'GET' &&
              /^\/api\/matches\/[^/]+(?:\/balls|\/leaderboard)?$/.test(url.pathname),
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
