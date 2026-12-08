const CACHE = 'mcqlala-public-v6';
const OFFLINE_PAGES = new Set(['/', '/subjects', '/practice/custom-test']);
const ASSETS = [
    '/practice.css?v=3', '/practice-theme.js?v=1', '/subject-directory.css?v=1',
    '/subject-catalog.js?v=2', '/home-layout.css?v=1', '/style.css?v=1774346226095&release=home-toolbar',
    '/favicon.svg', '/test-builder.js', '/practice-api.js'
];

self.addEventListener('install', event => {
    event.waitUntil(caches.open(CACHE).then(cache => cache.addAll([...OFFLINE_PAGES, ...ASSETS])).catch(() => {}));
    self.skipWaiting();
});

self.addEventListener('activate', event => {
    event.waitUntil(caches.keys().then(names => Promise.all(
        names.filter(name => name.startsWith('mcqlala-') && name !== CACHE).map(name => caches.delete(name))
    )).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
    const request = event.request;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin || request.method !== 'GET') return;

    // The allowlist keeps account pages, attempts and all API responses out of the cache.
    const allowed = request.mode === 'navigate'
        ? !url.search && OFFLINE_PAGES.has(url.pathname)
        : ASSETS.includes(url.pathname + url.search);
    if (!allowed) return;
    event.respondWith(fetch(request).then(response => {
        if (response.ok && !response.redirected && !response.headers.get('Cache-Control')?.includes('no-store')) {
            const copy = response.clone();
            event.waitUntil(caches.open(CACHE).then(cache => cache.put(request, copy)).catch(() => {}));
        }
        return response;
    }).catch(async () => (await caches.match(request)) || Response.error()));
});

self.addEventListener('message', event => {
    if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
    if (event.data?.type === 'CLEAR_CACHE') event.waitUntil(caches.delete(CACHE));
});
