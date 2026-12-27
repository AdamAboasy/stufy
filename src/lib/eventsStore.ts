/**
 * تخزين الأحداث في Firestore عشان لوحة القياس تقرا منها.
 * الـ Analytics بتبعت نفس الحدث لجوجل، لكن الأرقام في اللوحة لازم تتحسب من
 * حاجة نقدر نقراها، ودي اللي بنكتبها هنا.
 *
 * الخصوصية: مفيش إيميل ولا اسم ولا رقم تليفون. معرّف مجهول، والحدث مربوط بالحساب
 * بعد الدخول. والـ doc id نفسه هو اللي بيمنع التكرار.
 */
import { collection, doc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { db } from './firebase';
import type { AnalyticsEvent } from './analyticsEvents';
import { anonIdSafe, dayKey, eventDocId } from './eventIds';

export { anonIdSafe, dayKey, eventDocId } from './eventIds';

export const EVENTS_COLLECTION = 'events';

/** كتابة حدث. أي فشل بيتبلع: القياس ما بيكسرش التطبيق. */
export const recordEvent = async (
  event: AnalyticsEvent,
  anonId: string,
  params: Record<string, unknown> = {},
  now: Date = new Date()
): Promise<void> => {
  try {
    const day = dayKey(now);
    // المعرّف بيتنضّف قبل ما يتكتب — نفس القيمة اللي بتتحقق منها القاعدة
    // (القاعدة بتقفل المعرّف المجهول على [A-Za-z0-9_-] وبتربطه بمفتاح المستند)
    const safeAnonId = anonIdSafe(anonId);
    await setDoc(doc(db, EVENTS_COLLECTION, eventDocId(safeAnonId, event, day)), {
      event,
      anonId: safeAnonId,
      day,
      params,
      at: serverTimestamp()
    });
  } catch {
    /* نتجاهل */
  }
};

export interface StoredEvent {
  event: AnalyticsEvent;
  anonId: string;
  day: string;
}

/** آخر أحداث الفترة — للوحة الإدارة بس (القواعد بتمنع غير الأدمن) */
export const fetchRecentEvents = async (days: number): Promise<StoredEvent[]> => {
  const from = new Date();
  from.setDate(from.getDate() - days);
  const q = query(
    collection(db, EVENTS_COLLECTION),
    where('day', '>=', dayKey(from)),
    orderBy('day', 'desc'),
    limit(5000)
  );
  const snap = await getDocs(q);
  return snap.docs.map(d => d.data() as StoredEvent);
};
