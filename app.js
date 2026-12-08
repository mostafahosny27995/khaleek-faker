/* خليك فاكر — تنبيهات بتوصل والتطبيق مقفول */
(function () {
    'use strict';

    var KEY = 'khaleek.v1';
    var DAY_NAMES = ['الحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];

    var store = { reminders: [] };
    var editing = null;        /* id وقت التعديل */
    var picked = { days: [], time: '09:00' };

    var $ = function (id) { return document.getElementById(id); };

    function load() {
        try {
            var raw = localStorage.getItem(KEY);
            if (!raw) return;
            var data = JSON.parse(raw);
            if (data && Array.isArray(data.reminders)) {
                store.reminders = data.reminders.filter(function (r) {
                    return r && typeof r.label === 'string' && /^\d{2}:\d{2}$/.test(String(r.time || ''));
                });
            }
        } catch (e) { }
    }

    function save() {
        try { localStorage.setItem(KEY, JSON.stringify(store)); return true; }
        catch (e) { return false; }
    }

    /* ---------- helpers ---------- */

    function uid() {
        return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    }

    function timeLabel(hhmm) {
        var parts = String(hhmm || '09:00').split(':');
        var h = Number(parts[0]) || 0, m = Number(parts[1]) || 0;
        var suffix = h < 12 ? 'صباحًا' : (h === 12 ? 'الضهر' : 'مساءً');
        var h12 = h % 12 === 0 ? 12 : h % 12;
        return h12 + ':' + (m < 10 ? '0' + m : m) + ' ' + suffix;
    }

    /* شكل مختصر للساعة في الصفوف: 9:00 ص / 6:30 م */
    function timeShort(hhmm) {
        var parts = String(hhmm || '09:00').split(':');
        var h = Number(parts[0]) || 0, m = Number(parts[1]) || 0;
        var h12 = h % 12 === 0 ? 12 : h % 12;
        return h12 + ':' + (m < 10 ? '0' + m : m) + ' ' + (h < 12 ? 'ص' : 'م');
    }

    /* ترتيب الأسبوع في مصر: السبت الأول */
    var WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5];

    function daysLabel(days, bare) {
        if (!days || !days.length || days.length === 7) return 'كل يوم';
        var names = WEEK_ORDER.filter(function (d) { return days.indexOf(d) !== -1; })
            .map(function (d) { return DAY_NAMES[d]; });
        var joined = names.length === 1
            ? names[0]
            : names.slice(0, -1).join(' و') + ' و' + names[names.length - 1];
        return bare ? joined : 'يوم ' + joined;
    }

    /* «6:30 م» — الأرقام في bdi عشان تترتب شمال-يمين وتبقى مقروءة */
    function timeFace(hhmm) {
        var parts = String(hhmm || '09:00').split(':');
        var h = Number(parts[0]) % 24, m = Number(parts[1]) || 0;
        var suffix = h < 12 ? 'ص' : 'م';
        var h12 = h % 12; if (h12 === 0) h12 = 12;
        return h12 + ':' + (m < 10 ? '0' + m : m) + ' ' + suffix;
    }

    function paintTimeFace() {
        var face = $('timeFace');
        if (!face) return;
        var raw = $('timeInput').value || picked.time;
        var text = timeFace(raw);
        var cut = text.lastIndexOf(' ');
        face.innerHTML = '<span class="time-text"><bdi dir="ltr">' + text.slice(0, cut) + '</bdi>' + text.slice(cut) + '</span>';
    }

    function sentence(days, time) {
        return 'هفكّرك ' + daysLabel(days, true) + ' الساعة ' + timeLabel(time);
    }

    function nextOccurrence(reminder, from) {
        var now = from || new Date();
        var parts = reminder.time.split(':');
        var h = Number(parts[0]), m = Number(parts[1]);
        var days = (reminder.days && reminder.days.length) ? reminder.days : [0, 1, 2, 3, 4, 5, 6];
        for (var i = 0; i < 8; i++) {
            var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, h, m, 0, 0);
            if (d.getTime() <= now.getTime()) continue;
            if (days.indexOf(d.getDay()) !== -1) return d;
        }
        return null;
    }

    function relativeLabel(date) {
        var diff = Math.max(0, date.getTime() - Date.now());
        var sameDay = date.toDateString() === new Date().toDateString();
        if (!sameDay && diff < 36 * 3600000) return 'بكرة';
        var mins = Math.round(diff / 60000);
        if (mins < 60) return 'بعد ' + mins + (mins === 1 ? ' دقيقة' : ' دقايق');
        var hours = Math.round(mins / 60);
        if (hours < 24) return 'بعد ' + hours + (hours === 1 ? ' ساعة' : ' ساعات');
        var days = Math.round(hours / 24);
        return 'بعد ' + days + (days === 1 ? ' يوم' : ' أيام');
    }

    /* ---------- render ---------- */

    function sorted() {
        return store.reminders.slice().sort(function (a, b) {
            return a.time.localeCompare(b.time);
        });
    }

    function render() {
        var list = $('reminderList');
        list.innerHTML = '';
        var items = sorted();

        $('reminderCount').textContent = items.length ? items.length : '';
        $('emptyState').hidden = items.length > 0;

        items.forEach(function (r) {
            var li = document.createElement('li');
            li.className = 'item' + (r.on === false ? ' is-off' : '');

            var time = document.createElement('span');
            time.className = 'item-time';
            time.textContent = timeShort(r.time);

            var body = document.createElement('div');
            body.className = 'item-body';
            var label = document.createElement('p');
            label.className = 'item-label';
            label.textContent = r.label;
            label.setAttribute('data-user', '');
            var days = document.createElement('p');
            days.className = 'item-days';
            days.textContent = daysLabel(r.days);
            body.appendChild(label);
            body.appendChild(days);

            var toggle = document.createElement('button');
            toggle.className = 'switch';
            toggle.type = 'button';
            toggle.setAttribute('role', 'switch');
            toggle.setAttribute('aria-checked', r.on === false ? 'false' : 'true');
            toggle.setAttribute('aria-label', r.on === false ? 'شغّل التنبيه' : 'اقفل التنبيه');
            toggle.addEventListener('click', function (event) {
                event.stopPropagation();
                r.on = r.on === false;
                save();
                render();
                if (window.KF_PUSH) window.KF_PUSH.sync(store.reminders);
            });

            li.appendChild(time);
            li.appendChild(body);
            li.appendChild(toggle);
            li.addEventListener('click', function () { openSheet(r); });
            list.appendChild(li);
        });

        /* التنبيه الجاي */
        var active = items.filter(function (r) { return r.on !== false; });
        var best = null;
        active.forEach(function (r) {
            var at = nextOccurrence(r);
            if (at && (!best || at < best.at)) best = { at: at, r: r };
        });
        if (best) {
            $('heroTitle').textContent = best.r.label;
            $('heroMeta').textContent = relativeLabel(best.at) + ' · ' + timeLabel(best.r.time) + ' · ' + daysLabel(best.r.days);
        } else {
            $('heroTitle').textContent = items.length ? 'كل التنبيهات مقفولة' : 'مفيش تنبيهات لسه';
            $('heroMeta').textContent = items.length ? 'شغّل واحد منهم وهنفكّرك في معاده.' : 'ضيف أول تنبيه وهنفكّرك في معاده.';
        }
    }

    /* ---------- sheet ---------- */

    function paintDays() {
        var buttons = document.querySelectorAll('.day');
        for (var i = 0; i < buttons.length; i++) {
            var b = buttons[i];
            var v = b.getAttribute('data-day');
            var on = v === 'daily'
                ? (!picked.days.length || picked.days.length === 7)
                : picked.days.indexOf(Number(v)) !== -1;
            b.classList.toggle('is-on', on);
        }
        $('repeatShort').textContent = daysLabel(picked.days);
        $('repeatSummary').textContent = sentence(picked.days, picked.time);
    }

    function openSheet(reminder) {
        editing = reminder ? reminder.id : null;
        picked.days = reminder && reminder.days ? reminder.days.slice() : [];
        picked.time = reminder ? reminder.time : '09:00';
        $('sheetTitle').textContent = reminder ? 'تعديل التنبيه' : 'تنبيه جديد';
        $('labelInput').value = reminder ? reminder.label : '';
        $('timeInput').value = picked.time;
        paintTimeFace();
        $('saveBtn').textContent = reminder ? 'احفظ التعديل' : 'احفظ التنبيه';
        $('permNote').hidden = !(window.Notification && Notification.permission === 'default' && !reminder);
        if (window.KF_VOICE) window.KF_VOICE.reset();
        paintDays();
        $('sheetBackdrop').hidden = false;
        $('sheet').hidden = false;
        setTimeout(function () { $('labelInput').focus(); }, 120);
    }

    function closeSheet() {
        $('sheetBackdrop').hidden = true;
        $('sheet').hidden = true;
        editing = null;
    }

    function bindSheet() {
        $('addBtn').addEventListener('click', function () { openSheet(null); });
        $('cancelBtn').addEventListener('click', closeSheet);
        $('sheetBackdrop').addEventListener('click', closeSheet);

        $('timeInput').addEventListener('input', function () {
            picked.time = this.value || '09:00';
            paintTimeFace();
            paintDays();
        });
        $('timeInput').addEventListener('change', paintTimeFace);

        var buttons = document.querySelectorAll('.day');
        for (var i = 0; i < buttons.length; i++) {
            buttons[i].addEventListener('click', function () {
                var v = this.getAttribute('data-day');
                if (v === 'daily') { picked.days = []; }
                else {
                    var n = Number(v);
                    var at = picked.days.indexOf(n);
                    if (at === -1) picked.days.push(n); else picked.days.splice(at, 1);
                    if (picked.days.length === 7) picked.days = [];
                }
                paintDays();
            });
        }

        $('saveBtn').addEventListener('click', function () {
            var label = ($('labelInput').value || '').trim();
            if (!label) { $('labelInput').focus(); return; }
            var time = $('timeInput').value || picked.time;
            if (!/^\d{2}:\d{2}$/.test(time)) return;

            if (editing) {
                var found = store.reminders.filter(function (r) { return r.id === editing; })[0];
                if (found) { found.label = label; found.time = time; found.days = picked.days.slice(); }
            } else {
                store.reminders.push({ id: uid(), label: label, time: time, days: picked.days.slice(), on: true });
            }
            save();
            closeSheet();
            render();
            /* الإذن والاشتراك والمزامنة في نفس الدوسة */
            if (window.KF_PUSH) window.KF_PUSH.requestAndSync(store.reminders);
            else askPermissionOnce();
        });
    }

    /* إذن الإشعارات: بنطلبه أول مرة المستخدم يحفظ تنبيه، مش عند فتح الصفحة */
    function askPermissionOnce() {
        if (!window.Notification) return;
        if (Notification.permission !== 'default') return;
        try { Notification.requestPermission(); } catch (e) { }
    }

    function bindInstallChip() {
        var chip = $('installChip');
        if (!chip) return;
        var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
        var ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
        if (ios && !standalone) {
            chip.hidden = false;
            chip.addEventListener('click', function () {
                $('permNote').hidden = false;
                openSheet(null);
            });
        }
    }

    /* اللي جاي من الصوت: بنحطه في الخانات، والمستخدم بيراجعه قبل الحفظ */
    function applyVoice(parsed) {
        if (!parsed) return;
        if (parsed.label) $('labelInput').value = parsed.label.slice(0, 120);
        if (parsed.time) { $('timeInput').value = parsed.time; picked.time = parsed.time; paintTimeFace(); }
        if (parsed.days) picked.days = parsed.days.slice();
        paintDays();
    }

    /* حالة الإشعارات بنقولها بصراحة، من غير ما ندّعي إنها شغالة */
    function bindPush() {
        var note = $('pushState');
        var testBtn = $('testPushBtn');
        if (!note) return;

        function paint(next, detail) {
            note.classList.remove('is-ok', 'is-bad');
            if (next === 'ok') {
                note.textContent = 'الإشعارات متظبطة على الجهاز ده.';
                note.classList.add('is-ok');
            } else if (next === 'working') {
                note.textContent = 'بيظبط الإشعارات…';
            } else if (next === 'denied') {
                note.textContent = 'الإشعارات مقفولة للتطبيق ده. افتح الإعدادات ← الإشعارات ← خليك فاكر واسمح بها، وبعدين اقفل التطبيق وافتحه تاني.';
                note.classList.add('is-bad');
            } else if (next === 'rejected') {
                note.textContent = 'خدمة الإشعارات رفضت الاشتراك ده. دوس «جرّب إشعار» تاني وهيتعمل اشتراك جديد.';
                note.classList.add('is-bad');
            } else if (next === 'dismissed') {
                note.textContent = 'مسألتش على الإذن. دوس «جرّب إشعار» ووافق على الإشعارات.';
                note.classList.add('is-bad');
            } else if (next === 'unsupported') {
                note.textContent = 'المتصفح ده مش بيدعم الإشعارات. على الآيفون لازم تثبّت التطبيق على الشاشة الرئيسية الأول.';
                note.classList.add('is-bad');
            } else if (next === 'offline') {
                note.textContent = 'مش قادر أوصل للسيرفر دلوقتي. التنبيهات محفوظة على الجهاز، وهتتزامن لما النت يرجع.';
                note.classList.add('is-bad');
            } else if (next === 'error') {
                note.textContent = detail || 'حصلت مشكلة في تسجيل الإشعارات.';
                note.classList.add('is-bad');
            }
        }

        window.addEventListener('kf-push-state', function (event) {
            paint(event.detail && event.detail.state, event.detail && event.detail.detail);
        });

        if (testBtn) {
            testBtn.addEventListener('click', function () {
                testBtn.disabled = true;
                note.textContent = 'بيبعت إشعار تجريبي…';
                window.KF_PUSH.test(store.reminders).then(function (res) {
                    testBtn.disabled = false;
                    if (res && res.ok) {
                        note.textContent = 'اتبعت. لو مجالكش خلال ثانيتين، بص على إعدادات الإشعارات في المتصفح.';
                        note.classList.add('is-ok');
                    } else {
                        note.textContent = 'الإشعار التجريبي مجاش. ' + (res && res.reason === 'unsupported' ? 'المتصفح مش بيدعم الإشعارات.' : 'جرّب تسمح بالإشعارات وتجرّب تاني.');
                        note.classList.add('is-bad');
                    }
                });
            });
        }
    }

    /* مزامنة عند الفتح: أي تنبيه اتضاف قبل ما الإشعارات تتظبط لازم يوصل للسيرفر */
    function syncOnLoad() {
        if (!window.KF_PUSH) return;
        if (!window.KF_PUSH.supported || !window.KF_PUSH.supported()) return;
        if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
        setTimeout(function () { window.KF_PUSH.sync(store.reminders); }, 1500);
    }

    load();
    render();
    bindSheet();
    bindInstallChip();
    bindPush();
    syncOnLoad();

    /* التنبيه الجاي بيتحسب من جديد كل نص دقيقة، وكمان لما التطبيق يرجع للمقدمة */
    setInterval(function () { if (!document.hidden) render(); }, 30000);

    /* العنوان الكبير بيصغر مع السكرول زي شريط التنقل في iOS */
    var topBar = document.querySelector('.top');
    function onScroll() {
        if (!topBar) return;
        topBar.classList.toggle('is-scrolled', window.scrollY > 12);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    document.addEventListener('visibilitychange', function () { if (!document.hidden) render(); });

    if ('serviceWorker' in navigator) {
        window.addEventListener('load', function () {
            navigator.serviceWorker.register('./sw.js').catch(function () { });
        });
    }

    window.KhaleekFaker = { store: store, render: render, sentence: sentence, timeLabel: timeLabel, applyVoice: applyVoice, sync: function () { if (window.KF_PUSH) window.KF_PUSH.sync(store.reminders); } };
})();
