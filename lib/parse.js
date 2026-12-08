/* فهم الجملة المصرية: «فكرني أشرب مية كل يوم الساعة ٣»
   القاعدة الأساسية: لو الوقت مش واضح، بنرجّع null ومش بنخترع وقت. */
(function (root) {
    var DIGITS = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9', '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9' };

    var NUM = {
        'واحد': 1, 'واحدة': 1, 'اتنين': 2, 'اثنين': 2, 'تنين': 2, 'تلاتة': 3, 'تلات': 3, 'ثلاثة': 3, 'تلاته': 3,
        'اربعة': 4, 'أربعة': 4, 'اربع': 4, 'أربع': 4, 'خمسة': 5, 'خمس': 5, 'ستة': 6, 'ست': 6, 'سته': 6,
        'سبعة': 7, 'سبع': 7, 'سبعه': 7, 'تمانية': 8, 'ثمانية': 8, 'تمانيه': 8, 'تمان': 8, 'تسعة': 9, 'تسع': 9,
        'عشرة': 10, 'عشر': 10, 'عشره': 10, 'حداشر': 11, 'احدعشر': 11, 'اتناشر': 12, 'اثناعشر': 12
    };

    var DAYS = {
        'السبت': 6, 'سبت': 6, 'الحد': 0, 'الأحد': 0, 'الاحد': 0, 'حد': 0,
        'الاتنين': 1, 'الاثنين': 1, 'الاتنين': 1, 'التلات': 2, 'الثلاث': 2, 'الثلاثاء': 2, 'التلاته': 2,
        'الاربع': 3, 'الأربع': 3, 'الاربعاء': 3, 'الأربعاء': 3, 'الخميس': 4, 'خميس': 4, 'الجمعة': 5, 'جمعه': 5, 'الجمعه': 5
    };

    var FILLER = ['فكرني', 'فكرنى', 'ذكرني', 'ذكرنى', 'نبهني', 'نبهنى', 'قولي', 'عايز', 'عاوز', 'لو سمحت', 'من فضلك', 'بليز', 'please'];

    function normalize(text) {
        var out = String(text || '');
        out = out.replace(/[٠-٩۰-۹]/g, function (d) { return DIGITS[d]; });
        out = out.replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
        out = out.replace(/[،,.!?؟]/g, ' ').replace(/\s+/g, ' ').trim();
        return out;
    }

    function tokens(text) { return normalize(text).split(' ').filter(Boolean); }

    /* شكل الكلام من غير ما نغيّر حروفه، عشان الاسم يتكتب زي ما اتقال */
    function rawTokens(text) {
        var out = String(text || '').replace(/[٠-٩۰-۹]/g, function (d) { return DIGITS[d]; });
        out = out.replace(/[،,.!?؟]/g, ' ').replace(/\s+/g, ' ').trim();
        return out.split(' ').filter(Boolean);
    }

    function stripWaw(w) { return w.length > 2 && w.charAt(0) === 'و' ? w.slice(1) : w; }

    /* بيرجّع {time:'HH:MM'|null, days:[], label:'', heard:''} */
    function parse(raw) {
        var text = normalize(raw);
        var toks = tokens(raw);
        var raws = rawTokens(raw);
        var keep = [];
        var res = { heard: String(raw || '').trim(), time: null, days: [], label: '', daySource: null };

        if (!toks.length) return res;

        /* ---- الأيام ---- */
        var dayHits = [];
        for (var i = 0; i < toks.length; i++) {
            var t = stripWaw(toks[i]);
            var afterYom = i > 0 && (toks[i - 1] === 'يوم' || toks[i - 1] === 'كل');
            if (Object.prototype.hasOwnProperty.call(DAYS, t) && (afterYom || t.indexOf('ال') === 0 || DAYS[t] !== 1)) {
                var d = DAYS[t];
                if (d === 1 && !afterYom && t !== 'الاتنين' && t !== 'الاثنين') continue; /* اتنين لوحدها رقم مش يوم */
                if (dayHits.indexOf(d) === -1) dayHits.push(d);
                res.daySource = res.daySource || 'day';
            }
        }
        var daily = /كل يوم|يوميا|يومياً|every day/.test(text);
        if (daily) { res.days = []; res.daySource = 'daily'; }
        else if (dayHits.length) res.days = dayHits;

        /* ---- الوقت ---- */
        var hour = null, minute = null, period = null;
        for (var j = 0; j < toks.length; j++) {
            var tk = stripWaw(toks[j]);
            var num = null;
            if (/^\d{1,2}$/.test(tk)) num = Number(tk);
            else if (Object.prototype.hasOwnProperty.call(NUM, tk)) num = NUM[tk];
            /* «يوم 15» تاريخ في الشهر، والتطبيق ده أسبوعي بس — مش وقت */
            if (num !== null && j > 0 && toks[j - 1] === 'يوم') { res.dayOfMonth = num; continue; }

            if (num !== null && hour === null) {
                /* لو الرقم ده اسم يوم، مش ساعة */
                var isDay = Object.prototype.hasOwnProperty.call(DAYS, tk);
                if (isDay && !(j > 0 && (toks[j - 1] === 'الساعه' || toks[j - 1] === 'الساعة'))) { continue; }
                hour = num;
                var k = j + 1;
                while (k < toks.length) {
                    var nx = toks[k];
                    if (/^\d{1,2}$/.test(nx) && minute === null && Number(nx) < 60) { minute = Number(nx); k++; continue; }
                    if (nx === 'و' && k + 1 < toks.length) {
                        var follow = toks[k + 1];
                        if (follow === 'نص') { minute = 30; k += 2; continue; }
                        if (follow === 'ربع') { minute = 15; k += 2; continue; }
                        if (follow === 'تلت') { minute = 20; k += 2; continue; }
                        if (/^\d{1,2}$/.test(follow) && Number(follow) < 60) { minute = Number(follow); k += 2; continue; }
                    }
                    if (nx === 'الا' || nx === 'إلا') {
                        if (k + 1 < toks.length && toks[k + 1] === 'ربع') { minute = 45; hour = hour - 1; k += 2; continue; }
                        if (k + 1 < toks.length && toks[k + 1] === 'تلت') { minute = 40; hour = hour - 1; k += 2; continue; }
                    }
                    if (nx === 'ونص') { minute = 30; k++; continue; }
                    if (nx === 'وربع') { minute = 15; k++; continue; }
                    break;
                }
                break;
            }
        }

        if (hour === null) {
            /* صيغ زي «الساعة 7» اتغطت فوق؛ لو مفيش رقم خالص مفيش وقت */
            res.time = null;
        } else {
            if (/الصبح|صباح|الفجر|بدري/.test(text)) period = 'am';
            if (/بالليل|مساء|العشا|بعد الضهر|بعد الظهر/.test(text)) period = 'pm';
            if (/الضهر|الظهر/.test(text) && period === null) { period = 'noon'; }
            if (hour > 23) { res.time = null; return res; }
            if (period === 'pm' && hour < 12) hour += 12;
            if (period === 'noon' && hour < 12) hour = hour === 12 ? 12 : 12 + 0;
            if (minute === null) minute = 0;
            if (hour > 23 || minute > 59) { res.time = null; return res; }
            res.time = (hour < 10 ? '0' : '') + hour + ':' + (minute < 10 ? '0' : '') + minute;
            res.period = period;
        }

        /* ---- الاسم: نشيل الكلمات الوظيفية والأرقام ---- */
        var drop = {};
        FILLER.forEach(function (w) { drop[w] = 1; });
        ['كل', 'يوم', 'الساعه', 'الساعة', 'في', 'علي', 'على', 'و', 'نص', 'ربع', 'تلت', 'الا', 'إلا', 'ونص', 'وربع', 'الصبح', 'صباحا', 'صباحاً', 'بالليل', 'مساء', 'مساءا', 'مساءً', 'الضهر', 'الظهر', 'العشا', 'بعد', 'بدري', 'الفجر'].forEach(function (w) { drop[w] = 1; });
        Object.keys(NUM).forEach(function (w) { drop[w] = 1; });
        Object.keys(DAYS).forEach(function (w) { drop[w] = 1; });

        var words = [];
        for (var w = 0; w < toks.length; w++) {
            var word = toks[w], bare = stripWaw(word);
            if (drop[word] || drop[bare]) continue;
            if (/^\d{1,2}$/.test(bare)) continue;
            words.push(raws.length === toks.length ? raws[w] : word);
        }
        /* «ذكرني بدرس» → «درس» */
        if (words.length && /^ب./.test(words[0]) && /ذكرني ب|فكرني ب/.test(text)) words[0] = words[0].slice(1);
        res.label = words.join(' ').trim();

        return res;
    }

    if (typeof module !== 'undefined' && module.exports) module.exports = { parse: parse, normalize: normalize };
    else root.KF_PARSE = { parse: parse, normalize: normalize };
})(typeof window !== 'undefined' ? window : this);
