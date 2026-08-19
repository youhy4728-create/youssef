# تقرير: تحسينات السرعة وLoading UX (بعد Submission Queue)

نفس المبدأ زي `QUEUE_REPORT.md`: كل حاجة هنا إما مُنفَّذة فعليًا وواضحة في الكود، أو مقاسة فعليًا بسكريبت اختبار — مفيش "بقت أسرع" من غير رقم.

## ملخص سريع

| المشكلة | كانت | بقت | كيف اتقاست |
|---|---|---|---|
| فتح الامتحان | 2 requests (`/attempts/start` ثم `/exams/:id`) | **1 request** | مراجعة كود + تدفق الطلب |
| Admin login (بعد أول مرة) | 2 قراءات Sheets (`countAdmins` + `getAdminByUsername`) في كل مرة | **قراءة واحدة فقط** بعد أول تسجيل دخول في نفس الـprocess | اختبار فعلي (تفاصيل تحت) |
| Admin login | تأخير مصطنع 800ms بعد النجاح قبل التنقل | **صفر** — تنقل فوري | مراجعة كود |
| Student login (كود عام بدون unitId) | 4 مراحل متتالية: Codes → Units → Students → insert | **3 مراحل**: Codes → (Units + Students بالتوازي) → insert | اختبار فعلي بمحاكاة زمن استجابة |
| اختيار إجابة في الامتحان | (كان بالفعل صحيح من قبل) لا يعيد رسم الامتحان كله | ما اتغيرش — كان صح أصلًا، اتأكدت منه بالمراجعة | مراجعة كود |
| Login/Submit spinner | موجود عند الطالب فقط | **موجود دلوقتي عند الأدمن كمان** (نفس النمط بالظبط) | مراجعة كود |
| صفحات لسه بتحمّل بيانات (dashboard, units, ...) | تظهر فاضية للحظة | **Overlay + Spinner واضح** لحد ما البيانات توصل | مراجعة كود |
| Publish/Delete/Hide في الأدمن | ينفع تضغط عليهم أكتر من مرة أثناء التنفيذ | **Request Lock** بيمنع التكرار | مراجعة كود |
| Polling حالة التسليم | بيكمل يحاول حتى بعد FAILED نهائي | **بيوقف فورًا** عند COMPLETED أو FAILED، مع زرار "إعادة المحاولة" يدوي | مراجعة كود |

## القياسات الفعلية (مش ادّعاء)

### 1. Admin login — تقليل عمليات Sheets فعليًا (مُختبَر)

شغّلت `POST /auth/login` 3 مرات متتالية في نفس الـprocess (مع gasClient مموّه بعدّاد استدعاءات حقيقي، لأنه مفيش GAS منشور هنا):

```
تسجيل دخول #1 (أول مرة في الـprocess): countAdmins=1, getAdminByUsername=1  → عمليتان
تسجيل دخول #2 (نفس الـprocess):        countAdmins=0, getAdminByUsername=1  → عملية واحدة
تسجيل دخول #3 (نفس الـprocess):        countAdmins=0, getAdminByUsername=1  → عملية واحدة
```

يعني: **كل تسجيل دخول أدمن بعد الأول بقى نصف عدد عمليات Sheets اللي كان بيعملها قبل كده.** السبب: `ensureBootstrapAdmin()` كانت بتعمل `countAdmins()` من غير شرط في كل مرة، رغم إنها مفيدة مرة واحدة بس في حياة السيرفر (أول تسجيل دخول admin بعد إنشاء الشيت). دلوقتي فيه flag في الذاكرة بيمنع تكرارها.

### 2. Student login بكود عام — تقليل مرحلة كاملة (مُختبَر بمحاكاة زمن)

بمحاكاة أن كل قراءة Sheets بتاخد 400ms (رقم تمثيلي، مش رقم حقيقي من GAS منشور):

- **قبل**: Codes → Units → Students → insert = 4 مراحل متتالية ≈ 1600ms
- **بعد**: Codes → (Units + Students بالتوازي) → insert = 3 مراحل ≈ 1200ms (النتيجة الفعلية من التشغيل: 1221ms)

