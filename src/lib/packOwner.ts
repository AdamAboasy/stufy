/**
 * ملكية حزمة الأسئلة الأوفلاين — مين صاحب النسخة المخزّنة على الجهاز.
 * ================================================================
 * ليه الملف ده موجود؟
 *
 * حزمة الأسئلة الأوفلاين بتخزّن **البنك بعد ما الإجابات تدمج فيه** في
 * Cache Storage المتصفح (عشان المذاكرة تشتغل من غير نت). الكاش ده مشترك
 * بين كل الحسابات على نفس المتصفح: من غير ربط بمالك النسخة، أي حد يدخل
 * على الجهاز بعده بياخد الإجابات المخزّنة — من غير ما السيرفر يتحقق من
 * هويته ولا من استحقاقه ولا من حدود باقته.
 *
 * الحل: كل نسخة مخزّنة بتتحمل هيدر `x-ssp-pack-owner` فيه uid صاحبها،
 * والـservice worker **مش بيرجّع** أي نسخة ملكها حد تاني (حتى لو الصفحة
 * ما تعرفش مين داخل). الصفحة بتبلّغ الـworker بالـuid الحالي مع كل
 * تغيّر في الجلسة، والـworker بينسخ النسخة المخزّنة في الذاكرة لما
 * الـworker نفسه يرجع من جديد.
 *
 * الوحدة دي **نقية**: مفيش Firebase ولا DOM إجباري، عشان تتستخدم في
 * الاختبارات (Node) وفي التطبيق (المتصفح) بنفس الشكل.
 */

/** هيدر ملكية النسخة المخزّنة — لازم يطابق `PACK_OWNER_HEADER` في public/sw.js */
export const PACK_OWNER_HEADER = 'x-ssp-pack-owner';

/** نوع الرسالة اللي الصفحة بتبعتها للـservice worker */
export const SET_PACK_OWNER_MESSAGE = 'SET_PACK_OWNER';

/** المفتاح اللي الـworker بيحفظ فيه مالك النسخة جوه كاش الحزمة */
export const PACK_OWNER_KEY = '/__ssp_pack_owner__';

/**
 * مالك نسخة معروف؟ (سلسلة فاضية = مفيش صاحب)
 * uid بتاع Firebase = حروف وأرقام وشرطات، والحد الأقصى 128 حرف.
 */
export const normalizePackOwner = (owner: unknown): string => {
  const value = String(owner ?? '').trim();
  return /^[A-Za-z0-9_-]{1,128}$/.test(value) ? value : '';
};

/**
 * النسخة المخزّنة دي ملكها صاحب الجلسة الحالي؟
 * - من غير هيدر ملكية ⇒ دي النسخة الساكنة العامة (من غير إجابات) ⇒ أي حد يقدر ياخدها.
 * - مع هيدر ⇒ لازم يطابق مالك الجلسة بالظبط.
 */
export const packBelongsTo = (ownerHeader: string | null | undefined, currentOwner: string | null | undefined): boolean => {
  const owner = normalizePackOwner(ownerHeader);
  if (!owner) return true; // النسخة الساكنة العامة: من غير إجابات
  const current = normalizePackOwner(currentOwner);
  return !!current && owner === current;
};

/** يبعت مالك الجلسة الحالي للـservice worker (بأمان — من غير استثناءات) */
export const setPackOwner = (owner: string | null | undefined): void => {
  if (typeof navigator === 'undefined') return;
  const sw = (navigator as Navigator & { serviceWorker?: ServiceWorkerContainer }).serviceWorker;
  if (!sw) return;
  const message = { type: SET_PACK_OWNER_MESSAGE, owner: normalizePackOwner(owner) };
  const post = (target: ServiceWorker | null | undefined): void => {
    try {
      target?.postMessage(message);
    } catch {
      /* الـworker مش جاهز — مش مهم، هيبعت تاني */
    }
  };
  post(sw.controller);
  if (!sw.controller) {
    // أول زيارة: الـworker لسه ماخدش تحكم الصفحة
    sw.ready.then(registration => post(registration.active)).catch(() => undefined);
  }
};
