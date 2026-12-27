const DEFAULT_API_ORIGIN = 'https://krikbuzz-pulse-api.onrender.com';

function isBackendPath(pathname) {
  return (
    pathname === '/api' ||
    pathname.startsWith('/api/') ||
    pathname === '/ws' ||
    pathname.startsWith('/ws/')
  );
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!isBackendPath(url.pathname)) {
      return env.ASSETS.fetch(request);
    }

    const targetUrl = new URL(env.API_ORIGIN || DEFAULT_API_ORIGIN);
    targetUrl.pathname = url.pathname;
    targetUrl.search = url.search;

    const headers = new Headers(request.headers);
    headers.delete('host');

    const init = {
      method: request.method,
      headers,
      redirect: 'manual',
    };

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      init.body = request.body;
    }

    // Pass-through handles both standard REST responses and WebSocket 101 upgrades natively.
    return fetch(targetUrl.toString(), init);
  },
};
