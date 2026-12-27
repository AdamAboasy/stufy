/**
 * إشعار الفريق بتسجيل جديد — نفس سلوك `api/register-notify.ts` في Vite:
 * الطلب لازم يكون بـFirebase ID token صحيح لنفس الإيميل، والإرسال عبر Resend.
 * المنطق مستورد من `api/_lib` (مفيش نسخة تانية منه).
 */
import { NextResponse } from 'next/server';
import { verifyIdToken } from '../../../../api/_lib/idtoken';
import { buildRegistrationEmail, sanitizeRegistration } from '../../../../api/_lib/notify';
import { reserveNotifySlot } from '../../../../api/_lib/notifyGuard';

export const runtime = 'nodejs';

export async function POST(request: Request): Promise<NextResponse> {
  const env = process.env;
  const projectId = env.FIREBASE_PROJECT_ID || 'study-managment-45332';

  const header = request.headers.get('authorization') || '';
  const token = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  const auth = await verifyIdToken(token, projectId);
  if (!auth.ok) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const data = sanitizeRegistration(body);
  if (!data) return NextResponse.json({ ok: false, error: 'invalid' }, { status: 400 });
  if (data.email !== auth.email) return NextResponse.json({ ok: false, error: 'email-mismatch' }, { status: 403 });

  if (!env.RESEND_API_KEY) return NextResponse.json({ ok: false, error: 'email-not-configured' }, { status: 503 });

  // نفس الحارس الموزّع بتاع نسخة Vite: مرة واحدة لكل حساب + سقف عام بالساعة.
  // من غيره كان المسار ده بيبعت إيميل لكل طلب (بلا أي حد).
  const reservation = await reserveNotifySlot(auth.uid);
  if (!reservation.allowed) {
    return NextResponse.json(
      { ok: false, error: reservation.reason === 'budget' ? 'budget' : 'throttled' },
      { status: 429 }
    );
  }

  const mail = buildRegistrationEmail(data);
  try {
    const sent = await fetch('https://api.resend.com/emails', {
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
    if (!sent.ok) {
      await reservation.release?.();
      return NextResponse.json({ ok: false, error: 'email-failed' }, { status: 502 });
    }
    return NextResponse.json({ ok: true });
  } catch {
    await reservation.release?.();
    return NextResponse.json({ ok: false, error: 'email-failed' }, { status: 502 });
  }
}