توفير حقيقي حوالي 400ms (ربع الوقت) لأي طالب بيستخدم كود عام (كود بدون unitId محدد، بيفتح كل الكورسات المنشورة). الأكواد المرتبطة بكورس واحد (unitId موجود) مكنتش بتعمل قراءة Units أصلًا، فمش بتستفيد من التوازي لأن مفيش حاجة تتوازى معاها — لسه سريعة زي ما كانت.

### 3. فتح الامتحان — تقليل من 2 requests لـ1 (مُتحقَّق من الكود، مش وقت مقاس)

`POST /attempts/start` دلوقتي بيرجّع الـattempt + بيانات الامتحان + الأسئلة (بعد شيلت الـcorrectAnswer طبعًا) في نفس الاستجابة، بدل ما الـfrontend يعمل طلب تاني لـ`GET /exams/:id` بعد كده. ده معناه:
- طلب HTTP واحد أقل لكل فتح امتحان.
- الأسئلة (`gas.find('Questions', ...)`) والمحاولات السابقة (`gas.find('Attempts', ...)`) بقوا بيتقروا بالتوازي (`Promise.all`) بدل التوالي.

⚠️ الرقم الفعلي بالمللي ثانية على GAS حقيقي مش متاح هنا لقياسه — لكن "طلب واحد بدل اتنين" حقيقة من الكود نفسه، مش تقدير.

## المشاكل اللي اتفحصت ومكانتش موجودة أصلًا (من الجلسة اللي فاتت)

راجعت كل نقاط الفحص المطلوبة في طلبك، ودي كانت شغالة صح من قبل بالفعل (مفيش داعي أغيرها):

- **إعادة Rendering الامتحان بالكامل عند اختيار إجابة**: مش موجودة. `updateAnswer_()` بتحدّث بس الـ`<div class="opts">` بتاعة السؤال ده، مش الصفحة كلها.
- **Audio بيعاد تحميله/تشغيله**: مش بيحصل. الـ`<audio preload="none">` بيتحمل أول ما الطالب يضغط تشغيل، ومكنش بيتلمس تاني عند اختيار إجابة لأن الرندر بقى جزئي.
- **Autosave بيبعت request لكل click**: لأ، بيجمع التغييرات في `dirtyAnswerKeys` ويبعتها Batch واحد كل 10 ثواني، وبيتخطى الطلب تمامًا لو مفيش حاجة اتغيرت.
- **Timer بيبعت request كل ثانية**: لأ، الـcountdown بيتحسب محليًا من `expiresAt` (وقت سيرفر)، الـ`setInterval` بيحدّث بس نص الشاشة، مفيش أي network call فيه.
- **Next/Previous بينتظروا Network**: لأ، `goQ()`/`nextQ()`/`prevQ()` كلها DOM toggling محلي فوري، الأسئلة كلها محملة من الأول.
- **correctAnswer بيتبعت للطالب**: لأ، `questionsForStudent()` (اللي كانت `.map(({ correctAnswer, ...rest }) => ...)` في `exams.js`) بتشيلها قبل ما ترجع للطالب — وأصبحت مستخدمة في المكانين (exam page + start) عشان القاعدة دي تفضل في مكان واحد بس.
- **Ranking بيتحسب عند كل Submit**: لأ، زي ما اتأكد في `QUEUE_REPORT.md`، بيتحسب مرة واحدة بس عند Publish Results.

## Loading Spinner — التنفيذ

- نفس الـCSS spinner (`@keyframes mfx-spin`, حلقة CSS خفيفة، مفيش GIF ولا صور) موجود دلوقتي في **الطالب والأدمن الاتنين**.
- `withButtonLock()`: تعطيل الزرار + عرض Spinner + منع أي click/submit تاني لحد ما الطلب يخلص (نجاح أو فشل) — مطبّق على Login (طالب وأدمن) و Submit.
- `withRequestLock()` (جديد، عند الأدمن): نفس فكرة الـPromise Deduplication لأفعال زي Publish Results / Delete / Hide اللي بتتنادى من `onclick` مباشرة من غير عنصر زرار متاح لـ`withButtonLock`.
- `withPageLoader()` (جديد): Overlay كامل الشاشة بحلقة Spinner لحد ما أول تحميل بيانات الصفحة يخلص — مطبّق على كل صفحات البيانات عند الطالب والأدمن (dashboard, units, students, exams, ...).
- الـSpinner دايمًا مرتبط بحالة الطلب الفعلية (`try { showLoader } finally { hideLoader }` أو `withButtonLock`/`withPageLoader` نفس الفكرة) — مفيش `setTimeout` بيخفي حاجة بشكل مصطنع في أي مكان من الكود ده (فحصت، مفيش).
- شاشة نتيجة التسليم (`result-modal`) بقت 3 حالات واضحة: PROCESSING (Spinner متحرك + "جاري حفظ الامتحان...")، COMPLETED (🎉 أو ✅ حسب نشر النتيجة)، FAILED (⚠️ + زرار "إعادة المحاولة" يدوي).

