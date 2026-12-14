# الدفع بفودافون كاش (Paymob) — خطوات التشغيل

الدفع شغّال عبر دوال Vercel في `api/pay/*` (من غير Firebase Blaze ومن غير مكتبات إضافية).

## التدفّق
1. الطالب يختار الباقة والمدة ويكتب رقم محفظته → `POST /api/pay/create` (السعر بيتحسب في السيرفر من `api/_lib/pricing.mjs`).
2. السيرفر يسجّل طلب في Firestore (`paymentOrders/{ref}`) وينشئ Intention عند Paymob ويرجّع رابط الدفع.
3. بعد الدفع، Paymob يبعت webhook إلى `/api/pay/webhook`. السيرفر يتحقق من HMAC والمبلغ والعملة، وفي **معاملة واحدة** يعمل كود تفعيل (`activationCodes/...`) ويعلّم الطلب `paid` (تكرار الإشعار مبيعملش كود تاني).
4. الطالب يرجع على `/?pay=<ref>&s=<secret>` فتظهر صفحة بتستعلم من `/api/pay/status` وتعرض الكود أوتوماتيك.
5. يدخل الكود في التسجيل أو «تفعيل كود تجديد» زي أي كود.

## المتغيّرات في Vercel (Settings → Environment Variables)
| الاسم | القيمة |
|---|---|
| `PAYMOB_SECRET_KEY` | Secret key من Paymob (Settings → Account Info) |
| `PAYMOB_PUBLIC_KEY` | Public key |
| `PAYMOB_HMAC_SECRET` | HMAC secret |
| `PAYMOB_WALLET_INTEGRATION_ID` | رقم Integration بتاع المحافظ (Mobile Wallet / Vodafone Cash) |
| `PAYMOB_CARD_INTEGRATION_ID` | (اختياري) Integration الكروت |
| `FIREBASE_SERVICE_ACCOUNT` | محتوى JSON بتاع service account (Firebase Console → Project settings → Service accounts → Generate key). مسموح Base64 كمان |
| `SITE_URL` | (اختياري) `https://study-psi-ashen.vercel.app` |
| `PAYMOB_BASE_URL` | (اختياري) لو Paymob غيّرت عنوان الـIntention API |

> اعمل الـService account بصلاحية **Cloud Datastore User** بس، ومتحطّش المفتاح في الكود أبداً.

## في لوحة Paymob
- Integration المحافظ: **Transaction processed callback** = `https://<موقعك>/api/pay/webhook`
- ابدأ بـ**Test mode** (مفاتيح اختبار + Integration اختبار) وجرّب دفعة كاملة قبل الـLive.

## اختبار قبل الإطلاق
1. دفعة ناجحة بمحفظة اختبار → الكود يظهر ويتفعّل.
2. إعادة إرسال نفس الـwebhook من لوحة Paymob → ميتعملش كود ثاني.
3. دفعة فاشلة/ملغية → مفيش كود.
4. Firestore: `paymentOrders` لازم يفضل مقفول على العملاء (القواعد الحالية بترفض أي وصول لأنه مفيش `match` له).

## ملاحظات أمنية
- القواعد الحالية تمنع العميل من قراءة/كتابة `paymentOrders`؛ السيرفر فقط (service account) يكتب.
- الكود بيتولّد فقط بعد HMAC صحيح + `success` + مبلغ وعملة مطابقين للطلب المخزّن.
- لا يوجد حد لمعدّل إنشاء الطلبات (rate limit). تقدر تضيف Vercel Firewall rule على `/api/pay/create`.
