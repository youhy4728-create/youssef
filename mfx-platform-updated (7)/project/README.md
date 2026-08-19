# 🎓 MFX Platform - منصة ممدوح فخري التعليمية

## 🏗️ هيكل المشروع

```
mfx-platform/
├── backend/              ← Express API (ما اتغير)
│   ├── server.js
│   ├── package.json
│   ├── routes/
│   │   ├── auth.js       ← تسجيل دخول المعلم + الطالب
│   │   ├── students.js   ← بيانات الطلاب والتقدم
│   │   ├── units.js      ← الكورسات والوحدات
│   │   ├── videos.js     ← الفيديوهات ومتابعة المشاهدة
│   │   ├── exams.js      ← الامتحانات
│   │   ├── attempts.js   ← محاولات الامتحان والنتائج
│   │   ├── codes.js      ← توليد أكواد الطلاب
│   │   ├── analytics.js  ← الإحصائيات والمتصدرين
│   │   └── ...
│   ├── services/gasClient.js  ← الاتصال بـ Google Sheets
│   └── utils/
│       ├── grading.js    ← تصحيح الامتحانات
│       └── ranking.js    ← نظام الترتيب
│
├── frontend/
│   ├── student/          ← 🎓 موقع الطالب (تصميم جديد)
│   │   ├── login.html    ← تسجيل دخول بالكود + الاسم
│   │   ├── index.html    ← كورساتي
│   │   ├── course.html   ← تفاصيل الكورس (وحدات + فيديوهات + امتحانات)
│   │   ├── exam.html     ← أداء الامتحان + النتيجة الفورية
│   │   ├── dashboard.html ← لوحة الطالب (نتائج + ترتيب + متصدرين)
│   │   ├── css/style.css
│   │   └── js/app.js
│   │
│   └── admin/            ← 👨‍🏫 موقع المعلم (تصميم جديد)
│       ├── login.html    ← دخول المعلم
│       ├── index.html    ← لوحة التحكم الرئيسية
│       ├── codes.html    ← توليد أكواد للطلاب
│       ├── students.html ← قائمة الطلاب + تقدمهم + مشاهدات الفيديو
│       ├── exams.html    ← نتائج الامتحانات + ترتيب + إحصائيات
│       ├── css/style.css
│       └── js/app.js
│
├── apps-script/          ← Google Apps Script (ما اتغير)
│   ├── Code.gs
│   ├── SheetDb.gs
│   ├── DriveUpload.gs
│   └── SheetsSetup.gs
│
└── vercel.json           ← إعدادات Vercel
```

---

## 🎯 نظام الأكواد (Code-Based Access)

### 1. المعلم يولد أكواد
- يدخل لوحة المعلم → "توليد الأكواد"
- يختار الكورس + عدد الأكواد + مدة الصلاحية
- بيطلع ليه قائمة بالأكواد (مثال: A7B9C2, X3Y8Z1)
- بيوزع الأكواد دي على الطلاب (واتساب، تلجرام، ورقة...)

### 2. الطالب يستخدم الكود
- يدخل موقع الطالب → login.html
- يكتب الكود اللي خده من المعلم + اسمه
- بيخش على طول ويشوف الكورسات المسجلة له

### 3. مفيش دفع أونلاين
- كل حاجة بالكود
- الكود = مفتاح الوصول

---

## 🚀 التشغيل

### 1. Backend
```bash
cd backend
npm install
cp .env.example .env
# عدل الـ .env:
#   GAS_ENDPOINT_URL=...
#   GAS_API_KEY=...
#   JWT_ACCESS_SECRET=...
#   JWT_REFRESH_SECRET=...
#   BOOTSTRAP_ADMIN_USERNAME=admin
#   BOOTSTRAP_ADMIN_PASSWORD=yourpass

npm run dev    # localhost:3000
```

### 2. الروابط
| الموقع | الرابط |
|--------|--------|
| موقع الطالب | http://localhost:3000/ |
| موقع المعلم | http://localhost:3000/admin |
| API | http://localhost:3000/api/... |

---

## 🔗 API Endpoints المستخدمة

### الطالب:
| Endpoint | Method | وصف |
|----------|--------|-----|
| `/api/auth/student-login` | POST | دخول الطالب بالكود + الاسم |
| `/api/students/my-courses` | GET | كورسات الطالب |
| `/api/units?courseId=...` | GET | وحدات الكورس + فيديوهات + امتحانات |
| `/api/exams/:id` | GET | تفاصيل الامتحان |
| `/api/exams/:id/submit` | POST | تسليم الامتحان |
| `/api/students/dashboard` | GET | لوحة الطالب (نتائج + ترتيب) |

### المعلم:
| Endpoint | Method | وصف |
|----------|--------|-----|
| `/api/auth/login` | POST | دخول المعلم |
| `/api/analytics/overview` | GET | إحصائيات المنصة |
| `/api/codes` | GET | قائمة الأكواد |
| `/api/codes/generate` | POST | توليد أكواد جديدة |
| `/api/students` | GET | قائمة الطلاب + تقدمهم |
| `/api/analytics/exam-results` | GET | نتائج الامتحانات + ترتيب |

---

## 🎨 التصميم
- **Dark Premium Theme** - خلفية داكنة أنيقة
- **Glassmorphism** - تأثير الزجاج
- **Indigo → Cyan Gradients**
- **Skeleton Loading** - placeholders أثناء التحميل
- **Empty States** - رسائل لطيفة لما مفيش بيانات
- **Responsive** - شغال على الموبايل

---

## ⚠️ ملاحظات
- الـ Backend ما اتغير - هو نفس الكود الأصلي
- الـ Google Apps Script ما اتغير - انسخه يدوياً في GAS Editor
- التغيير الوحيد هو الـ Frontend (student + admin)
