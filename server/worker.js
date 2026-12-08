/* خليك فاكر — Worker: بيحفظ اشتراك كل جهاز وتنبيهاته، وبيرسل الإشعارات في معادها.
   لا حسابات ولا قوائم: كل جهاز عنده سر عشوائي، والتخزين بمفتاح مشتق منه. */

const ALLOWED = [
    'https://mostafahosny27995.github.io',
    'http://localhost:8126',
    'http://localhost:8125'
];

function cors(origin) {
    const allow = ALLOWED.indexOf(origin) !== -1 ? origin : ALLOWED[0];
    return {
        'Access-Control-Allow-Origin': allow,
        'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '86400',
        'Vary': 'Origin'
    };
}

function json(data, status, origin) {
    return new Response(JSON.stringify(data), {
        status: status || 200,
        headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, cors(origin))
    });
}

async function keyFor(device) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(device)));
    return 'dev:' + [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/* ---------- VAPID ---------- */
function b64u(buf) { return btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function b64uDec(s) { const t = atob(String(s).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(t, c => c.charCodeAt(0)); }

async function vapidJwt(endpoint, privateD, publicRaw, subject) {
    const aud = new URL(endpoint).origin;
    const enc = o => b64u(new TextEncoder().encode(JSON.stringify(o)));
    const signingInput = enc({ typ: 'JWT', alg: 'ES256' }) + '.' + enc({
        aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject
    });
    const pub = b64uDec(publicRaw);
    const jwk = { kty: 'EC', crv: 'P-256', d: privateD, x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)) };
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(signingInput));
    return signingInput + '.' + b64u(sig);
}

async function hkdf(ikm, salt, info, bits) {
    const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, bits));
}

async function encryptPayload(plaintext, p256dhB64, authB64) {
    const te = new TextEncoder();
    const uaPublic = b64uDec(p256dhB64);
    const authSecret = b64uDec(authB64);
    const eph = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', eph.publicKey));
    const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, eph.privateKey, 256));
    const info = new Uint8Array([...te.encode('WebPush: info\u0000'), ...uaPublic, ...asPublic]);
    const ikm = await hkdf(shared, authSecret, info, 256);
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const cekNonce = await hkdf(ikm, salt, te.encode('Content-Encoding: aes128gcm\u0000'), 256);
    const cek = cekNonce.slice(0, 16), nonce = cekNonce.slice(16, 32);
    const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
    const pt = new Uint8Array([...te.encode(plaintext), 2]);
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, key, pt));
    const rs = new Uint8Array([0, 0, 16, 0]);
    return new Uint8Array([...salt, ...rs, asPublic.length, ...asPublic, ...ct]);
}

async function sendPush(env, subscription, payload) {
    /* بنعيد الفحص وقت الإرسال كمان، مش بس وقت الاستلام */
    if (!subscription || !endpointAllowed(subscription.endpoint)) {
        return { status: 0, error: 'bad-endpoint' };
    }
    const jwt = await vapidJwt(subscription.endpoint, env.VAPID_PRIVATE, env.VAPID_PUBLIC, 'mailto:khaleek@masareef.app');
    const body = await encryptPayload(JSON.stringify(payload), subscription.keys.p256dh, subscription.keys.auth);
    const res = await fetch(subscription.endpoint, {
        method: 'POST',
        headers: {
            'Authorization': 'vapid t=' + jwt + ', k=' + env.VAPID_PUBLIC,
            'Content-Encoding': 'aes128gcm',
            'Content-Type': 'application/octet-stream',
            'TTL': '300',
            'Urgency': 'high'
        },
        body,
        redirect: 'manual'
    });
    return { status: res.status };
}

/* عناوين خدمات الإشعارات المعروفة بس، ومقارنة على الهوست نفسه مش على جزء من النص */
const PUSH_HOSTS = [
    'web.push.apple.com',
    'fcm.googleapis.com',
    'updates.push.services.mozilla.com'
];

