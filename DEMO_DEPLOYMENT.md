# DEMO_DEPLOYMENT.md — دليل نشر النسخة التجريبية (عَقيد)

## 1. نظرة عامة على المعمارية (Architecture Overview)

```
┌─────────────────────────────────┐
│     متصفح العميل (Browser)      │
└────────────────┬────────────────┘
                  │ HTTPS
                  ▼
┌─────────────────────────────────┐
│  الواجهة الأمامية (Vercel)     │
│  React 18 + Vite (SPA Rewrite) │
│  🔗 https://frontend-five-dusky-26.vercel.app │
└────────────────┬────────────────┘
                  │ HTTPS (REST API)
                  ▼
┌─────────────────────────────────┐
│   الخادم الخلفي (Backend API)  │
│  Vercel Serverless (Express)   │
│  🔗 https://backend-nine-khaki-55.vercel.app  │
│  ⚠️ يحتاج DATABASE_URL         │
└────────────────┬────────────────┘
                  │
                  ▼
┌─────────────────────────────────┐
│  قاعدة بيانات تجريبية معزولة   │
│  PostgreSQL (Neon/Supabase/...) │
│  ⚠️ DATABASE_URL مطلوب         │
└─────────────────────────────────┘
```

---

## 2. نشر الواجهة الأمامية على Vercel (Frontend Deployment)

### ✅ مكتمل — تم النشر بنجاح

- **مشروع Vercel**: `osamamajid31314-3523s-projects/frontend`
- **رابط الواجهة الأمامية**: https://frontend-five-dusky-26.vercel.app
- **Root Directory**: `frontend`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **SPA Routing**: ملف `frontend/vercel.json` مُعدّ لتفادي أخطاء 404
- **متغير البيئة**: `VITE_API_URL` مُعدّ ليشير إلى الخادم الخلفي على Vercel

---

## 3. نشر الخادم الخلفي (Backend Deployment)

### ✅ مُنشر على Vercel (مشرط قاعدة بيانات)

- **مشروع Vercel**: `osamamajid31314-3523s-projects/backend`
- **رابط الخادم الخلفي**: https://backend-nine-khaki-55.vercel.app
- **Build Command**: `npm install && npx prisma generate && npm run build`
- **Start Command**: `npm start`
- ⚠️ يحتاج إلى `DATABASE_URL` للعمل الكامل

### ⚠️ مطلوب: DATABASE_URL

الخادم الخلفي يعمل حاليًا ولكنّه يحتاج إلى قاعدة بيانات PostgreSQL لتشغيل الكامل. يُرجى توفير رابط `DATABASE_URL` (مثال: Neon أو Supabase أو Render PostgreSQL) وسأقوم بما يلي:
1. إضافة `DATABASE_URL` كمتغير بيئة على مشروع الخادم الخلفي
2. تشغيل `npx prisma migrate deploy` لتطبيق هيكل قاعدة البيانات
3. تشغيل `npm run db:seed` لتجهيز البيانات التجريبية

### متغيرات البيئة المُعدّة مسبقاً:
```env
PORT=5000
NODE_ENV=demo
JWT_SECRET=<ضع مفتاحًا عشوائيًا في إعدادات الخادم فقط>
JWT_EXPIRES_IN=7d
ALLOWED_ORIGINS=https://frontend-five-dusky-26.vercel.app
DATABASE_URL=<يحتاج إلى توفير>
```

### خيار VPS باستخدام Docker Compose:
```bash
# 1. نسخ ملف المتغيرات وتعبئته
cp docker-compose.env.example .env
nano .env

# 2. تشغيل الحاويات
docker compose up -d --build

# 3. بذر البيانات الأولية داخل الحاوية
docker compose exec backend npm run db:seed
```

---

## 4. إعداد قاعدة البيانات (Database Configuration)

