/* 인터넷이 없어도 열리게 한다. 연결되면 새 버전을 먼저 받는다. */
const V = 'card-money-6', F = ['./', 'index.html', 'style.css', 'core.js', 'app.js', 'icons.js', 'font.woff2', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(F)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('card-money-') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  /* 글자 읽기 도구는 크고 바뀌지 않으므로 한 번만 받는다 */
  if (new URL(e.request.url).pathname.includes('/ocr/')) return e.respondWith(caches.open('ocr-7').then(async c => {
    const hit = await c.match(e.request.url); if (hit) return hit;
    const r = await fetch(e.request); if (r.ok) await c.put(e.request.url, r.clone()); return r;
  }));
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(V).then(x => x.put(e.request, c))); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});

self.addEventListener('push', e => e.waitUntil(self.registration.showNotification('카드값 맞출 시간이에요', { body: '카드 앱의 금액만 옮기면 끝나요.', icon: 'icon-180.png', tag: 'daily' })));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async cs => {
    if (cs[0]) { cs[0].postMessage('sync'); return cs[0].focus(); }
    return self.clients.openWindow('./?sync');
  }));
});
