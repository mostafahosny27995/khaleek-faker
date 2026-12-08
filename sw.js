/* خليك فاكر — service worker: كاش بسيط + استقبال الإشعارات */
var CACHE = 'khaleek-v2';

self.addEventListener('install', function (event) {
    self.skipWaiting();
});

self.addEventListener('activate', function (event) {
    event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', function (event) {
    if (event.request.method !== 'GET') return;
    var url = new URL(event.request.url);
    if (url.origin !== location.origin) return;
    event.respondWith(
        fetch(event.request).then(function (response) {
            var copy = response.clone();
            caches.open(CACHE).then(function (c) { c.put(event.request, copy); }).catch(function () { });
            return response;
        }).catch(function () {
            return caches.match(event.request).then(function (hit) {
                return hit || caches.match('./index.html');
            });
        })
    );
});

/* الإشعار: مفيش خاصية sound في الويب (اتشالت من المواصفة)،
   فالصوت بتيجي من إعدادات الجهاز للتنبيهات. بنبعت أعلى أهمية مسموح بها. */
self.addEventListener('push', function (event) {
    var data = {};
    try { data = event.data ? event.data.json() : {}; } catch (e) { data = {}; }
    var title = data.title || 'خليك فاكر';
    var options = {
        body: data.body || '',
        icon: './icons/icon-192.png',
        badge: './icons/icon-192.png',
        tag: data.tag || 'khaleek',
        renotify: true,
        requireInteraction: false,
        vibrate: [220, 110, 220, 110, 320],
        data: { url: data.url || './' }
    };
    event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', function (event) {
    event.notification.close();
    var target = (event.notification.data && event.notification.data.url) || './';
    event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
        for (var i = 0; i < list.length; i++) {
            if ('focus' in list[i]) return list[i].focus();
        }
        if (self.clients.openWindow) return self.clients.openWindow(target);
    }));
});