- **بيئة السحابة (Demo Cloud)**: استخدام قاعدة بيانات PostgreSQL (عبر Neon أو Supabase أو Render PostgreSQL).
- **الترحيل المعتمد**: تشغيل `npx prisma migrate deploy` لتطبيق الهيكل الأولي من مجلد `backend/prisma/migrations/`.
- **البذر الأولي**: تشغيل `npm run db:seed` لتجهيز 6 أنواع عقود، 5 عملاء تجريبيين، 6 عقود، وحساب `demo`.
- **عزل البيانات التجريبية**: قاعدة البيانات التجريبية مستقلة تماماً ولا ترتبط بأي بيانات عملاء حقيقية أو بيانات إنتاج.

---

## 5. ملخص متغيرات البيئة (Environment Variables Summary)

### الخادم الخلفي (Backend)
| المتغير | الوصف | القيمة الحالية |
|---|---|---|
| `PORT` | منفذ تشغيل الخادم | `5000` ✅ |
| `NODE_ENV` | بيئة التشغيل (إلزامي لتفعيل Demo) | `demo` ✅ |
| `DATABASE_URL` | رابط الاتصال بقاعدة بيانات PostgreSQL | **⚠️ مطلوب** |
| `JWT_SECRET` | مفتاح التشفير لجلسات الدخول (32+ حرف) | `<ضع مفتاحًا عشوائيًا في إعدادات الخادم فقط>` ✅ |
| `JWT_EXPIRES_IN` | مدة صلاحية الجلسة | `7d` ✅ |
| `ALLOWED_ORIGINS` | قائمة النطاقات المفصولة بفواصل | `https://frontend-five-dusky-26.vercel.app` ✅ |

> **ملاحظة**: `CORS_ORIGIN` غير مستخدم حالياً. يتم التحكم في CORS عبر `ALLOWED_ORIGINS`.

### الواجهة الأمامية (Frontend)
| المتغير | الوصف | القيمة الحالية |
|---|---|---|
| `VITE_API_URL` | الرابط العام لـ API الخلفي | `https://backend-nine-khaki-55.vercel.app/api` ✅ |

---

## الحالة الحالية (Current Status)

| العنصر | الحالة | الرابط |
|---|---|---|
| الواجهة الأمامية (Frontend) | ✅ منشور | https://frontend-five-dusky-26.vercel.app |
| الخادم الخلفي (Backend) | ⚠️ منشور (يحتاج DB) | https://backend-nine-khaki-55.vercel.app |
| قاعدة البيانات (Database) | ⚠️ مطلوب | تحتاج DATABASE_URL |

### الخطوات التالية المطلوبة:
1. توفير رابط `DATABASE_URL` لقاعدة بيانات PostgreSQL (Neon/Supabase/Render PostgreSQL)
2. إضافة `DATABASE_URL` كمتغير بيئة على مشروع الخادم الخلفي في Vercel
3. تشغيل `npx prisma migrate deploy` لتطبيق هيكل قاعدة البيانات
4. تشغيل `npm run db:seed` لتجهيز البيانات التجريبية
5. فحص الصحة والتحقق من عمل النظام بالكامل

## 6. أوامر البناء والتشغيل المحلية (Commands Reference)

```bash
# بناء الواجهة الأمامية
cd frontend
npm install
npm run build

# بناء الخادم الخلفي
cd backend
npm install
npm run build

# تشغيل بيئة التطوير
# Frontend:
cd frontend && npm run dev
# Backend:
cd backend && npm run dev
```

---

## 7. بيانات الحساب التجريبي (Demo Credentials)

> **مهم**: تسجيل الدخول التجريبي (`POST /api/demo/login`) يعمل فقط عندما يكون `NODE_ENV=demo`. في بيئة `production` العادية، يتم تسجيل الدخول عبر `POST /api/auth/login` باستخدام بيانات مسجل.

```yaml
الدخول السريع: زر "دخول النسخة التجريبية مباشرة" بضغطة واحدة من صفحة الدخول
اسم المستخدم اليدوي: demo
كلمة المرور: Demo@12345
الدور: DEMO
```

*بيانات الدخول اليدوية (لن تحتاجها في بيئة Demo عبر API):*
- Admin: `admin` / `Admin@123456`
- Employee: `employee` / `Emp@123456`
- Viewer: `viewer` / `View@123456`

