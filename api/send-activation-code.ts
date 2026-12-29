// Vercel serverless: إيميل كود التفعيل بعد موافقة الأدمن على طلب الاشتراك
// (الفجوة 3 من خطة التنفيذ — «حوّل وارفع الإثبات»).
//
//   POST /api/send-activation-code
//   Authorization: Bearer <ID token بتاع الأدمن>
//   { code, recipientEmail, studentName? }
//
// ثقة صفر من العميل:
// - الدور (admin/superadmin) بيتطالع من `staff/{uid}` في قاعدة البيانات،
//   مش من التوكن ولا من جسم الطلب.
// - الكود بيتعاد قرايته من `activationCodes/{code}` قبل الإرسال:
//   مش موجود → 404، مش Active → 409، ومفيش إيميل بيخرج في الحالتين.
import { verifyIdToken } from './_lib/idtoken.js';
import { bearer, isPost, apiGuard, type ApiRequest, type ApiResponse } from './_lib/http.js';
import { getFirestoreDocument, fsString, fsNumber, FirestoreRestError } from './_lib/firestore.js';
import { planDisplayName } from '../src/lib/plans.js';

interface Payload {
  code?: unknown;
  recipientEmail?: unknown;
  studentName?: unknown;
}

const fail = (res: ApiResponse, status: number, error: string): unknown =>
  res.status(status).json({ ok: false, error });

async function handler(req: ApiRequest, res: ApiResponse): Promise<unknown> {
  if (!isPost(req)) return fail(res, 405, 'method');

  const projectId = process.env.FIREBASE_PROJECT_ID || 'study-managment-45332';
  const auth = await verifyIdToken(bearer(req.headers), projectId);
  if (!auth.ok) return fail(res, 401, 'unauthorized');

  // الدور من القاعدة مش من التوكن
  let role: string;
  try {
    const staff = await getFirestoreDocument('staff', auth.uid);
    role = fsString(staff, 'role');
  } catch (error) {
    if (error instanceof FirestoreRestError) return fail(res, error.status, error.code);
    return fail(res, 502, 'firestore-error');
  }
  // قيم الأدوار في `staff` زي ما هي في القواعد: SUPER_ADMIN / STUDENT_ADMIN
  if (role !== 'SUPER_ADMIN' && role !== 'STUDENT_ADMIN') return fail(res, 403, 'forbidden');

  const body = (req.body || {}) as Payload;
  const code = String(body.code || '').trim();
  const recipient = String(body.recipientEmail || '').trim().toLowerCase();
  const studentName = typeof body.studentName === 'string' ? body.studentName.trim().slice(0, 120) : '';
  if (!code || !recipient) return fail(res, 400, 'missing-fields');
  // الكود أبجدية-رقمية-شرطات بس، والاسم بيتعادل قبل ما يدخل HTML
  if (!/^[A-Za-z0-9][A-Za-z0-9-]{2,63}$/.test(code)) return fail(res, 400, 'bad-request');
  if (recipient.length > 254) return fail(res, 400, 'bad-request');
  const escapeHtml = (value: string): string =>
    value.replace(/[&<>"']/g, ch =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] || ch
    );

  // الكود لازم يكون موجود وفعّل قبل ما نبعته
  let plan = '';
  let months = 0;
  let days: number | null = null;
  try {
    const codeDoc = await getFirestoreDocument('activationCodes', code);
    if (!codeDoc) return fail(res, 404, 'code-not-found');
    if (fsString(codeDoc, 'status') !== 'Active') return fail(res, 409, 'code-not-active');
    plan = fsString(codeDoc, 'plan');
    months = fsNumber(codeDoc, 'durationMonths') ?? 0;
    days = fsNumber(codeDoc, 'durationDays');
  } catch (error) {
    if (error instanceof FirestoreRestError) return fail(res, error.status, error.code);
    return fail(res, 502, 'firestore-error');
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return fail(res, 503, 'email-not-configured');

  const from = process.env.NOTIFY_FROM || 'SSP <onboarding@resend.dev>';
  const site = process.env.SITE_URL || 'https://study-psi-ashen.vercel.app';
  const durationAr = days ? `${days} أيام (تجربة مجانية)` : `${months} شهر`;
  const durationEn = days ? `${days} days (free trial)` : `${months} month${months === 1 ? '' : 's'}`;
  const nameAr = studentName ? `للطالب ${studentName}` : '';
  const nameEn = studentName ? `For ${studentName}` : '';
  const nameArHtml = studentName ? `للطالب ${escapeHtml(studentName)}` : '';
  const nameEnHtml = studentName ? `For ${escapeHtml(studentName)}` : '';

  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [recipient],
        subject: `كود تفعيل باقة ${planDisplayName(plan, true)} — SSP | SSP activation code`,
        text: [
          nameAr,
          'تمت الموافقة على طلب اشتراكك ✅',
          `الكود: ${code}`,
          `الباقة: ${planDisplayName(plan, true)} — المدة: ${durationAr}`,
          `افتح صفحة التفعيل وسجّل الكود: ${site}/?tab=activation_page`,
          '',
          nameEn,
          'Your subscription request was approved ✅',
          `Code: ${code}`,
          `Plan: ${planDisplayName(plan, false)} — Duration: ${durationEn}`,
          `Activation page: ${site}/?tab=activation_page`
        ]
          .filter(line => line !== '')
          .join('\n'),
        html: [
          `<div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.7">`,
          nameArHtml ? `<p>${nameArHtml}</p>` : '',
          `<p>تمت الموافقة على طلب اشتراكك ✅</p>`,
          `<p style="font-size:20px"><b dir="ltr">${code}</b></p>`,
          `<p>الباقة: <b>${planDisplayName(plan, true)}</b> — المدة: <b>${durationAr}</b></p>`,
          `<p>افتح صفحة التفعيل وسجّل الكود:</p>`,
          `<p><a href="${site}/?tab=activation_page">${site}/?tab=activation_page</a></p>`,
          `<p style="color:#64748b;font-size:13px">لو ما طلبتش الكود ده، تجاهل الرسالة.</p>`,
          `</div>`,
          `<hr style="border:none;border-top:1px solid #e2e8f0;margin:16px 0"/>`,
          `<div style="font-family:Arial,sans-serif;line-height:1.7">`,
          nameEnHtml ? `<p>${nameEnHtml}</p>` : '',
          `<p>Your subscription request was approved ✅</p>`,
          `<p style="font-size:20px"><b dir="ltr">${code}</b></p>`,
          `<p>Plan: <b>${planDisplayName(plan, false)}</b> — Duration: <b>${durationEn}</b></p>`,
          `<p>Open the activation page and enter the code:</p>`,
          `<p><a href="${site}/?tab=activation_page">${site}/?tab=activation_page</a></p>`,
          `<p style="color:#64748b;font-size:13px">If you did not request this code, ignore this message.</p>`,
          `</div>`
        ].join('')
      })
    });
    if (!r.ok) return fail(res, 502, 'email-failed');
    return res.status(200).json({ ok: true });
  } catch {
    return fail(res, 502, 'email-failed');
  }
}

// أي خطأ غير متوقع بيرجع { ok:false, error } بدل 500 فاضي (شوف apiGuard)
export default apiGuard(handler);
