// Vercel serverless: يبعت لـ NOTIFY_TO إيميل بتفاصيل التسجيل الجديد (عن طريق Resend).
// الطلب لازم يكون بـ Firebase ID token صحيح للإيميل نفسه (الحساب اتعمل للتو).
import { verifyIdToken } from './_lib/idtoken.js';
import { sanitizeRegistration, buildRegistrationEmail } from './_lib/notify.js';
import { bearer, isPost, type ApiRequest, type ApiResponse } from './_lib/http.js';

/** آخر مرة اتبعت فيها إيميل إشعار لكل حساب — رافع الفيضان عن صندوق الإدارة */
const lastSentAt = new Map<string, number>();
const THROTTLE_MS = 60_000;

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<unknown> {
  if (!isPost(req)) return res.status(405).json({ ok: false, error: 'method' });
  const env = process.env;
  const projectId = env.FIREBASE_PROJECT_ID || 'study-managment-45332';
  const auth = await verifyIdToken(bearer(req.headers), projectId);
  if (!auth.ok) return res.status(401).json({ ok: false, error: 'unauthorized' });

  // أي حساب مسجّل يقدر يستدعي الـAPI طول ما هو داخل — بدون حد هنا كان واحد
  // بتوكن واحد يقدر يغراق إيميل فريق SSP ويحرق رصيد Resend. الإشعار الأصلي
  // مرة واحدة لكل تسجيل ناجح، فالحد ده ما بيقطعش حاجة شرعية.
  const now = Date.now();
  if (lastSentAt.size > 1000) {
    for (const [uid, at] of lastSentAt) if (now - at >= THROTTLE_MS) lastSentAt.delete(uid);
  }
  const previous = lastSentAt.get(auth.uid) ?? 0;
  if (now - previous < THROTTLE_MS) return res.status(429).json({ ok: false, error: 'throttled' });

  const data = sanitizeRegistration(req.body);
  if (!data) return res.status(400).json({ ok: false, error: 'invalid' });
  if (data.email !== auth.email) return res.status(403).json({ ok: false, error: 'email-mismatch' });

  if (!env.RESEND_API_KEY) return res.status(503).json({ ok: false, error: 'email-not-configured' });
  const mail = buildRegistrationEmail(data);
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: env.NOTIFY_FROM || 'SSP <onboarding@resend.dev>',
        to: [env.NOTIFY_TO || 'smartstudyplanner641@gmail.com'],
        reply_to: data.email,
        subject: mail.subject,
        text: mail.text
      })
    });
    if (!r.ok) return res.status(502).json({ ok: false, error: 'email-failed' });
    lastSentAt.set(auth.uid, Date.now());
    return res.status(200).json({ ok: true });
  } catch {
    return res.status(502).json({ ok: false, error: 'email-failed' });
  }
}
