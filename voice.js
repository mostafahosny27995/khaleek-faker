/* الإدخال بالصوت: بنسجّل، السيرفر يحوّل الصوت لنص، والنص بيتحط في خانة نقدر نعدّلها */
(function () {
    var WORKER = (window.KF_PUSH && window.KF_PUSH.worker) || 'https://khaleek-faker.masareef-hosny.workers.dev';
    var btn, wrap, input, note, recorder = null, chunks = [], busy = false;

    function setNote(msg) {
        if (!note) return;
        note.textContent = msg || '';
        note.hidden = !msg;
    }

    function stopTracks(stream) {
        try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { }
    }

    function start() {
        if (busy) return;
        setNote('');
        if (!navigator.mediaDevices || !window.MediaRecorder) {
            setNote('المتصفح ده مش بيسجّل صوت.');
            return;
        }
        navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
            chunks = [];
            var type = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus'
                : (MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : '');
            recorder = type ? new MediaRecorder(stream, { mimeType: type }) : new MediaRecorder(stream);
            recorder.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
            recorder.onstop = function () {
                stopTracks(stream);
                var blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
                btn.classList.remove('is-rec');
                if (blob.size < 1200) { setNote('التسجيل قصير جدًا، جرّب تاني.'); return; }
                upload(blob);
            };
            recorder.start();
            btn.classList.add('is-rec');
            setNote('بيسجّل… دوس تاني لما تخلص.');
        }).catch(function (err) {
            var denied = /NotAllowed|Permission/i.test((err && err.name) || '');
            setNote(denied ? 'محتاج إذن الميكروفون من المتصفح.' : 'مش قادر أفتح الميكروفون.');
        });
    }

    function stop() {
        if (recorder && recorder.state === 'recording') recorder.stop();
    }

    function upload(blob) {
        busy = true;
        setNote('بيسمع التسجيل…');
        fetch(WORKER + '/transcribe', { method: 'POST', headers: { 'content-type': blob.type || 'audio/webm' }, body: blob })
            .then(function (res) { return res.json().then(function (d) { return { ok: res.ok, data: d }; }); })
            .then(function (r) {
                busy = false;
                if (!r.ok || !r.data || !r.data.text) {
                    setNote(r.data && r.data.error === 'empty' ? 'مس معايا كلام واضح، جرّب تاني.' : 'مش قادر أسمع التسجيل دلوقتي.');
                    return;
                }
                var heard = String(r.data.text).trim();
                input.value = heard;
                wrap.hidden = false;
                var parsed = window.KF_PARSE ? window.KF_PARSE.parse(heard) : null;
                if (!parsed) { setNote('سمعت الكلام، اختار الوقت بنفسك.'); return; }
                if (parsed.dayOfMonth) {
                    setNote('الكلام فيه يوم في الشهر، والتطبيق ده أسبوعي. ظبّط التكرار بنفسك.');
                } else if (!parsed.time) {
                    setNote('مفيش وقت في الكلام، اختار الساعة بنفسك.');
                } else {
                    setNote('');
                }
                if (window.KhaleekFaker && window.KhaleekFaker.applyVoice) window.KhaleekFaker.applyVoice(parsed);
            })
            .catch(function () { busy = false; setNote('مش قادر أوصل للسيرفر دلوقتي.'); });
    }

    function bind() {
        btn = document.getElementById('micBtn');
        wrap = document.getElementById('heardWrap');
        input = document.getElementById('heardInput');
        note = document.getElementById('heardNote');
        if (!btn) return;

        /* الزرار بيظهر بس لو السيرفر موجود فعلًا، عشان ما نوعدش بحاجة مش شغالة */
        fetch(WORKER + '/health', { cache: 'no-store' })
            .then(function (r) { return r.json(); })
            .then(function (d) { if (d && d.ok) btn.hidden = false; })
            .catch(function () { });

        btn.addEventListener('click', function () {
            if (recorder && recorder.state === 'recording') stop();
            else start();
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
    else bind();

    window.KF_VOICE = { reset: function () { if (wrap) wrap.hidden = true; setNote(''); } };
})();
