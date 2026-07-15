/* Meridian service worker — network-first for freshness, cache fallback offline. */
const CACHE = 'meridian-v1';
const CORE = [
  '.', 'index.html', 'manifest.webmanifest', 'icon.svg', 'css/styles.css',
  'js/utils.js', 'js/store.js', 'js/components.js', 'js/suggestions.js', 'js/ai.js', 'js/sync.js',
  'js/views/dashboard.js', 'js/views/calendar.js', 'js/views/tasks.js', 'js/views/notes.js',
  'js/views/habits.js', 'js/views/focus.js', 'js/views/review.js', 'js/views/settings.js',
  'js/app.js',
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).catch(() => {}));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // never intercept fonts / bridge / API
  e.respondWith(
    fetch(req)
      .then(r => { const cp = r.clone(); caches.open(CACHE).then(c => c.put(req, cp)); return r; })
      .catch(() => caches.match(req).then(hit => hit || caches.match('index.html')))
  );
});
