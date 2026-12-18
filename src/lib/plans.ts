/**
 * الباقات + التجربة المجانية — منطق نقي بيتختبر.
 * الاشتراك والتجربة بيتمّوا عن طريق الواتساب (الأدمن يبعت الكود)، والباقة بتتحدد من الكود نفسه.
 */
import type { SubscriptionPlan } from '../types/index.ts';

export const TRIAL_DAYS = 3;
// رقم الدعم اتشال من الكود بطلب من صاحب المشروع (١٦/١٢/٢٠٢٦).
// التواصل بقى على الإيميل ده. لو رجع رقم تاني، يتحط من إعدادات البيئة (VITE_SUPPORT_WHATSAPP) مش في الكود.
export const SUPPORT_WHATSAPP: string = (import.meta as any)?.env?.VITE_SUPPORT_WHATSAPP ?? '';
export const SUPPORT_EMAIL = 'smartstudyplanner641@gmail.com';

export interface PlanInfo {
  id: SubscriptionPlan;
  nameAr: string;
  nameEn: string;
  /** أقصى عدد مواد في الخطة (ممكن يختار أقل). Infinity = من غير حد (Elite) */
  maxSubjects: number;
  taglineAr: string;
  taglineEn: string;
}

/**
 * الأسماء المعروضة — أربع فئات بس: مجاني · شاطر · دحيح · بطل.
 *
 * **القيم المخزّنة ما اتغيرتش**: `Free` · `Basic` · `Pro` · `Elite VIP` · `Elite`.
 * `firestore.rules` و`api/_lib/notify.ts` وأكواد التفعيل القديمة كلها بتقرا القيم
 * دي، فتغييرها محتاج migration ونشر قواعد.
 *
 * `Pro` و`Elite VIP` بيتعرضوا الاتنين **«دحيح»**، والفرق بينهم في الحد بس
 * (٦ مواد مقابل ٨) — عشان كده الحد بيتكتب جنب الاسم في كل شاشة.
 */
export const PLAN_DISPLAY: Record<SubscriptionPlan, { ar: string; en: string }> = {
  Free: { ar: 'مجاني', en: 'Free' },
  Basic: { ar: 'شاطر', en: 'Basic' },
  Pro: { ar: 'دحيح', en: 'Pro' },
  'Elite VIP': { ar: 'دحيح', en: 'VIP' },
  Elite: { ar: 'بطل', en: 'Elite' }
};

/** اسم الباقة المعروض لأي قيمة مخزّنة (وأي قيمة غريبة بترجع زي ما هي) */
export const planDisplayName = (plan: string | undefined, isArabic: boolean): string => {
  const found = plan ? PLAN_DISPLAY[plan as SubscriptionPlan] : undefined;
  if (!found) return plan || (isArabic ? 'مجاني' : 'Free');
  return isArabic ? found.ar : found.en;
};

export const PLAN_CATALOG: PlanInfo[] = [
  { id: 'Free', nameAr: PLAN_DISPLAY.Free.ar, nameEn: PLAN_DISPLAY.Free.en, maxSubjects: 2, taglineAr: 'جرّب التطبيق بمادتين', taglineEn: 'Try the app with two subjects' },
  { id: 'Basic', nameAr: PLAN_DISPLAY.Basic.ar, nameEn: PLAN_DISPLAY.Basic.en, maxSubjects: 4, taglineAr: 'لحد ٤ مواد', taglineEn: 'Up to 4 subjects' },
  { id: 'Pro', nameAr: PLAN_DISPLAY.Pro.ar, nameEn: PLAN_DISPLAY.Pro.en, maxSubjects: 6, taglineAr: 'لحد ٦ مواد', taglineEn: 'Up to 6 subjects' },
  { id: 'Elite VIP', nameAr: PLAN_DISPLAY['Elite VIP'].ar, nameEn: PLAN_DISPLAY['Elite VIP'].en, maxSubjects: 8, taglineAr: 'لحد ٨ مواد', taglineEn: 'Up to 8 subjects' },
  { id: 'Elite', nameAr: PLAN_DISPLAY.Elite.ar, nameEn: PLAN_DISPLAY.Elite.en, maxSubjects: Infinity, taglineAr: 'كل المواد من غير حد', taglineEn: 'Every subject, no limit' }
];

