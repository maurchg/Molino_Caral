const CACHE_APP = 'caral-erp-app-v1';
const CACHE_DATA = 'caral-erp-data-v1';
const APP_SHELL = ['/', '/index.html', '/manifest.webmanifest', '/logo-caral.png'];
const BUILD_ASSETS = [];

function usuarioDeRequest(request) {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = payload.padEnd(Math.ceil(payload.length / 4) * 4, '=');
    return JSON.parse(atob(padded)).sub || null;
  } catch {
    return null;
  }
}

function claveCachePrivada(request, userId) {
  const url = new URL(request.url);
  url.searchParams.set('__caral_offline_user', userId);
  return new Request(url.toString(), { method: 'GET' });
}

async function guardarDatoCacheado(request, userId, response) {
  const cache = await caches.open(CACHE_DATA);
  await cache.put(claveCachePrivada(request, userId), response);
  const claves = await cache.keys();
  if (claves.length > 300) {
    await Promise.all(claves.slice(0, claves.length - 300).map((clave) => cache.delete(clave)));
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_APP).then(async (cache) => {
      await cache.addAll(APP_SHELL);
      await cache.addAll(BUILD_ASSETS);
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_APP && key !== CACHE_DATA).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_APP).then((cache) => cache.put(request, copy));
        }
        return response;
      }).catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        if (request.mode === 'navigate') {
          return (await caches.match('/index.html')) || Response.error();
        }
        return Response.error();
      })
    );
    return;
  }

  if (url.pathname.startsWith('/rest/v1/') || url.pathname.startsWith('/auth/v1/') || url.pathname.startsWith('/storage/v1/')) {
    const userId = usuarioDeRequest(request);
    const cacheKey = userId ? claveCachePrivada(request, userId) : null;
    event.respondWith(
      fetch(request).then(async (response) => {
        if (response.ok && !url.pathname.startsWith('/auth/v1/') && request.method === 'GET' && userId && cacheKey) {
          await guardarDatoCacheado(request, userId, response.clone());
        }
        return response;
      }).catch(async () => {
        if (url.pathname.startsWith('/auth/v1/')) return Response.error();
        if (!userId || !cacheKey) return Response.error();
        const cache = await caches.open(CACHE_DATA);
        return (await cache.match(cacheKey)) || Response.error();
      })
    );
  }
});
