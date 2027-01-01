/**
 * الباقات + التجربة المجانية — منطق نقي بيتختبر.
 * الاشتراك والتجربة بيتمّوا عن طريق الواتساب (الأدمن يبعت الكود)، والباقة بتتحدد من الكود نفسه.
 */
import type { SubscriptionPlan } from '../types/index.js';

// التجربة المجانية أسبوعين (١٤ يوم). كانت ٣ أيام لحد ٢/١/٢٠٢٧.
// الحسابات القديمة مش بتتأثر: `trialEndsAt` بتحترم تاريخ الانتهاء اللي اتكتب
// للحساب وقت تسجيله، فمفيش حد بياخد تاريخ غير اللي اتقاله وقت ما سجّل.
export const TRIAL_DAYS = 14;
// رقم الدعم اتشال من الكود بطلب من صاحب المشروع (١٦/١٢/٢٠٢٦).
// التواصل بقى على الإيميل ده. لو رجع رقم تاني، يتحط من إعدادات البيئة (VITE_SUPPORT_WHATSAPP) مش في الكود.
export const SUPPORT_WHATSAPP: string = (import.meta as any)?.env?.VITE_SUPPORT_WHATSAPP ?? '';
export const SUPPORT_EMAIL = 'smartstudyplanner641@gmail.com';

/**
 * أرقام المحافظ للتحويل — سطر لكل محفظة بالشكل «الاسم: الرقم»، من البيئة
 * (`VITE_PAYMENT_WALLETS`) مش من الكود (نفس قرار رقم الدعم: الأرقام في البيئة).
 * طالما الفاضي، شاشة «حوّل وارفع الإثبات» مقفولة والطلب بيفضل بالإيميل زي ما هو.
 */
// نفس أسلوب SUPPORT_WHATSAPP: وصول اختياري عشان الاختبارات تشتغل من Node من غير Vite
const rawWallets: string = ((import.meta as any)?.env?.VITE_PAYMENT_WALLETS as string) ?? '';
export const PAYMENT_WALLETS: string[] = rawWallets
  .split('\n')
  .map((line: string) => line.trim())
  .filter(Boolean);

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
 * (كل المواد مقابل ٨) — عشان كده الحد بيتكتب جنب الاسم في كل شاشة.
 */
export const PLAN_DISPLAY: Record<SubscriptionPlan, { ar: string; en: string }> = {
  Free: { ar: 'مجاني', en: 'Free' },
  Basic: { ar: 'شاطر', en: 'Shater' },
  Pro: { ar: 'دحيح', en: 'Daheeh' },
  'Elite VIP': { ar: 'دحيح', en: 'Daheeh' },
  Elite: { ar: 'بطل', en: 'Batal' }
};

/** اسم الباقة المعروض لأي قيمة مخزّنة (وأي قيمة غريبة بترجع زي ما هي) */
export const planDisplayName = (plan: string | undefined, isArabic: boolean): string => {
  const found = plan ? PLAN_DISPLAY[plan as SubscriptionPlan] : undefined;
  if (!found) return plan || (isArabic ? 'مجاني' : 'Free');
  return isArabic ? found.ar : found.en;
};

/**
 * حدود كل باقة — المصدر الوحيد للأرقام دي في المشروع.
 *
 * كل رقم بيتكتب هنا مرة واحدة: حد المواد (اللي `clampSubjects` في معالج الإعداد
 * بيقص عليه)، حد الأسئلة (لِكل درس ولليوم)، وحد الامتحانات (للشهر وللأسبوع).
 * الريأكت والنيكست بيقروا من نفس الملف، فمستحيل يختلفوا على حد.
 *
 * Infinity = من غير حد. الصفر معناها «ممنوع في الباقة دي» مش «من غير حد».
 */
export interface PlanLimits {
  /** أقصى عدد مواد في الخطة؛ Infinity = من غير حد */
  maxSubjects: number;
  /** أقصى عدد أسئلة تتقدّم للطالب من الدرس الواحد؛ Infinity = كل أسئلة الدرس */
  maxQuestionsPerLesson: number;
  /** أقصى عدد أسئلة في اليوم؛ Infinity = من غير حد يومي */
  maxQuestionsPerDay: number;
  /** أقصى عدد امتحانات في الشهر؛ Infinity = من غير حد شهري */
  maxExamsPerMonth: number;
  /** أقصى عدد امتحانات في الأسبوع (الأسبوع يبدأ السبت)؛ Infinity = من غير حد أسبوعي */
  maxExamsPerWeek: number;
  /** حساب ولي الأمر والتقارير */
  parentReports: boolean;
}

