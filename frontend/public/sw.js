/* LabelIQ service worker.
 * Keeps a copy of the app (index.html + its /static files) so the page opens
 * instantly, even while the free Render server is waking up. API calls and
 * product photos are never cached here: they always go to the network. */

const CACHE = 'labeliq-shell-v1';
const SHELL = '/index.html';
const NETWORK_WAIT_MS = 4000;

// Fetch index.html, then cache it with exactly the /static files it uses,
// dropping files from older builds.
// Both copies are taken up front, before the original goes to the page.
async function refreshShell(response) {
  const forText = response.clone();
  const forCache = response.clone();
  const html = await forText.text();
  const assets = [...new Set(html.match(/\/static\/[^"'\s)]+/g) || [])];
  const cache = await caches.open(CACHE);
  await cache.addAll(assets);
  await cache.put(SHELL, forCache);
  const keep = new Set([SHELL, ...assets]);
  for (const req of await cache.keys()) {
    if (!keep.has(new URL(req.url).pathname)) await cache.delete(req);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    fetch(SHELL, { cache: 'no-cache' })
      .then((res) => (res.ok ? refreshShell(res) : undefined))
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  // Pages: use the network, but if the server takes more than a few seconds
  // (asleep) or is unreachable, show the cached copy of the app instead.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const network = fetch(request).then((res) => {
        if (res.ok) event.waitUntil(refreshShell(res).catch(() => undefined));
        return res;
      });
      const cached = await caches.match(SHELL);
      if (!cached) return network;
      const timeout = new Promise((resolve) => setTimeout(() => resolve(cached), NETWORK_WAIT_MS));
      return Promise.race([network.catch(() => cached), timeout]);
    })());
    return;
  }

  // Build files have content hashes in their names, so a cached copy is always correct.
  if (url.pathname.startsWith('/static/')) {
    event.respondWith(caches.match(request).then((hit) => hit || fetch(request)));
  }
});
