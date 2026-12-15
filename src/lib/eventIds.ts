/**
 * حاجات نقية للأحداث (من غير Firebase): مفتاح اليوم، والـ id الحتمي للحدث.
 * الـ id هو اللي بيمنع التكرار: نفس (معرّف + حدث + يوم) = نفس المستند.
 */
import type { AnalyticsEvent } from './analyticsEvents';

export const dayKey = (d: Date = new Date()): string =>
  `${d.getFullYear()}-${`${d.getMonth() + 1}`.padStart(2, '0')}-${`${d.getDate()}`.padStart(2, '0')}`;

export const eventDocId = (anonId: string, event: AnalyticsEvent, day: string): string =>
  `${anonId || 'anon'}_${event}_${day}`.replace(/[^\w-]/g, '_').slice(0, 200);