export const PLAN_LIMITS: Record<SubscriptionPlan, PlanLimits> = {
  // مجاني: مادتين، أول 10 أسئلة من كل درس، ومن غير امتحانات خالص
  Free: { maxSubjects: 2, maxQuestionsPerLesson: 10, maxQuestionsPerDay: Infinity, maxExamsPerMonth: 0, maxExamsPerWeek: 0, parentReports: false },
  // شاطر: 4 مواد، 60 سؤال في اليوم، امتحانين في الشهر
  Basic: { maxSubjects: 4, maxQuestionsPerLesson: Infinity, maxQuestionsPerDay: 60, maxExamsPerMonth: 2, maxExamsPerWeek: Infinity, parentReports: false },
  // دحيح: من غير حد للمواد ولا للأسئلة، امتحان كل أسبوع
  Pro: { maxSubjects: Infinity, maxQuestionsPerLesson: Infinity, maxQuestionsPerDay: Infinity, maxExamsPerMonth: Infinity, maxExamsPerWeek: 1, parentReports: false },
  // VIP: باقة قديمة اتوقفت عن البيع. حد الـ8 مواد زي ما هو، والباقي زي بطل
  // (أسئلة من غير حد + 3 امتحانات في الأسبوع + حساب ولي الأمر) عشان اللي دفعوا ما يخسروش حاجة.
  'Elite VIP': { maxSubjects: 8, maxQuestionsPerLesson: Infinity, maxQuestionsPerDay: Infinity, maxExamsPerMonth: Infinity, maxExamsPerWeek: 3, parentReports: true },
  // بطل: من غير أي حد، 3 امتحانات في الأسبوع، ومعاها حساب ولي الأمر والتقارير
  Elite: { maxSubjects: Infinity, maxQuestionsPerLesson: Infinity, maxQuestionsPerDay: Infinity, maxExamsPerMonth: Infinity, maxExamsPerWeek: 3, parentReports: true }
};

/**
 * الوصف القصير لكل باقة. **مش** مصدر الاسم: الاسم من `PLAN_DISPLAY` فوق،
 * والأرقام من `PLAN_LIMITS` — كل حاجة ليها مصدر واحد.
 */
const PLAN_META: { id: SubscriptionPlan; taglineAr: string; taglineEn: string }[] = [
  { id: 'Free', taglineAr: 'مادتين وأول 10 أسئلة من كل درس، ومن غير امتحانات', taglineEn: 'Two subjects, the first 10 questions of each lesson, no exams' },
  { id: 'Basic', taglineAr: '4 مواد، 60 سؤال في اليوم، وامتحانين في الشهر', taglineEn: '4 subjects, 60 questions a day, 2 exams a month' },
  { id: 'Pro', taglineAr: 'كل المواد وكل الأسئلة، وامتحان كل أسبوع', taglineEn: 'Every subject, every question, an exam a week' },
  { id: 'Elite VIP', taglineAr: '8 مواد وكل الأسئلة، و3 امتحانات في الأسبوع', taglineEn: '8 subjects, every question, 3 exams a week' },
  { id: 'Elite', taglineAr: 'كل المواد من غير حد، 3 امتحانات في الأسبوع، وحساب ولي الأمر', taglineEn: 'Every subject, no limit, 3 exams a week, plus the parent account' }
];

/** الكتالوج: الاسم من PLAN_DISPLAY، والحد من PLAN_LIMITS، والوصف من PLAN_META */
export const PLAN_CATALOG: PlanInfo[] = PLAN_META.map(meta => ({
  ...meta,
  nameAr: PLAN_DISPLAY[meta.id].ar,
  nameEn: PLAN_DISPLAY[meta.id].en,
  maxSubjects: PLAN_LIMITS[meta.id].maxSubjects
}));

/* ------------------------------------------------------------------ */
/*  سطور الباقة اللي بتتعرض على الكارت                                 */
/* ------------------------------------------------------------------ */

export type PlanFeatureKey = 'subjects' | 'questions' | 'exams' | 'parent';

export interface PlanFeatureLine {
  key: PlanFeatureKey;
  labelAr: string;
  labelEn: string;
  valueAr: string;
  valueEn: string;
  /** الباقة فيها الحاجة دي فعلًا (مش نص تسويقي) */
  included: boolean;
  /** زيادة عن الباقة اللي قبلها في السلّم */
  highlighted: boolean;
}

/** السلّم اللي الطالب بيترقّى فيه — الترتيب هو اللي بيحدد «الزيادة» */
export const PLAN_LADDER: SubscriptionPlan[] = ['Free', 'Basic', 'Pro', 'Elite'];

