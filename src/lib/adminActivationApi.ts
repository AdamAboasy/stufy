/**
 * عميل API الإيميلات اللي بتشتغل من السيرفر (Vercel functions) — من غير أي
 * مفاتيح في المتصفح: الطلب بيتبعت بـ Bearer ID token والأدمن بتاعه، والسيرفر
 * بيتحقق من صلاحيته (role admin/superadmin) قبل ما يبعت إيميل عبر Resend.
 */

export interface SendActivationCodePayload {
  /** كود التفعيل كما هو — السيرفر بيعيد قراءته من قاعدة البيانات بنفسه */
  code: string;
  recipientEmail: string;
  studentName?: string;
}

export const sendActivationCodeEmail = async (
  idToken: string,
  payload: SendActivationCodePayload
): Promise<{ ok: boolean; error?: string }> => {
  try {
    const res = await fetch('/api/send-activation-code', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`
      },
      body: JSON.stringify(payload)
    });
    if (res.ok) return { ok: true };
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    return { ok: false, error: body?.error || `http-${res.status}` };
  } catch {
    return { ok: false, error: 'network' };
  }
};