### صلاحيات الحساب التجريبي المتاحة:
- ✅ استعراض لوحة التحكم والإحصائيات
- ✅ استعراض قائمة العملاء وتفاصيلهم
- ✅ إضافة وتعديل العملاء
- ✅ استعراض قائمة العقود وتفاصيلها الكاملة
- ✅ إنشاء وتعديل العقود بالنماذج والحقول الديناميكية
- ✅ معاينة الوثيقة الرسمية وطباعتها وتصدير PDF
- ✅ استعراض التقارير والرسوم البيانية
- ✅ خوض الجولة التعريفية التفاعلية للنظام (Product Tour)

### العمليات المحمية والمحظورة على الحساب التجريبي:
- ❌ حذف أي عقد أو عميل
- ❌ أرشفة أو استعادة العقود
- ❌ إدارة وحذف المستخدمين
- ❌ تعديل أنواع العقود أو حقول النماذج
- ❌ تعديل إعدادات النظام الحساسة

---

## 8. فحص جاهزية الخادم (Health Check)

```http
GET /health
```

الاستجابة المتوقعة:
```json
{
  "status": "ok"
}
```

```http
GET /api/health
```

الاستجابة المتوقعة:
```json
{
  "success": true,
  "message": "النظام يعمل بشكل ممتاز",
  "data": {
    "status": "UP",
    "system": "نظام عَقيد لإدارة العقود (Aqeed)",
    "timestamp": "2026-09-16T...",
    "environment": "demo"
  }
}
```

---

## 9. فحص حالة الوضع التجريبي (Demo Status)

```http
GET /api/demo/status
```

الاستجابة المتوقعة:
```json
{
  "success": true,
  "message": "حالة الوضع التجريبي",
  "data": {
    "isDemoMode": true,
    "environment": "demo",
    "demoUserExists": true
  }
}
```

---

## 10. كيفية إعادة تعيين البيانات التجريبية (Demo Reset)

### الخيار 1: عبر واجهة البرمجة (API)
يقوم هذا الإجراء بحذف العقود والعملاء المضافين أثناء جلسات العرض التجريبي فقط، مع الإبقاء على العملاء الخمسة الأساسيين وأنواع العقود:
```bash
curl -X POST https://your-backend-api.onrender.com/api/demo/reset \
  -H "Authorization: Bearer <DEMO_USER_TOKEN>"
```

### الخيار 2: عبر إعادة البذر اليدوي (Database Admin)
```bash
cd backend
npm run db:seed
```

---

## 11. مسار تجربة العميل المقترح (Client Walkthrough Flow)

1. **فتح الرابط**: فتح رابط Vercel العام `https://your-demo.vercel.app`.
2. **تسجيل الدخول**: الضغط على **"دخول النسخة التجريبية مباشرة"**.
3. **الجولة التعريفية**: بدء جولة النظام التفاعلية (15 خطوة تشرح لوحة التحكم، العقود، العملاء، النماذج، والتقارير).
4. **لوحة التحكم (Dashboard)**: الاطلاع على مؤشرات الأداء، توزيع العقود، وتنبيهات انتهاء العقود.
5. **العملاء (Customers)**: استعراض سجل العملاء وإضافة عميل جديد.
6. **إنشاء عقد جديد (Create Contract)**:
   - اختيار نوع العقد (مثال: عقد إيجار عقاري أو عقد مروري).
   - اختيار العميل.
   - إدخال التواريخ والمبالغ.
   - تعبئة الحقول الديناميكية المخصصة.
   - حفظ العقد والحصول على رقم تسلسلي آلي.
7. **معاينة وطباعة الوثيقة الرسمية**:
   - فحص معاينة العقد الرسمية بالصيغة القانونية والبنود التلقائية.
   - تجربة زر الطباعة / تصدير PDF.
8. **التقارير (Reports)**: استعراض التحليلات والرسوم البيانية.
9. **تجربة الحماية**: محاولة حذف أي سجل للتأكد من ظهور رسالة الحماية الودية للنسخة التجريبية.