export const PAID_PLANS = PLAN_CATALOG.filter(p => p.id !== 'Free');

/**
 * الباقات اللي بتتباع دلوقتي — أربع فئات بس.
 *
 * `Elite VIP` **مش بتتباع من ١٨/١٢/٢٠٢٦**: شيلناها من شاشة الباقات ومولّد
 * الأكواد، لكن القيمة المخزّنة والحد بتاعها (٨ مواد) فضلوا زي ما هم عشان
 * الطلبة اللي معاهم كود قديم ما ينزلوش لـ٦ مواد من غير ما حد يطلب.
 * العرض بتاعها بقى «دحيح» زي `Pro`، والفرق بينهم في الحد بس.
 */
export const SELLABLE_PLANS = PLAN_CATALOG.filter(p => p.id !== 'Elite VIP');

export const planInfo = (plan: string | undefined): PlanInfo =>
  PLAN_CATALOG.find(p => p.id === plan) || PLAN_CATALOG[0];

export const DAY_MS = 24 * 3600 * 1000;

interface PlanHolder {
  subscriptionPlan?: string;
  subscriptionExpiryDate?: string;
  activationHistory?: { isTrial?: boolean }[];
  /** وقت بداية التجربة — بيكتبه السيرفر نفسه وقت إنشاء الحساب */
  trialStartedAt?: unknown;
}

/** بيحوّل أي شكل وقت جاي من Firestore (Timestamp أو ISO) لميلي ثانية */
const toMs = (value: unknown): number => {
  if (!value) return NaN;
  if (typeof value === 'string') return new Date(value).getTime();
  const maybe = value as { toDate?: () => Date; seconds?: number };
  if (typeof maybe.toDate === 'function') return maybe.toDate().getTime();
  if (typeof maybe.seconds === 'number') return maybe.seconds * 1000;
  return NaN;
};

/** نهاية التجربة = بدايتها + ٣ أيام، والبداية من السيرفر مش من العميل */
export const trialEndsAt = (s: PlanHolder): number => {
  const start = toMs(s.trialStartedAt);
  return Number.isFinite(start) ? start + TRIAL_DAYS * DAY_MS : NaN;
};

/** الاشتراك انتهى؟ (الباقة المجانية مبتنتهيش) */
export const isExpired = (s: PlanHolder, now = Date.now()): boolean => {
  if (!s.subscriptionPlan || s.subscriptionPlan === 'Free') return false;
  // التجربة بتخلص من وقت بدايتها المحفوظ على السيرفر، مش من تاريخ بيكتبه العميل
  if (isTrial(s)) {
    const trialEnd = trialEndsAt(s);
    if (Number.isFinite(trialEnd)) return trialEnd <= now;
  }
  const t = s.subscriptionExpiryDate ? new Date(s.subscriptionExpiryDate).getTime() : NaN;
  return Number.isFinite(t) && t <= now;
};

/** الباقة اللي بتتطبّق فعلاً دلوقتي: لو الاشتراك/التجربة خلصت بيرجع للمجانية */
export const effectivePlan = (s: PlanHolder, now = Date.now()): SubscriptionPlan =>
  isExpired(s, now) ? 'Free' : planInfo(s.subscriptionPlan).id;

export const subjectLimit = (s: PlanHolder, now = Date.now()): number => planInfo(effectivePlan(s, now)).maxSubjects;

/** آخر تفعيل كان كود تجربة؟ */
export const isTrial = (s: PlanHolder): boolean => !!s.activationHistory?.[0]?.isTrial;

