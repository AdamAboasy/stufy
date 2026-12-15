// Vercel serverless: يبعت لـ NOTIFY_TO إيميل بتفاصيل التسجيل الجديد (عن طريق Resend).
// الطلب لازم يكون بـ Firebase ID token صحيح للإيميل نفسه (الحساب اتعمل للتو).
import { verifyIdToken } from './_lib/idtoken.js';
import { sanitizeRegistration, buildRegistrationEmail } from './_lib/notify.js';
import { bearer, isPost, type ApiRequest, type ApiResponse } from './_lib/http.js';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<unknown> {
  if (!isPost(req)) return res.status(405).json({ ok: false, error: 'method' });
  const env = process.env;
  const projectId = env.FIREBASE_PROJECT_ID || 'study-managment-45332';
  const auth = await verifyIdToken(bearer(req.headers), projectId);
  if (!auth.ok) return res.status(401).json({ ok: false, error: 'unauthorized' });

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
    return res.status(200).json({ ok: true });
  } catch {
    return res.status(502).json({ ok: false, error: 'email-failed' });
  }
}
