# قائمة تشديد الأمان (خطوات من Console)

الكود جاهز، والخطوات دي لازم تتعمل بإيدك (محتاجة صلاحية حسابك). **الترتيب مهم.**

## 1) تقييد مفتاح الـ API (5 دقايق، مفيش خطر)
1. افتح https://console.cloud.google.com/apis/credentials واختار مشروع `study-managment-45332`.
2. افتح مفتاح **Browser key** (اللي بيبدأ بـ `AIzaSyBTCE6…`).
3. **Application restrictions → Websites** وضيف:
   - `https://study-psi-ashen.vercel.app/*`
   - `https://*.vercel.app/*` (للـ Preview، وتقدر تشيله بعد الإطلاق)
   - `http://localhost:5173/*` (للتطوير)
4. **API restrictions → Restrict key** واختار: Identity Toolkit API, Token Service API, Cloud Firestore API, Firebase Installations API, Firebase App Check API.
5. Save، وجرّب الموقع (دخول + تسجيل).

## 2) App Check (بالترتيب ده بالظبط)
1. Console → Build → **App Check** → Apps → تطبيق الويب → **reCAPTCHA v3** → اعمل site key جديد (من https://www.google.com/recaptcha/admin، النوع v3، الدومين بتاعك) والصقه.
2. في **Vercel → Project → Settings → Environment Variables** ضيف `VITE_APPCHECK_SITE_KEY` = الـ site key (Production + Preview) وأعد النشر.
3. افتح الموقع واتأكد إنه شغال، وفي App Check → **Metrics** شوف إن الطلبات بتظهر كـ "Verified".
4. **بعد ما تتأكد بس:** App Check → APIs → **Cloud Firestore** → *Enforce*، وبعدين **Authentication** (لو متاح).
   ⚠️ لو فعّلت Enforce قبل الخطوة 2 و 3 الموقع هيقفل على الكل.
5. لو حصل أي مشكلة: Unenforce فورًا من نفس الصفحة، الموقع هيرجع يشتغل.

## 3) Authentication
- Console → Authentication → **Settings**:
  - **User actions:** فعّل *Email enumeration protection* (لو متاح في مشروعك).
  - **Password policy:** لو ظهر الخيار اضبطه على 8 أحرف فأكتر. (الكود دلوقتي بيفرض 8 أحرف على التسجيل الجديد؛ الدخول للحسابات القديمة سليم.)
  - **Authorized domains:** سيب بس دومين الموقع و localhost.
- Sign-in method: اتأكد إن *Email/Password* بس هو المفعّل (من غير Anonymous).

## 4) تنبيه الميزانية (عشان مفيش فاتورة مفاجئة)
- https://console.cloud.google.com/billing → Budgets & alerts → Create budget → حد مناسب (مثلاً 5$) وتنبيهات عند 50% و 90%.
- Firestore → Usage: راجع القراءات اليومية أول أسبوعين.

## 5) نشر القواعد (بعد ما الـ CI يبقى أخضر)
Firestore → Rules → الصق `firestore.rules` كله → Publish. افتح الموقع بحساب طالب وحساب أدمن واتأكد إن الاتنين شغالين.

## ملاحظة عن «حد الأجهزة»
القواعد دلوقتي بتمنع الطالب يعدّل قائمة أجهزته بنفسه، والأدمن بس اللي يشيل جهاز. لكن **منع الدخول من جهاز رابع** محتاج تتبّع جلسات على سيرفر (Cloud Functions ← خطة Blaze المدفوعة). لحد ما ده يتعمل، الحد ده توثيقي مش مُنفَّذ.

## reCAPTCHA والإيميل (التسجيل بالمعالج)

1. https://www.google.com/recaptcha/admin → أنشئ مفتاح **reCAPTCHA v3** للدومين. حط الـ Site key في Vercel باسم `VITE_RECAPTCHA_SITE_KEY` والـ Secret باسم `RECAPTCHA_SECRET_KEY` (من غير VITE_).
2. https://resend.com → افتح حساب **بنفس smartstudyplanner641@gmail.com** → API Keys → حط المفتاح في Vercel باسم `RESEND_API_KEY`.
3. أعد النشر (Redeploy). **بعد ما المفتاحين يكونوا موجودين، التحقق بيبقى مُلزم في التسجيل**: أي فشل في تحميل reCAPTCHA أو رفضه بيمنع إنشاء الحساب (رسالة «تعذّر تشغيل التحقق الأمني»). من غير `VITE_RECAPTCHA_SITE_KEY` خالص بيتخطّى زي الأول (وضع قبل التظبّط).
4. **الفرق عن قبل**: الدخول (login) بيقفل مع الرفض الصريح من Google، بس **بيعدّي لو الخدمة نفسها واقعة** (شبكة/حجب) — لأن Firebase Auth عنده حماية تخمين، والطالب الحقيقي مايتطردش من الموقع. Registration (تسجيل) بيقفل في الحالتين.
5. ملحوظة: تحقق reCAPTCHA في المتصفح ما بيمنعش حد يكلّم Firebase مباشرة؛ الحماية الفعلية للبيانات من **App Check (Enforce)** + قواعد Firestore.

## ما تم تشديده في مراجعة الأمان (يدوي/آلي)

| البند | الحالة |
|---|---|
| CSP | **مفروض** (مش Report-Only) في `vercel.json` و`next-app/next.config.mjs`. تطبيق Next محتاج `'unsafe-inline'` في `script-src` بسبب سكريبتاته الداخلية — الباقي مقفول. |
| تسجيل التدقيق | «إضافة فقط» مطبّق: `setDoc` من غير merge + `allow update: if false`. |
| دعوة ولي الأمر | إعادة الإصدار بتلغي الكود القديم؛ الحقول المكتوبة مقفولة في القواعد؛ انتهاء الدعوة بيتفحص جوّه المعاملة. |
| أحداث القياس | مفتاح المستند لازم يكون حتمي (معرّف + حدث + يوم) → التكرار بيتقفل من القاعدة. |
| دعوة المدرس (لينك مفتوح) | زيادة عدّاد استخدام الدعوة مسموحة بس لو في **نفس العملية** اتكتب ملف المدرس بنفس التوكن — كده محدش يقدر يحرق عدّاد لينك مفتوح أو يوجّه حد على دعوة مدسوسة من غير ما يسجّل. |
| التخزين المحلي | مفيش إيميل ولا صلاحية مخزّنة؛ المتبقي معرّف المستند بس. |
| رصيد Firestore | الكتابة العامة في `events` محدودة بالشكل والمعرّف، بس **مفيش حدّ عددي عام** على عدد المستندات. لو لاحظت ارتفاع تكاليف غير معتاد، راجع usage في Console. |

### حدّ منظّم لكتابة `events` (اختياري بس مستحسن)
كتابة الأحداث مفتوحة للزوار (قمة الفانل قبل الدخول). الشكل والمعرّف مقفولين بالقواعد، بس عدد المستندات في اليوم غير محدود عالياً. لو لاحظت إن تكاليف الاستخدام زادت، أنقل الكتابة لـCloud Function مع حد لكل IP (أو فعّل **App Check → Enforce على Firestore** حسب الخطوة 2 في القائمة فوق، وده بيقفل أي كتابة من كود مش موقّع).
