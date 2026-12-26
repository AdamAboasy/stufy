/**
 * قواعد لينك دعوة المدرس — منطق نقي بيتختبر (مفيش Firebase ولا DOM).
 *
 * اللينك مفتوح: آدم بيعمله من غير ما يكتب إيميل، وبيفضل شغال لحد ما يتلغى أو
 * تنتهي مدته، وأكتر من مدرس يقدر يستخدمه. البوابة بقت **موافقة الإدارة** على
 * ملف المدرس، مش حرق اللينك.
 */

import { emailIssue, type EmailIssue } from './contact';

/** سقف أمان: اللينك المفتوح ما يفضلش يولّد حسابات للأبد */
export const TEACHER_INVITE_MAX_USES = 50;

/**
 * فحص إيميل الدعوة وقت إنشائها: **الفاضي مسموح** لأنه معناه لينك مفتوح.
 *
 * أي فحص بيتعامل مع الفاضي كخطأ («اكتب البريد الإلكتروني») بيمنع آدم من إنه
 * يعمل لينك مفتوح من شاشة الأدمن، وده بالظبط اللي كان بيحصل: الخانة مش
 * `required` بس الـsubmit كان بيرفض الفاضي.
 */
export const inviteEmailIssue = (raw: string | null | undefined): EmailIssue | null => {
  const value = String(raw ?? '').trim();
  if (!value) return null;
  return emailIssue(value);
};

export interface TeacherInviteShape {
  /** إيميل محدَّد، أو غايب = لينك مفتوح */
  email?: string;
  status: 'pending' | 'redeemed' | 'revoked';
  expiresAt: string;
  uses?: number;
}

/** لينك مفتوح: مش مربوط بإيميل حد */
export const teacherInviteIsOpen = (invite: Pick<TeacherInviteShape, 'email'>): boolean =>
  !(invite.email || '').trim();

/** اللينك ده يقبل الإيميل ده؟ المفتوح بيقبل أي إيميل */
export const teacherInviteAccepts = (
  invite: Pick<TeacherInviteShape, 'email'>,
  email: string
): boolean => {
  const target = (invite.email || '').trim().toLowerCase();
  if (!target) return true;
  return target === (email || '').trim().toLowerCase();
};

/** اللينك لسه صالح: مش ملغي، مش منتهي، ولسه ما وصلش سقف الاستخدام */
export const teacherInviteUsable = (
  invite: Pick<TeacherInviteShape, 'status' | 'expiresAt' | 'uses'>,
  now: number
): boolean => {
  if (invite.status !== 'pending') return false;
  const expires = new Date(invite.expiresAt).getTime();
  if (!Number.isFinite(expires) || expires <= now) return false;
  return (invite.uses ?? 0) < TEACHER_INVITE_MAX_USES;
};
