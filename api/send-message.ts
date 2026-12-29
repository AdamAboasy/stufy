// Vercel serverless: رسالة من الأدمن لطالب — إيميل عبر Resend.
// (الواتساب مش من السيرفر: الواجهة بتفتح wa.me بنص جاهز.)
//
//   POST /api/send-message
//   Authorization: Bearer <ID token بتاع الأدمن>
//   { studentId, to: 'student' | 'parent', message }
//
// ثقة صفر من العميل:
// - الدور (admin/superadmin) بيتطالع من `staff/{uid}` في قاعدة البيانات،
//   مش من التوكن ولا من جسم الطلب.
// - المستلم بيتعاد قراءته من `students/{studentId}`: إيميل الطالب من ملفه،
//   ولي الأمر بشرط باقة «بطل» (Elite) ودعوة ولي أمر مش ملغية — نفس شرط
//   الواجهة، فالسيرفر لوحده كفيل بمنع التلاعب.
import { verifyIdToken } from './_lib/idtoken.js';
import { bearer, isPost, apiGuard, type ApiRequest, type ApiResponse } from './_lib/http.js';
import { getFirestoreDocument, FirestoreRestError, decodeFirestoreDocument } from './_lib/firestore.js';
import {
  sanitizeMessage,
  sanitizeTo,
  isEmail,
  isMessageKind,
  buildStudentMessage,
  buildParentMessage,
  type OutgoingMessage
} from './_lib/message.js';

interface Payload {
  studentId?: unknown;
  to?: unknown;
  message?: unknown;
  /** نوع الرسالة (ترحيب/متابعة/…) — بيختاره الأدمن، وبيأثر في العنوان بس */
  kind?: unknown;
}

const fail = (res: ApiResponse, status: number, error: string): unknown =>
  res.status(status).json({ ok: false, error });

async function handler(req: ApiRequest, res: ApiResponse): Promise<unknown> {
  if (!isPost(req)) return fail(res, 405, 'method');

  const projectId = process.env.FIREBASE_PROJECT_ID || 'study-managment-45332';
  const auth = await verifyIdToken(bearer(req.headers), projectId);
  if (!auth.ok) return fail(res, 401, 'unauthorized');

  // الدور من القاعدة مش من التوكن (نفس send-activation-code)
  let role: string;
  try {
    const staff = await getFirestoreDocument('staff', auth.uid);
    role = staff?.fields?.role?.stringValue ?? '';
  } catch (error) {
    if (error instanceof FirestoreRestError) return fail(res, error.status, error.code);
    return fail(res, 502, 'firestore-error');
  }
  if (role !== 'SUPER_ADMIN' && role !== 'STUDENT_ADMIN') return fail(res, 403, 'forbidden');

  const body = (req.body || {}) as Payload;
  const studentId = String(body.studentId || '').trim();
  const to = sanitizeTo(body.to);
  const message = sanitizeMessage(body.message);
  // مفتاح مستند طالب: uid (أحرف-أرقام-شرطة-شرطة سفلية) — الفحص ده بيقفل
  // أي محاولة path traversal من أول خطوة (وبعدها encodeURIComponent برضه)
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(studentId)) return fail(res, 400, 'bad-request');
  if (!to) return fail(res, 400, 'bad-request');
  if (!message) return fail(res, 400, 'bad-message');
  if (body.kind !== undefined && !isMessageKind(body.kind)) return fail(res, 400, 'bad-request');
  const kind = body.kind;

  // ملف الطالب هو مصدر المستلم الوحيد
  let student: Record<string, unknown>;
  try {
    const doc = await getFirestoreDocument('students', studentId);
    if (!doc) return fail(res, 404, 'student-not-found');
    student = decodeFirestoreDocument(doc);
  } catch (error) {
    if (error instanceof FirestoreRestError) return fail(res, error.status, error.code);
    return fail(res, 502, 'firestore-error');
  }

  const inviteRaw = student.parentInvite;
  const invite = inviteRaw && typeof inviteRaw === 'object' ? inviteRaw as Record<string, unknown> : null;
  let recipient = '';
  let outgoing: OutgoingMessage;
  if (to === 'student') {
    recipient = String(student.email ?? '').trim().toLowerCase();
    const name = String(student.fullNameAr || student.fullName || '').trim();
    outgoing = buildStudentMessage(name, message, kind);
  } else {
    // «البطل»: الرسالة لولي الأمر لمشتركي Elite بس — والدعوة لازم تكون سارية
    if (String(student.subscriptionPlan ?? '') !== 'Elite') return fail(res, 403, 'not-elite');
    if (!invite || String(invite.status ?? '') === 'revoked') return fail(res, 409, 'no-parent');
    recipient = String(invite.email ?? '').trim().toLowerCase();
    outgoing = buildParentMessage(message, kind);
  }
  if (!isEmail(recipient)) return fail(res, 404, 'no-email');

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return fail(res, 503, 'email-not-configured');
  const from = process.env.NOTIFY_FROM || 'SSP <onboarding@resend.dev>';

  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [recipient],
        subject: outgoing.subject,
        text: outgoing.text,
        html: outgoing.html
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
