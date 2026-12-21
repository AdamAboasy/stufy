/**
 * القياس — إرسال الأحداث لـFirebase Analytics.
 * العقد (أسماء الأحداث والمعاملات المسموحة) في analyticsEvents.ts،
 * عشان يتختبر من غير Firebase.
 */
import { initAnalytics } from './firebase';
import { AnalyticsEvent, cleanParams } from './analyticsEvents';
import { recordEvent } from './eventsStore';

export { EVENT_PARAMS } from './analyticsEvents';
export type { AnalyticsEvent } from './analyticsEvents';

const ANON_KEY = 'ssp_anon_id';

/** معرّف مجهول للجهاز الحالي — عشوائي، مالوش أي علاقة بالإيميل أو الاسم */
export const anonymousId = (): string => {
  try {
    const existing = localStorage.getItem(ANON_KEY);
    if (existing) return existing;
    const bytes = new Uint8Array(9);
    crypto.getRandomValues(bytes);
    const id = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(ANON_KEY, id);
    return id;
  } catch {
    return '';
  }
};

/** ربط الأحداث بالحساب (مش بالجهاز) — بيتنادى مرة بعد الدخول/التسجيل */
export const identifyAccount = async (): Promise<void> => {
  try {
    const analytics = await initAnalytics();
    if (!analytics) return;
    const { setUserId } = await import('firebase/analytics');
    setUserId(analytics, anonymousId());
  } catch {
    /* القياس ما بيكسرش التطبيق */
  }
};

/** تسجيل حدث. ما بترجعش حاجة وما بترميش أخطاء. */
export const track = async (
  event: AnalyticsEvent,
  params?: Record<string, unknown>
): Promise<void> => {
  const clean = cleanParams(event, params);
  // نفس الحدث بيتكتب في Firestore كمان، عشان لوحة القياس تقراه.
  // الـ doc id حتمي (معرّف + حدث + يوم)، فالتكرار ما بيزوّدش العدد.
  void recordEvent(event, anonymousId(), clean);
  try {
    const analytics = await initAnalytics();
    if (!analytics) return;
    const { logEvent } = await import('firebase/analytics');
    logEvent(analytics, event, clean);
  } catch {
    /* القياس ما بيكسرش التطبيق */
  }
};
