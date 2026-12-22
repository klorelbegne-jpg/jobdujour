// Service worker — rend l'app installable (PWA) et assure un cache léger.
// Stratégies :
//  - shell + assets : réseau d'abord, repli cache (navigation SPA → index.html)
//  - /api/taches/publiques : stale-while-revalidate (données PUBLIQUES uniquement)
//  - toute autre API : jamais cachée (données privées, JWT)
const CACHE = 'jdj-v5';
const SHELL = ['/', '/manifest.webmanifest'];
const API_PUBLIQUE = '/api/taches/publiques';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/uploads')) return;

  // Endpoint public des missions : sert le cache immédiatement, rafraîchit en arrière-plan.
  if (url.pathname === API_PUBLIQUE) {
    e.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const cached = await cache.match(e.request);
        const net = fetch(e.request)
          .then((res) => {
            if (res.ok) cache.put(e.request, res.clone());
            return res;
          })
          .catch(() => cached || Response.error());
        return cached || net;
      })
    );
    return;
  }

  if (url.pathname.startsWith('/api')) return; // API privée : réseau uniquement

  // Shell/assets : réseau d'abord, repli sur le cache.
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok && (url.pathname.startsWith('/assets/') || url.pathname === '/')) {
          const clone = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, clone));
        }
        return res;
      })
      .catch(() =>
        caches.match(e.request).then((cached) => {
          if (cached) return cached;
          if (e.request.mode === 'navigate') return caches.match('/');
          return Response.error();
        })
      )
  );
});
