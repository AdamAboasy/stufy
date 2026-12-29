/**
 * تجربة واحدة لكل رقم تليفون — القاعدة النقية (من غير شبكة).
 * ==========================================================
 * ليه الملف ده موجود؟
 *
 * التسجيل من غير كود بيدي تجربة ٣ أيام على الباقة اللي الطالب اختارها
 * (حتى «بطل»)، ومفيش حاجة كانت بتمنع نفس الطالب يعمل حساب تاني بإيميل جديد
 * كل ٣ أيام. الرقم اللي بيتجمّع في التسجيل أصلًا (`phoneNumber`) هو المفتاح
 * الطبيعي لمنع التكرار.
 *
 * القاعدة هنا نقية عشان تتختبر: تحويل الرقم لشكل واحد، و«الرقم ده استخدم
 * تجربة قبل كده؟» من مستندات الطلاب اللي رجعت من Firestore.
 */

/**
 * شكل واحد للرقم للمقارنة: أرقام لاتينية، من غير رموز، ومصر بتتحسب واحدة
 * (`+201012345678` = `00201012345678` = `01012345678` = `201012345678`).
 * غير كده بيرجع الأرقام زي ما هي (دولي من غير +).
 */
export const phoneKey = (raw: unknown): string => {
  const text = String(raw ?? '')
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x06f0));
  let digits = text.replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) digits = digits.slice(2);
  // مصر: ٢٠ + ١٠ أرقام (1xxxxxxxxx) = ‎0 + ١٠ أرقام
  if (digits.startsWith('20') && digits.length === 12) digits = `0${digits.slice(2)}`;
  return digits;
};

/** أشكال الرقم اللي ممكن تكون متخزنة في مستند الطالب (للاستعلام) */
export const phoneVariants = (raw: unknown): string[] => {
  const key = phoneKey(raw);
  const trimmed = String(raw ?? '').trim();
  const out = new Set<string>();
  if (trimmed) out.add(trimmed);
  if (!key) return [...out];
  out.add(key);
  if (key.startsWith('0')) {
    out.add(`+20${key.slice(1)}`);
    out.add(`20${key.slice(1)}`);
  }
  return [...out];
};

/** مستند طالب فيه تجربة؟ (أول عنصر في activationHistory هو آخر تفعيل) */
export const isTrialStudentDoc = (doc: Record<string, unknown> | null | undefined): boolean => {
  const history = (doc as { activationHistory?: unknown } | null | undefined)?.activationHistory;
  if (!Array.isArray(history) || history.length === 0) return false;
  const first = history[0] as { isTrial?: unknown; code?: unknown } | null;
  if (!first || typeof first !== 'object') return false;
  return first.isTrial === true || first.code === 'TRIAL';
};

/** الرقم ده استخدم تجربة قبل كده؟ */
export const trialUsedBy = (
  docs: (Record<string, unknown> | null | undefined)[] | null | undefined,
  raw: unknown
): boolean => {
  const key = phoneKey(raw);
  if (!key) return false;
  for (const doc of Array.isArray(docs) ? docs : []) {
    if (!doc) continue;
    if (phoneKey(doc.phoneNumber) !== key) continue;
    if (isTrialStudentDoc(doc)) return true;
  }
  return false;
};