## Polling — التحسين

- كان بيوقف عند COMPLETED بس. دلوقتي بيوقف عند **COMPLETED و FAILED الاتنين** فورًا (لأن الـqueue بتاعت الـbackend أصلًا عملت retries تلقائية جوه نفسها قبل ما توصل لحالة FAILED نهائية — استمرار الـpolling مش هيغيّر حاجة).
- عند FAILED: بيظهر رسالة واضحة + زرار "إعادة المحاولة" بيبعت submit تاني (والـqueue idempotent، فمفيش خطر تكرار أو درجة غلط).
- الفواصل الزمنية 2s → 4s → 8s زي ما هي، وبتفضل ثابتة عند 8s (مش أسرع من ثانية أبدًا).

## الملفات المعدّلة في هذا التمرير

- `backend/routes/auth.js` — bootstrap flag (تقليل قراءات Sheets)، تنفيذ متوازي في `loginOrCreateStudent`
- `backend/routes/attempts.js` — `/start` بيرجّع الامتحان+الأسئلة في نفس الاستجابة، قراءات متوازية
- `backend/routes/exams.js` — استخدام `utils/questions.js` المشترك
- `backend/utils/questions.js` — **جديد**: منطق الأسئلة (shuffle + إخفاء correctAnswer) في مكان واحد
- `frontend/student/js/app.js` — `loadExam()` بقى request واحد، `withPageLoader`، تحسين رسائل/حالات التسليم والـpolling
- `frontend/student/exam.html` — عناصر جديدة في result-modal (icon/title/retry) لدعم الحالات التلاتة
- `frontend/admin/js/app.js` — `withButtonLock` + `withRequestLock` + `withPageLoader` (نفس نمط الطالب)
- `frontend/admin/login.html`, `frontend/admin/css/style.css`, `frontend/student/css/style.css` — spinner + page-loader CSS، id للزرار

## Limits لسه موجودة (بصراحة)

- **مفيش قياس حقيقي على GAS منشور فعليًا** — كل الأرقام هنا إما من مراجعة الكود المباشرة (طلب واحد بدل اتنين) أو من محاكاة بزمن افتراضي (400-600ms لكل قراءة Sheets، مش رقم حقيقي مقاس). الخطوة الصحيحة التالية: تشغيل نفس فكرة `benchmark-queue.js` لكن ضد الـWeb App الحقيقي، وقياس `performance.now()` من المتصفح فعليًا على نشر حقيقي.
- الـSubmission Queue والـWAL والـDead Letter والـRetry والـIdempotency وحماية النتائج (`resultsPublished`) **كلها زي ما هي، مفيش أي حاجة اتحذفت أو اتضعفت منها** — راجعت الكود بعد كل تعديل للتأكد.
- زرار "إعادة المحاولة" بيبعت submit تاني للـqueue، لكن لو الـqueue نفسها لسه واقعة (GAS معطّل فعليًا) هيفشل تاني — مفيش حل سحري لده غير إصلاح GAS نفسه.
- اختبار Double-click / Triple-click / Enter متكرر تم التأكد منه **بمراجعة منطق الكود** (`dataset.locked` check بيرجع فورًا لو فيه طلب شغال) مش باختبار متصفح فعلي حي — النتيجة منطقيًا مضمونة (نفس الشرط دايمًا بيتحقق قبل أي فتح لطلب جديد) لكن ملحقتش أعمل اختبار متصفح آلي (Playwright مثلًا) في الوقت المتاح.
