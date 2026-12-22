/* HomeBuild Ledger — offline-first service worker (no build step). */
const CACHE_NAME = 'homebuild-ledger-v11';
const APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './config.js',
  './app.js',
  './assets/vendor/pdf-lib.min.js',
  './assets/vendor/fontkit.umd.min.js',
  './assets/fonts/Manrope-Regular.ttf',
  './assets/fonts/Manrope-SemiBold.ttf',
  './assets/fonts/Manrope-Bold.ttf',
  './manifest.webmanifest',
  './assets/icon.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      // When an older shell cache is being replaced, open windows are still
      // running the previous HTML/JS from that cache. Reload them once so the
      // new version is shown right away instead of a stale login or app page.
      const replacedShell = keys.some(
        (key) => key !== CACHE_NAME && key.startsWith('homebuild-ledger-')
      );
      await Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)));
      await self.clients.claim();
      if (!replacedShell) return;
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      await Promise.all(
        windows.map((client) => client.navigate(client.url).catch(() => undefined))
      );
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Network-first for the app shell so markup, styles and scripts update as
  // soon as the browser is online; the cached shell takes over when offline.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.put(request, copy))
            .catch(() => {});
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request, { ignoreSearch: true });
        if (cached) return cached;
        if (request.mode === 'navigate') {
          const shell = await caches.match('./index.html');
          if (shell) return shell;
        }
        return Response.error();
      })
  );
});

/* Tapping a reminder / sync notification focuses an open app window (or opens
   the app) and, for payment reminders, jumps to the Dues screen. */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const hash = typeof data.hash === 'string' ? data.hash : '';
  const target = new URL(hash ? `./${hash}` : './', self.registration.scope).href;
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (!('focus' in client)) continue;
          if (hash && 'navigate' in client && !client.url.includes(hash)) {
            client.navigate(client.url.split('#')[0] + hash).catch(() => {});
          }
          return client.focus();
        }
        if (self.clients.openWindow) return self.clients.openWindow(target);
        return undefined;
      })
  );
});