const subjectsText = (n: number, isArabic: boolean): string => {
  if (!Number.isFinite(n)) return isArabic ? 'كل موادك' : 'every subject';
  return isArabic ? (n === 2 ? 'مادتين' : `${n} مواد`) : `${n} subjects`;
};

const questionsText = (l: PlanLimits, isArabic: boolean): string => {
  if (Number.isFinite(l.maxQuestionsPerLesson)) {
    return isArabic
      ? `أول ${l.maxQuestionsPerLesson} أسئلة في كل درس`
      : `the first ${l.maxQuestionsPerLesson} questions of each lesson`;
  }
  if (Number.isFinite(l.maxQuestionsPerDay)) {
    return isArabic ? `${l.maxQuestionsPerDay} سؤال في اليوم` : `${l.maxQuestionsPerDay} questions a day`;
  }
  return isArabic ? 'كل أسئلة الدرس' : 'every question in the lesson';
};

const examsText = (l: PlanLimits, isArabic: boolean): string => {
  const week = l.maxExamsPerWeek;
  const month = l.maxExamsPerMonth;
  const unit = (n: number, per: 'month' | 'week'): string => {
    if (isArabic) {
      const u = per === 'month' ? 'الشهر' : 'الأسبوع';
      if (n === 1) return `امتحان كل ${u === 'الشهر' ? 'شهر' : 'أسبوع'}`;
      if (n === 2) return `امتحانان في ${u}`;
      return `${n} امتحانات في ${u}`;
    }
    return `${n} exam${n === 1 ? '' : 's'} a ${per}`;
  };
  // صفر في الاتنين = الباقة مفيهاش امتحانات، مش «باقي صفر»
  if (month === 0 && week === 0) return isArabic ? 'بدون امتحانات' : 'no exams';
  if (!Number.isFinite(week) && !Number.isFinite(month)) return isArabic ? 'بدون حد' : 'no limit';
  if (Number.isFinite(week)) return unit(week, 'week');
  return unit(month, 'month');
};

/** رقم بيقارن بيه السطر بين باقة واللي قبلها (الأكبر أحسن) */
const featureScore = (key: PlanFeatureKey, l: PlanLimits): number => {
  switch (key) {
    case 'subjects':
      return l.maxSubjects;
    case 'questions':
      return Number.isFinite(l.maxQuestionsPerLesson)
        ? l.maxQuestionsPerLesson
        : Number.isFinite(l.maxQuestionsPerDay)
        ? l.maxQuestionsPerDay
        : Infinity;
    case 'exams': {
      // الحد الفعلي = الأقل بين الشهري والأسبوعي (الأسبوع × 4 تقريب لعدد الشهور)
      const perMonth = Number.isFinite(l.maxExamsPerMonth) ? l.maxExamsPerMonth : Infinity;
      const perWeek = Number.isFinite(l.maxExamsPerWeek) ? l.maxExamsPerWeek * 4 : Infinity;
      return Math.min(perMonth, perWeek);
    }
    case 'parent':
      return l.parentReports ? 1 : 0;
  }
};

/**
 * أربع سطور بنفس الترتيب على كل كارت، وأرقامها من `PLAN_LIMITS` نفسها اللي
 * البوابات بتقصّ بيها. السطر اللي بيزيد عن الباقة اللي قبله بيتعلّم `highlighted`
 * عشان الطالب يشوف فلوسه راحت فين.
 */
export const planFeatures = (plan: SubscriptionPlan): PlanFeatureLine[] => {
  const limits = PLAN_LIMITS[plan];
  const prevIndex = PLAN_LADDER.indexOf(plan) - 1;
  const prev = prevIndex >= 0 ? PLAN_LIMITS[PLAN_LADDER[prevIndex]] : null;
  const line = (
    key: PlanFeatureKey,
    labelAr: string,
    labelEn: string,
    valueAr: string,
    valueEn: string,
    included: boolean
  ): PlanFeatureLine => ({
    key,
    labelAr,
    labelEn,
    valueAr,
    valueEn,
    included,
    highlighted: prev ? featureScore(key, limits) > featureScore(key, prev) : false
  });

  const noExams = limits.maxExamsPerMonth === 0 && limits.maxExamsPerWeek === 0;
  return [
    line('subjects', 'المواد', 'Subjects', subjectsText(limits.maxSubjects, true), subjectsText(limits.maxSubjects, false), true),
    line('questions', 'الأسئلة', 'Questions', questionsText(limits, true), questionsText(limits, false), true),
    line('exams', 'الامتحانات', 'Exams', examsText(limits, true), examsText(limits, false), !noExams),
    line(
      'parent',
      'ولي الأمر',
      'Parent account',
      limits.parentReports ? 'حساب ولي الأمر والتقارير' : 'غير مشمولة',
      limits.parentReports ? 'Parent account and reports' : 'not included',
      limits.parentReports
    )
  ];
};

