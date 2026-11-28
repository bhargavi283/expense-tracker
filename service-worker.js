// Service worker: makes the app open offline.
//
// IMPORTANT: when you change ANY file listed below, bump CACHE_NAME
// (for example expense-tracker-v8). That makes phones and browsers
// download the new files and delete the old copies.
const CACHE_NAME = 'expense-tracker-v7';

// The "app shell": everything needed to open the app with no internet.
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css',
  './js/config.js',
  './js/utils.js',
  './js/state.js',
  './js/storage.js',
  './js/logic.js',
  './js/ui.js',
  './js/app.js',
  './icons/icon.png',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

// Install: download and store the app shell.
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

// Activate: delete caches from older versions, then take control of open pages.
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

// Fetch: decide how to answer each request.
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const isSameOrigin = url.origin === self.location.origin;
  const isFont = FONT_HOSTS.includes(url.hostname);

  if (isSameOrigin) {
    event.respondWith(networkFirst(request));          // always try for the latest app files
  } else if (isFont) {
    event.respondWith(staleWhileRevalidate(request));  // fonts rarely change
  }
  // Anything else: let the browser handle it normally.
});

// Try the network first; if offline, fall back to the cached copy.
async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch (err) {
    const cached = await cache.match(request);
    if (cached) return cached;
    if (request.mode === 'navigate') return cache.match('./index.html');
    return Response.error();
  }
}

// Serve the cached copy immediately, and refresh it in the background.
async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then(response => {
      // Cross-origin stylesheet requests come back "opaque"; they are still cacheable.
      if (response.ok || response.type === 'opaque') cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached || Response.error());
  return cached || network;
}
