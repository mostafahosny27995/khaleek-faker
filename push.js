/* الإشعارات الحقيقية: سر الجهاز + الاشتراك + المزامنة مع الـ Worker */
(function () {
    var WORKER = 'https://khaleek-faker.masareef-hosny.workers.dev';
    var VAPID = 'BBVoPhra5wsXhYQHc6MXrh6EJucZA9tCwpSI3kCWjUQCHjLSSz7mHEfaBf8_9Zsxu1bHeVbWEcMtDOIshdDuPzk';
    var DEV_KEY = 'khaleek.device.v1';
    var state = { state: 'idle', detail: '' };
    var pending = null;

    function b64url(bytes) {
        var s = '';
        for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
        return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    function deviceSecret() {
        var v = null;
        try { v = localStorage.getItem(DEV_KEY); } catch (e) { }
        if (v && /^[A-Za-z0-9_-]{43,64}$/.test(v)) return v;
        var bytes = new Uint8Array(32);
        crypto.getRandomValues(bytes);
        v = b64url(bytes);
        try { localStorage.setItem(DEV_KEY, v); } catch (e) { }
        return v;
    }

    function keyBytes(base64) {
        var pad = '='.repeat((4 - base64.length % 4) % 4);
        var raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
        var out = new Uint8Array(raw.length);
        for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
        return out;
    }

    function supported() {
        return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    }

    function setState(next, detail) {
        state = { state: next, detail: detail || '' };
        try {
            window.dispatchEvent(new CustomEvent('kf-push-state', { detail: state }));
        } catch (e) { }
    }

    function permission() {
        if (!supported()) return 'unsupported';
        return Notification.permission;
    }

    function sameBytes(a, b) {
        if (!a || !b || a.length !== b.length) return false;
        for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
        return true;
    }

    function subscribe() {
        return navigator.serviceWorker.ready.then(function (reg) {
            return reg.pushManager.getSubscription().then(function (sub) {
                /* لو الاشتراك القديم اتعمل بمفتاح تاني، بنلغيه ونعمل واحد جديد */
                if (sub) {
                    var used = sub.options && sub.options.applicationServerKey;
                    if (used && !sameBytes(new Uint8Array(used), keyBytes(VAPID))) {
                        return sub.unsubscribe().then(function () { return null; });
                    }
                    return sub;
                }
                return null;
            }).then(function (sub) {
                if (sub) return sub;
                return reg.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey: keyBytes(VAPID)
                });
            });
        });
    }

    function post(path, payload) {
        return fetch(WORKER + path, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload)
        }).then(function (res) {
            return res.json().catch(function () { return {}; }).then(function (data) {
                return { ok: res.ok, status: res.status, data: data };
            });
        });
    }

    function payload(reminders, extra) {
        var body = {
            device: deviceSecret(),
            reminders: (reminders || []).map(function (r) {
                return { id: String(r.id || ''), label: String(r.label || ''), time: String(r.time || ''), days: r.days, on: r.on !== false };
            }),
            tzOffset: -new Date().getTimezoneOffset(),
            tz: (function () { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; } })()
        };
        for (var k in (extra || {})) body[k] = extra[k];
        return body;
    }

    /* مزامنة: بتشترك لو لسه، وتبعت التنبيهات كلها للـ Worker */
    function sync(reminders) {
        if (pending) { clearTimeout(pending); pending = null; }
        if (!supported()) { setState('unsupported', 'المتصفح ده مش بيدعم الإشعارات.'); return Promise.resolve(state); }
        if (Notification.permission === 'denied') { setState('denied', 'الإشعارات مرفوضة من إعدادات المتصفح.'); return Promise.resolve(state); }
        setState('working');
        return subscribe().then(function (sub) {
            return post('/sync', payload(reminders, { subscription: sub.toJSON() }));
        }).then(function (res) {
            if (res.ok) { setState('ok'); return state; }
            if (res.status === 429) {
                setState('ok');
                pending = setTimeout(function () { sync(reminders); }, 16000);
                return state;
            }
            setState('error', 'السيرفر رفض الطلب (' + res.status + ').');
            return state;
        }).catch(function (err) {
            var msg = (err && err.message) || '';
            if (/denied|NotAllowed/i.test(msg)) setState('denied', 'الإشعارات مرفوضة من إعدادات المتصفح.');
            else if (/unsupported|not supported/i.test(msg)) setState('unsupported', 'المتصفح ده مش بيدعم الإشعارات.');
            else setState('offline', 'مش قادر أوصل للسيرفر دلوقتي.');
            return state;
        });
    }

    /* إشعار تجريبي: بيتبعت من السيرفر لنفس الجهاز */
    /* إشعار تجريبي. لو خدمة الإشعارات رفضت الاشتراك (400/403)،
       بنعمل اشتراك جديد بالمفتاح الحالي ونحاول مرة واحدة بس. */
    function test(reminders, retried) {
        if (!supported()) { setState('unsupported'); return Promise.resolve({ ok: false, reason: 'unsupported' }); }
        setState('working');
        if (Notification.permission === 'default') {
            return askPermission().then(function (res) {
                if (res !== 'granted') {
                    setState(res === 'denied' ? 'denied' : 'dismissed');
                    return { ok: false, reason: 'permission-' + res };
                }
                return test(reminders, retried);
            });
        }
        if (Notification.permission === 'denied') { setState('denied'); return Promise.resolve({ ok: false, reason: 'permission-denied' }); }

        return sync(reminders).then(function () {
            return post('/test-push', payload(reminders, {}));
        }).then(function (res) {
            var sent = res.ok && res.data && res.data.ok !== false;
            if (sent) { setState('ok'); return { ok: true, data: res.data }; }

            var code = (res.data && res.data.status) || res.status;
            if ((code === 400 || code === 403) && !retried) {
                setState('working', 'بيعيد تسجيل الإشعارات…');
                return resubscribe().then(function () {
                    return sync(reminders);
                }).then(function () {
                    return test(reminders, true);
                });
            }
            if (code === 400 || code === 403) { setState('rejected'); return { ok: false, reason: 'rejected', data: res.data }; }
            if (code === 502) { setState('error', 'السيرفر حاول يبعت والإشعار اترفض.'); return { ok: false, reason: 'server-refused', data: res.data }; }
            setState('error', 'السيرفر رفض الطلب (' + code + ').');
            return { ok: false, reason: 'status-' + code, data: res.data };
        }).catch(function (err) {
            setState('offline', 'مش قادر أوصل للسيرفر دلوقتي.');
            return { ok: false, reason: (err && err.message) || 'network' };
        });
    }

    /* اشتراك جديد من الأول: بنلغي القديم وبنشترك بالمفتاح الحالي */
    function resubscribe() {
        return navigator.serviceWorker.ready.then(function (reg) {
            return reg.pushManager.getSubscription().then(function (sub) {
                return sub ? sub.unsubscribe().catch(function () { }) : null;
            }).then(function () {
                return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID) });
            });
        });
    }

    function askPermission() {
        if (!supported()) return Promise.resolve('unsupported');
        if (Notification.permission !== 'default') return Promise.resolve(Notification.permission);
        return Notification.requestPermission();
    }

    if ('serviceWorker' in navigator) {
        window.addEventListener('load', function () {
            navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(function (reg) { if (reg && reg.update) reg.update().catch(function () { }); }).catch(function () { });
        });
    }

    /* من نفس دوسة المستخدم: نطلب الإذن، وبعدها نشترك ونزامن فورًا */
    function requestAndSync(reminders) {
        if (!supported()) { setState('unsupported'); return Promise.resolve(state); }
        if (Notification.permission === 'granted') return sync(reminders);
        if (Notification.permission === 'denied') { setState('denied'); return Promise.resolve(state); }
        return askPermission().then(function (res) {
            if (res === 'granted') return sync(reminders);
            setState(res === 'denied' ? 'denied' : 'dismissed');
            return state;
        });
    }

    window.KF_PUSH = {
        sync: sync,
        requestAndSync: requestAndSync,
        test: test,
        askPermission: askPermission,
        permission: permission,
        supported: supported,
        state: function () { return state; },
        worker: WORKER
    };
})();