/** الباقة اللي بعدها في السلّم (VIP قديمة فبتودّي على بطل) */
export const NEXT_PLAN: Record<SubscriptionPlan, SubscriptionPlan | null> = {
  Free: 'Basic',
  Basic: 'Pro',
  Pro: 'Elite',
  'Elite VIP': 'Elite',
  Elite: null
};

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
  activationHistory?: { isTrial?: boolean; code?: string }[];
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

/**
 * نهاية التجربة = بدايتها + مدّة التجربة، والبداية من السيرفر مش من العميل.
 *
 * بناخد الأقرب من تاريخ الانتهاء المكتوب على الحساب ومن «البداية + TRIAL_DAYS»:
 * الحسابات اللي اتسجلت وقت ما التجربة كانت ٣ أيام كتبت لنفسها تاريخ انتهاء
 * (بدايتها + ٣ أيام) ساعة التسجيل، ولازم تفضل على نفس التاريخ ده بالظبط —
 * مينفعش طالب ف وسط تجربة يصحى يلاقي تاريخه اتغيّر. والحد الأعلى
 * (البداية + TRIAL_DAYS) هو اللي بيمنع أي حساب يمدد نفسه فوق مدّة التجربة
 * الحالية، حتى لو العميل كتب تاريخ بعيد (وقواعد Firestore بتقيّد التاريخ ده أصلًا).
 */
export const trialEndsAt = (s: PlanHolder): number => {
  const start = toMs(s.trialStartedAt);
  if (!Number.isFinite(start)) return NaN;
  const longest = start + TRIAL_DAYS * DAY_MS;
  const written = s.subscriptionExpiryDate ? new Date(s.subscriptionExpiryDate).getTime() : NaN;
  return Number.isFinite(written) ? Math.min(written, longest) : longest;
};

/**
 * نهاية «تجربة التسجيل» اللي بيحكمها `trialStartedAt` بتاع السيرفر.
 * دي التجربة اللي من غير كود بس (سجلها `code: 'TRIAL'`، أو سجل قديم
 * من غير كود). كود تجربة حقيقي اتفعّل بعدها (تجديد) مدته محكومة
 * بقواعد Firestore على تاريخ الانتهاء نفسه، فلو حكمناه ببداية
 * التجربة الأصلية هيبقى منتهي فورًا والكود يضيع على الطالب.
 */
const signupTrialEndsAt = (s: PlanHolder): number => {
  const latest = s.activationHistory?.[0];
  if (!latest?.isTrial) return NaN;
  if (latest.code && latest.code !== 'TRIAL') return NaN;
  return trialEndsAt(s);
};

/** الاشتراك انتهى؟ (الباقة المجانية مبتنتهيش) */
export const isExpired = (s: PlanHolder, now = Date.now()): boolean => {
  if (!s.subscriptionPlan || s.subscriptionPlan === 'Free') return false;
  // التجربة بتخلص من وقت بدايتها المحفوظ على السيرفر، مش من تاريخ بيكتبه العميل
  if (isTrial(s)) {
    const trialEnd = signupTrialEndsAt(s);
    if (Number.isFinite(trialEnd)) return trialEnd <= now;
  }
  const t = s.subscriptionExpiryDate ? new Date(s.subscriptionExpiryDate).getTime() : NaN;
  // مستند مدفوع من غير تاريخ انتهاء = منتهي، مش مدى الحياة.
  // (كان `&&` فالحقل الناقص كان معناه اشتراك مفتوح، وده كان بيدي وصول دائم
  // لأي مستند قديم أو أي مستند اتكتب من غير الحقل.)
  return !Number.isFinite(t) || t <= now;
};

/** الباقة اللي بتتطبّق فعلاً دلوقتي: لو الاشتراك/التجربة خلصت بيرجع للمجانية */
export const effectivePlan = (s: PlanHolder, now = Date.now()): SubscriptionPlan =>
  isExpired(s, now) ? 'Free' : planInfo(s.subscriptionPlan).id;

export const subjectLimit = (s: PlanHolder, now = Date.now()): number => planInfo(effectivePlan(s, now)).maxSubjects;

