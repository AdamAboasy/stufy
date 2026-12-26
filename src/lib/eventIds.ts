/**
 * حاجات نقية للأحداث (من غير Firebase): مفتاح اليوم، والـ id الحتمي للحدث.
 * الـ id هو اللي بيمنع التكرار: نفس (معرّف + حدث + يوم) = نفس المستند.
 *
 * **المعرّف لازم يطابق قواعد Firestore**: القاعدة بتقفل المعرّف المجهول
 * على `^[A-Za-z0-9_-]{1,40}$` وبتطلب إن مفتاح المستند = (المعرّف + الحدث +
 * اليوم). فبننضّف المعرّف هنا قبل ما نكتبه، عشان أي معرّف قديم من
 * localStorage ما يبقاش سبب رفض الكتابة بصمت.
 */
import type { AnalyticsEvent } from './analyticsEvents';

export const dayKey = (d: Date = new Date()): string =>
  `${d.getFullYear()}-${`${d.getMonth() + 1}`.padStart(2, '0')}-${`${d.getDate()}`.padStart(2, '0')}`;

/** المعرّف المجهول بعد التنضيف: نفس اللي القاعدة بتقبله */
export const anonIdSafe = (anonId: string): string =>
  (anonId || 'anon').replace(/[^\w-]/g, '_').slice(0, 40);

export const eventDocId = (anonId: string, event: AnalyticsEvent, day: string): string =>
  `${anonIdSafe(anonId)}_${event}_${day}`.replace(/[^\w-]/g, '_').slice(0, 200);
