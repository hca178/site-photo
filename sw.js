// 把程式檔存在手機，沒有網路也打得開。改程式後要一起改版本號，手機才會更新。
const V = 'site-photo-2.0', FILES = ['./', 'index.html', 'css/app.css', ...['config', 'util', 'api', 'data', 'viewer', 'camera', 'map', 'organize', 'importer', 'backup', 'admin', 'app', 'start'].map(f => `js/${f}.js`), 'manifest.webmanifest', 'icon-180.png', 'icon-512.png'];
addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('site-photo-') && x !== V).map(x => caches.delete(x)))).then(() => clients.claim())));
addEventListener('fetch', e => { if (e.request.method === 'GET' && new URL(e.request.url).origin === location.origin) e.respondWith(caches.open(V).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request))); });