/** كل حدود الباقة الفعلية (المنتهية بترجع لمجاني زي subjectLimit بالظبط) */
export const planLimits = (s: PlanHolder, now = Date.now()): PlanLimits =>
  PLAN_LIMITS[effectivePlan(s, now)];

/** آخر تفعيل كان كود تجربة؟ */
export const isTrial = (s: PlanHolder): boolean => !!s.activationHistory?.[0]?.isTrial;

/** الأيام الباقية (تقريب لفوق). null لو الباقة مجانية أو مفيش تاريخ */
export const daysLeft = (s: PlanHolder, now = Date.now()): number | null => {
  if (!s.subscriptionPlan || s.subscriptionPlan === 'Free') return null;
  const trialEnd = isTrial(s) ? signupTrialEndsAt(s) : NaN;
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
  const days = Math.floor(Number(durationDays) || 0);
  if (days > 0) {
    out.setTime(out.getTime() + days * DAY_MS);
    return out;
  }
  // شهور كاملة ومش سالبة، وآخر الشهر بيتلزق في آخر الشهر اللي بعده:
  // كود شهر من ٣١ يناير بينتهي ٢٨ فبراير، مش ٣ مارس.
  const months = Math.max(0, Math.floor(Number(durationMonths) || 0));
  const day = out.getDate();
  out.setDate(1);
  out.setMonth(out.getMonth() + months);
  const lastDay = new Date(out.getFullYear(), out.getMonth() + 1, 0).getDate();
  out.setDate(Math.min(day, lastDay));
  return out;
};

/**
 * حالة كود التفعيل تسمح بالاستهلاك؟ قاعدة واحدة لكل المسارات
 * (تسجيل جديد وتجديد): Active بس. المنتهي والمجهول مرفوضين زي الملغي.
 */
export const codeStatusIssue = (
  status: string | undefined
): 'code-redeemed' | 'code-revoked' | 'code-expired' | null => {
  if (status === 'Active') return null;
  if (status === 'Redeemed') return 'code-redeemed';
  if (status === 'Revoked') return 'code-revoked';
  return 'code-expired';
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
      ? `مرحباً، عايز كود تجربة مجانية ${TRIAL_DAYS} يوم لباقة ${p.nameAr} (${limitLabel(p.maxSubjects, true) === 'كل المواد' ? 'كل المواد' : `لحد ${p.maxSubjects} مواد`}) في SSP.${dur}${who(w, true)}`
      : `مرحباً، عايز أشترك في باقة ${p.nameAr} (${isUnlimited(p.maxSubjects) ? 'كل المواد' : `لحد ${p.maxSubjects} مواد`}) في SSP.${dur}${who(w, true)}`
    : kind === 'trial'
    ? `Hello, I would like a ${TRIAL_DAYS}-day free trial code for the ${p.nameEn} plan (${isUnlimited(p.maxSubjects) ? 'all subjects' : `up to ${p.maxSubjects} subjects`}) in SSP.${dur}${who(w, false)}`
    : `Hello, I would like to subscribe to the ${p.nameEn} plan (${isUnlimited(p.maxSubjects) ? 'all subjects' : `up to ${p.maxSubjects} subjects`}) in SSP.${dur}${who(w, false)}`;
  // التواصل على الإيميل: العنوان فيه اسم الباقة، والنص بيطلب بيانات
  // المتابعة الأساسية عشان الرد يبقى سريع من غير رايح جاي.
  const fields = isArabic
    ? '\n\nالاسم:\nالصف:\nالنظام (عام/أزهري/بكالوريا):\nرقم الموبايل:'
    : '\n\nName:\nGrade:\nSystem (General/Azhar/Baccalaureate):\nMobile:';
  const subject = isArabic
    ? kind === 'trial'
      ? `عايز أجرّب باقة ${p.nameAr} مجاناً - SSP`
      : `عايز أشترك في باقة ${p.nameAr} - SSP`
    : kind === 'trial'
    ? `Free trial request: ${p.nameEn} plan - SSP`
    : `Subscription request: ${p.nameEn} plan - SSP`;
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text + fields)}`;
};

/** رابط دعم بالإيميل بعنوان ونص جاهزين */
export const supportMailtoUrl = (isArabic: boolean): string => {
  const subject = isArabic ? 'طلب مساعدة - SSP' : 'Support request - SSP';
  const body = isArabic
    ? 'مرحباً تيم دعم SSP،\n\nالاسم:\nالصف:\nالمشكلة:\n'
    : 'Hello SSP support team,\n\nName:\nGrade:\nIssue:\n';
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
};
