/**
 * عدّادات الباقة: قراءة وكتابة.
 * =============================
 * المصدر الدائم هو مستند الطالب في Firestore (حقل `usage`)، وده اللي بيخلي
 * العدّاد يعيش بعد reload وبعد ما الطالب يمسح التطبيق ويثبّته تاني.
 *
 * `localStorage` هنا مش مصدر حقيقة، هو **حزام أمان** لحالتين:
 * 1. الكتابة على السيرفر فشلت (أوفلاين أو قواعد): العدّاد المحلي بيفضل معروف
 *    للجهاز، فالطالب ما يقدرش يرجع من الصفر بـ refresh.
 * 2. نفس اليوم على نفس الجهاز: بناخد الأكبر بين السيرفر والجهاز (mergeUsage).
 *
 * القاعدة اللي بتحكم الملف كله: **فشل الكتابة ما بيكسرش المذاكرة**. كل دالة هنا
 * بترجع نتيجة أو بتسكت، ومفيش واحدة بترمي استثناء للواجهة.
 */
import type { PlanUsage } from '../types';
import { mergeUsage, type UsageCounters } from './tierGates';
import { saveStudentUsage } from './studentsService';

const mirrorKey = (studentId: string): string => `ssp_usage_${encodeURIComponent(studentId)}`;

const hasStorage = (): boolean => {
  try {
    return typeof window !== 'undefined' && !!window.localStorage;
  } catch {
    return false;
  }
};

/** آخر عدّادات اتحفظت على الجهاز (null لو مفيش أو المقروء تالف) */
export const readUsageMirror = (studentId: string | undefined): PlanUsage | null => {
  if (!studentId || !hasStorage()) return null;
  try {
    const raw = window.localStorage.getItem(mirrorKey(studentId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PlanUsage;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
};

/** حفظ العدّادات على الجهاز (بيتجاهل أي فشل: وضع التصفح الخاص مثلاً) */
export const writeUsageMirror = (studentId: string | undefined, usage: PlanUsage): void => {
  if (!studentId || !hasStorage()) return;
  try {
    window.localStorage.setItem(mirrorKey(studentId), JSON.stringify(usage));
  } catch {
    /* التخزين ممتلئ أو مقفول: السيرفر هو المصدر، فبنكمل */
  }
};

/**
 * العدّادات اللي نشتغل عليها: الأكبر بين اللي على السيرفر واللي على الجهاز،
 * بعد تصفير اللي فاتح فترته.
 */
export const readUsage = (
  studentId: string | undefined,
  stored: PlanUsage | null | undefined,
  now: Date
): UsageCounters => mergeUsage(stored, readUsageMirror(studentId), now);

/**
 * كتابة العدّادات: الجهاز الأول (فوري) وبعدها السيرفر.
 *
 * بترجع true لو السيرفر قبل الكتابة. لو رجعت false، الحالة المحلية لسه فيها
 * الرقم الصح، وأول كتابة ناجحة بعدها بتبعت العدّاد كامل (مش فرق)، فالرقم
 * بيتصلّح لوحده من غير طابور مهام.
 */
export const commitUsage = async (
  studentId: string | undefined,
  usage: PlanUsage,
  now: Date = new Date()
): Promise<boolean> => {
  if (!studentId) return false;
  const stamped: PlanUsage = { ...usage, updatedAt: now.toISOString() };
  writeUsageMirror(studentId, stamped);
  try {
    const result = await saveStudentUsage(studentId, stamped);
    return result.ok;
  } catch {
    // حتى لو الدالة رمت (نسخة قديمة من الخدمة)، الكويز بيكمّل
    return false;
  }
};
