/**
 * عميل API «رسالة من الأدمن للطالب» — نفس أسلوب adminActivationApi:
 * الطلب بيتبعت بـ Bearer ID token والأدمن بتاعه، والسيرفر بيتحقق من دوره
 * ويعيد قراءة ملف الطالب لوحده قبل ما يبعت إيميل عبر Resend.
 */
import type { MessageTemplateType } from './messageTemplates';

export interface SendMessagePayload {
  /** مفتاح مستند الطالب (student.id) */
  studentId: string;
  to: 'student' | 'parent';
  message: string;
  /** نوع الرسالة (طالب أو ولي الأمر) — بيأثر على عنوان الإيميل */
  kind?: MessageTemplateType;
}

export const sendStudentMessage = async (
  idToken: string,
  payload: SendMessagePayload
): Promise<{ ok: boolean; error?: string }> => {
  try {
    const res = await fetch('/api/send-message', {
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