function endpointAllowed(endpoint) {
    if (typeof endpoint !== 'string' || !endpoint || endpoint.length > 500) return false;
    let u;
    try { u = new URL(endpoint); } catch (e) { return false; }
    if (u.protocol !== 'https:') return false;
    if (u.port) return false;
    if (u.username || u.password) return false;
    const host = u.hostname.toLowerCase();
    if (PUSH_HOSTS.indexOf(host) !== -1) return true;
    /* Edge / Windows Push Notification Service */
    if (host === 'notify.windows.com' || host.endsWith('.notify.windows.com')) return true;
    return false;
}

function validSubscription(sub) {
    if (!sub || typeof sub !== 'object') return false;
    const endpoint = sub.endpoint;
    if (!endpointAllowed(endpoint)) return false;
    const keys = sub.keys;
    if (!keys || typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string') return false;
    if (!/^[A-Za-z0-9_-]{80,120}$/.test(keys.p256dh)) return false;
    if (!/^[A-Za-z0-9_-]{16,40}$/.test(keys.auth)) return false;
    return true;
}

/* ---------- الوقت ---------- */
function localNow(tzName, offsetMinutes) {
    /* المنطقة الزمنية الحقيقية الأول (بتحل التوقيت الصيفي لوحدها)، والفرق بالدقايق كخطة بديلة */
    if (tzName && typeof tzName === 'string' && /^[A-Za-z_]+\/[A-Za-z0-9_+\-\/]+$/.test(tzName)) {
        try {
            const parts = new Intl.DateTimeFormat('en-CA', {
                timeZone: tzName, weekday: 'short', hour: '2-digit', minute: '2-digit',
                year: 'numeric', month: '2-digit', day: '2-digit', hour12: false
            }).formatToParts(new Date());
            const get = (t) => (parts.find(p => p.type === t) || {}).value;
            const map = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
            const day = map[get('weekday')];
            const hh = String(Number(get('hour')) % 24).padStart(2, '0');
            const mm = get('minute');
            return { day, hh, mm, date: get('year') + '-' + get('month') + '-' + get('day'), minutes: (Number(hh) % 24) * 60 + Number(mm) };
        } catch (e) { }
    }
    const now = new Date(Date.now() + (Number(offsetMinutes) || 0) * 60000);
    const hh = String(now.getUTCHours()).padStart(2, '0');
    const mm = String(now.getUTCMinutes()).padStart(2, '0');
    return { day: now.getUTCDay(), hh, mm, date: now.toISOString().slice(0, 10), minutes: Number(hh) * 60 + Number(mm) };
}

/* بنعتبره مستحق من معاده لحد 5 دقايق بعده، عشان لو الكرون اتأخر لحظة ميفوتش */
const DUE_WINDOW_MINUTES = 5;

function dueNow(reminder, tz) {
    if (reminder.on === false) return false;
    const days = Array.isArray(reminder.days) ? reminder.days : [];
    if (days.length && days.indexOf(tz.day) === -1) return false;
    const parts = String(reminder.time || '').split(':');
    const target = Number(parts[0]) * 60 + Number(parts[1]);
    if (!Number.isFinite(target)) return false;
    const diff = tz.minutes - target;
    if (diff < 0 || diff >= DUE_WINDOW_MINUTES) return false;
    /* بصمة اليوم + المعاد: بتمنع التكرار مهما اتشغّل الكرون */
    const stamp = tz.date + ' ' + reminder.time;
    if (reminder.lastSent === stamp) return false;
    reminder.__stamp = stamp;
    return true;
}

/* ---------- routes ---------- */
export default {
    async fetch(request, env) {
        const origin = request.headers.get('Origin') || '';
        const url = new URL(request.url);

        if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });

        if (url.pathname === '/transcribe') {
            if (request.method !== 'POST') return json({ error: 'method' }, 405, origin);
            const type = request.headers.get('content-type') || '';
            if (!/audio\//.test(type) && !/octet-stream/.test(type)) return json({ error: 'bad-audio-type' }, 415, origin);
            const buf = await request.arrayBuffer();
            if (buf.byteLength < 1200) return json({ error: 'too-short' }, 400, origin);
            if (buf.byteLength > 6 * 1024 * 1024) return json({ error: 'too-large' }, 413, origin);
            const bytes = new Uint8Array(buf);
            let binary = '';
            for (let i = 0; i < bytes.length; i += 0x8000) {
                binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
            }
            let text = '';
            try {
                const out = await env.AI.run('@cf/openai/whisper', { audio: btoa(binary) });
                text = String((out && out.text) || '').trim();
            } catch (err) {
                return json({ error: 'stt-failed', detail: String(err && err.message || err).slice(0, 160) }, 502, origin);
            }
            if (!text) return json({ error: 'empty', text: '' }, 200, origin);
            return json({ text: text.slice(0, 400) }, 200, origin);
        }

        if (url.pathname === '/health') {
            return json({ ok: true, hasVapid: !!env.VAPID_PUBLIC, time: new Date().toISOString() }, 200, origin);
        }

        if (request.method !== 'POST') return json({ error: 'method' }, 405, origin);

        const raw = await request.text();
        if (raw.length > 8192) return json({ error: 'too-large' }, 413, origin);
        let body = {};
        try { body = JSON.parse(raw); } catch (e) { return json({ error: 'bad-json' }, 400, origin); }
        if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'bad-body' }, 400, origin);

        /* السر بيتعمل على الجهاز، وبنرفض أي حاجة مش بالشكل ده */
        const device = body.device;
        if (typeof device !== 'string' || !/^[A-Za-z0-9_-]{43,64}$/.test(device)) {
            return json({ error: 'bad-device' }, 400, origin);
        }
        const key = await keyFor(device);

        if (url.pathname === '/sync') {
            const prev = await env.REMINDERS.get(key, 'json');
            /* لو المستخدم قفل/شغّل تنبيه، الطلب بيعدي من غير الحد،
               عشان قفله ميتوهش ويرنّ بعدها */
            const prevOn = {};
            for (const r of (prev && prev.reminders) || []) prevOn[r.id] = r.on !== false;
            const toggled = Array.isArray(body.reminders) && body.reminders.some(r => r && prevOn[r.id] !== undefined && (r.on !== false) !== prevOn[r.id]);
            if (!toggled && prev && Date.now() - (prev.updated || 0) < 15000) {
                return json({ error: 'slow-down', retryAfter: 15 }, 429, origin);
            }
            if (body.subscription != null && !validSubscription(body.subscription)) {
                return json({ error: 'bad-subscription' }, 400, origin);
            }
            if (!Array.isArray(body.reminders) || body.reminders.length > 60) {
                return json({ error: 'bad-reminders' }, 400, origin);
            }
            for (const r of body.reminders) {
                if (!r || typeof r.label !== 'string' || !r.label.trim() || r.label.length > 120) {
                    return json({ error: 'bad-reminder-label' }, 400, origin);
                }
                if (typeof r.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time)) {
                    return json({ error: 'bad-reminder-time' }, 400, origin);
                }
                if (r.days != null && (!Array.isArray(r.days) || r.days.some(d => !Number.isInteger(d) || d < 0 || d > 6))) {
                    return json({ error: 'bad-reminder-days' }, 400, origin);
                }
            }
            const prevSent = {};
            for (const r of (prev && prev.reminders) || []) prevSent[r.id] = r.lastSent || '';
            const reminders = body.reminders.map(r => ({
                id: String(r.id || ''),
                label: String(r.label || '').slice(0, 120),
                time: String(r.time || ''),
                days: Array.isArray(r.days) ? r.days.filter(d => d >= 0 && d <= 6) : [],
                on: r.on !== false,
                /* التطبيق مش عارف إحنا بعتنا إيه النهارده، فبنحافظ على البصمة بدل ما نمسحها */
                lastSent: String(r.lastSent || '') || prevSent[String(r.id || '')] || ''
            }));
            const tzName = typeof body.tz === 'string' && /^[A-Za-z_]+\/[A-Za-z0-9_+\-\/]+$/.test(body.tz) ? body.tz : '';
            const record = {
                subscription: body.subscription || (prev && prev.subscription) || null,
                reminders,
                tz: tzName || (prev && prev.tz) || '',
                tzOffset: Number(body.tzOffset) || 0,
                updated: Date.now()
            };
            await env.REMINDERS.put(key, JSON.stringify(record));
            return json({ ok: true, saved: reminders.length, hasSubscription: !!record.subscription }, 200, origin);
        }

        if (url.pathname === '/unsubscribe') {
            await env.REMINDERS.delete(key);
            return json({ ok: true }, 200, origin);
        }

        if (url.pathname === '/test-push') {
            const record = await env.REMINDERS.get(key, 'json');
            if (record && record.subscription && !validSubscription(record.subscription)) {
                record.subscription = null;
                record.updated = Date.now();
                await env.REMINDERS.put(key, JSON.stringify(record));
            }
            if (!record || !record.subscription) return json({ error: 'no-subscription' }, 404, origin);
            let result;
            try {
                result = await sendPush(env, record.subscription, {
                    title: body.title || 'خليك فاكر',
                    body: body.body || 'دي تجربة — لو وصلت، الإشعارات شغالة.',
                    tag: 'test'
                });
            } catch (err) {
                return json({ error: 'send-failed', detail: String(err && err.message || err).slice(0, 120) }, 502, origin);
            }
            const okPush = result.status >= 200 && result.status < 300;
            /* الاشتراك الميت بنشيله، عشان التطبيق يعمل واحد جديد في المزامنة الجاية */
            if (result.status === 404 || result.status === 410 || result.status === 400 || result.status === 403) {
                record.subscription = null;
                record.updated = Date.now();
                await env.REMINDERS.put(key, JSON.stringify(record));
            }
            return json({ ok: okPush, status: result.status }, okPush ? 200 : 502, origin);
        }

        return json({ error: 'not-found' }, 404, origin);
    },

    async scheduled(controller, env, ctx) {
        ctx.waitUntil((async () => {
            let cursor;
            let sent = 0, checked = 0;
            do {
                const page = await env.REMINDERS.list({ prefix: 'dev:', cursor });
                for (const entry of page.keys) {
                    const record = await env.REMINDERS.get(entry.name, 'json');
                    if (!record) continue;
                    if (record.subscription && !validSubscription(record.subscription)) {
                        /* عنوان مش مسموح اتخزن قبل كده: بنشيله بدل ما نبعت عليه */
                        record.subscription = null;
                        await env.REMINDERS.put(entry.name, JSON.stringify(record));
                        continue;
                    }
                    if (!record.subscription) continue;
                    const tz = localNow(record.tz, record.tzOffset);
                    let changed = false;
                    for (const reminder of record.reminders || []) {
                        if (!dueNow(reminder, tz)) continue;
                        checked++;
                        let result;
                        try {
                            result = await sendPush(env, record.subscription, {
                                title: reminder.label,
                                body: 'معاد التنبيه دلوقتي.',
                                tag: reminder.id
                            });
                        } catch (err) {
                            /* أي خطأ في جهاز واحد مينفعش يوقف باقي الأجهزة */
                            result = { status: 0, error: String(err && err.message || err).slice(0, 120) };
                        }
                        if (result.status >= 200 && result.status < 300) {
                            reminder.lastSent = reminder.__stamp || (tz.date + ' ' + reminder.time);
                            changed = true;
                            sent++;
                        } else if (result.status === 404 || result.status === 410 || result.status === 400 || result.status === 403) {
                            record.subscription = null;
                            changed = true;
                            break;
                        }
                    }
                    if (changed) await env.REMINDERS.put(entry.name, JSON.stringify(record));
                }
                cursor = page.list_complete ? null : page.cursor;
            } while (cursor);
            /* أثر للتشغيل، بس كل 10 دقايق على الأكثر: كل دقيقة معناها 1440 كتابة في اليوم،
               والحد المجاني 1000 كتابة، فده كان هيوقف الحفظ نفسه. */
            try {
                const last = await env.REMINDERS.get('meta:lastCron', 'json');
                if (!last || Date.now() - (last.at || 0) > 10 * 60000) {
                    await env.REMINDERS.put('meta:lastCron', JSON.stringify({ at: Date.now(), sent, checked }));
                }
            } catch (e) { }
            console.log('cron done', JSON.stringify({ sent, checked }));
        })());
    }
};