/** الأيام الباقية (تقريب لفوق). null لو الباقة مجانية أو مفيش تاريخ */
export const daysLeft = (s: PlanHolder, now = Date.now()): number | null => {
  if (!s.subscriptionPlan || s.subscriptionPlan === 'Free') return null;
  const trialEnd = isTrial(s) ? trialEndsAt(s) : NaN;
  const t = Number.isFinite(trialEnd)
    ? trialEnd
    : s.subscriptionExpiryDate
    ? new Date(s.subscriptionExpiryDate).getTime()
    : NaN;
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.ceil((t - now) / DAY_MS));
};

/** تاريخ انتهاء الكود: أيام (تجربة) لو durationDays موجودة، وإلا شهور */
export const codeExpiry = (base: Date, durationMonths: number, durationDays?: number): Date => {
  const out = new Date(base);
  if (durationDays && durationDays > 0) {
    out.setTime(out.getTime() + durationDays * DAY_MS);
  } else {
    out.setMonth(out.getMonth() + Number(durationMonths || 0));
  }
  return out;
};

export const isUnlimited = (limit: number): boolean => !Number.isFinite(limit);

/** نص حد المواد للعرض: «4» أو «كل المواد» */
export const limitLabel = (limit: number, isArabic: boolean): string =>
  isUnlimited(limit) ? (isArabic ? 'كل المواد' : 'All subjects') : String(limit);

/** قص قائمة المواد على حد الباقة (بنحافظ على الترتيب) */
export const clampSubjects = (ids: string[], limit: number): string[] => ids.slice(0, Math.max(0, limit));

export interface WhatsAppWho {
  name?: string;
  email?: string;
  studentId?: string;
}

const who = (w: WhatsAppWho, ar: boolean): string => {
  const parts = [w.name && `${ar ? 'الاسم' : 'Name'}: ${w.name}`, w.studentId && `${ar ? 'كود الطالب' : 'Student ID'}: ${w.studentId}`, w.email && `${ar ? 'الإيميل' : 'Email'}: ${w.email}`]
    .filter(Boolean);
  return parts.length ? `\n${parts.join('\n')}` : '';
};

export type PlanRequestKind = 'subscribe' | 'trial';

/** رابط واتساب برسالة جاهزة لطلب الاشتراك أو كود التجربة */
export interface PlanRequestExtra {
  months?: number;
  price?: number;
  monthsLabel?: string;
}

export const planRequestUrl = (
  kind: PlanRequestKind,
  plan: SubscriptionPlan,
  w: WhatsAppWho,
  isArabic: boolean,
  extra: PlanRequestExtra = {}
): string => {
  const p = planInfo(plan);
  const dur = extra.months && extra.price
    ? isArabic
      ? `\nالمدة: ${extra.monthsLabel || `${extra.months} شهر`}\nالسعر: ${extra.price} جنيه`
      : `\nDuration: ${extra.monthsLabel || `${extra.months} month(s)`}\nPrice: ${extra.price} EGP`
    : '';
  const text = isArabic
    ? kind === 'trial'
      ? `مرحباً، عايز كود تجربة مجانية ${TRIAL_DAYS} أيام لباقة ${p.nameAr} (${limitLabel(p.maxSubjects, true) === 'كل المواد' ? 'كل المواد' : `لحد ${p.maxSubjects} مواد`}) في SSP.${dur}${who(w, true)}`
      : `مرحباً، عايز أشترك في باقة ${p.nameAr} (${isUnlimited(p.maxSubjects) ? 'كل المواد' : `لحد ${p.maxSubjects} مواد`}) في SSP.${dur}${who(w, true)}`
    : kind === 'trial'
    ? `Hello, I would like a ${TRIAL_DAYS}-day free trial code for the ${p.nameEn} plan (${isUnlimited(p.maxSubjects) ? 'all subjects' : `up to ${p.maxSubjects} subjects`}) in SSP.${dur}${who(w, false)}`
    : `Hello, I would like to subscribe to the ${p.nameEn} plan (${isUnlimited(p.maxSubjects) ? 'all subjects' : `up to ${p.maxSubjects} subjects`}) in SSP.${dur}${who(w, false)}`;
  // التواصل على الإيميل
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(isArabic ? 'طلب باقة SSP' : 'SSP plan request')}&body=${encodeURIComponent(text)}`;
};
