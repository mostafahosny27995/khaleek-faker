# تنصيب «خليك فاكر» على Cloudflare من اللوحة (من غير توكن)

الملف اللي هتلزقه: `dashboard/worker-bundle.js` (كله ملف واحد، فيه مفاتيح الإشعارات جواه).

1. افتح https://dash.cloudflare.com وسجّل دخول.
2. من القايمة الشمال: **Workers & Pages** → **Create** → **Worker** → **Create Worker**.
3. اسم الـ Worker: `khaleek-faker` (بالظبط، عشان اللينك يبقى `https://khaleek-faker.<اسم حسابك>.workers.dev`).
4. دوس **Deploy** الأول (بأي كود افتراضي).
5. دوس **Edit code**، امسح كل اللي في المحرر، والزق محتوى `dashboard/worker-bundle.js` كله، وبعدين **Deploy**.
6. ارجع لصفحة الـ Worker → **Settings**:
   - **Bindings** → **Add** → **KV Namespace** → اسم المتغير `REMINDERS` → **Create new namespace** باسم `khaleek-faker` → Save.
   - (اختياري، للصوت) **Bindings** → **Add** → **Workers AI** → اسم المتغير `AI` → Save.
   - **Trigger Events** → **Cron Triggers** → **Add Cron Trigger** → `* * * * *` (كل دقيقة) → Save.
7. افتح `https://khaleek-faker.<اسم حسابك>.workers.dev/health` — لازم ترجع `{"ok":true,"hasVapid":true,...}`.
8. ابعت اللينك ده، وهظبطه في الموقع في دقيقة.

ملاحظة: مفاتيح الإشعارات (VAPID) جوه الملف عشان مفيش خطوة إضافية. لو حبيت نفصلها كـ Secrets بعد كده، الكود بيقراها من الـ secrets الأول قبل اللي جوه الملف.
