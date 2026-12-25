// Uygulama dosyalarını telefonda saklar. Dosyalar değişince VERSION artırılmalı.
const VERSION = 'almanca-8';
const FILES = ['./', 'index.html', 'ekle.html', 'kisi.html', 'kisi.webmanifest', 'app.js', 'core.js', 'uebung.js', 'almanca2.webmanifest', 'simge2-180.png', 'simge2-192.png', 'simge2-512.png', 'fonts/sans.woff2', 'fonts/sans-ext.woff2', 'fonts/head.woff2', 'fonts/head-ext.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('almanca-') && x !== VERSION).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
