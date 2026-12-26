/**
 * بوابات الباقات: الأسئلة والامتحانات.
 * =====================================
 * الملف ده منطق نقي بس (مفيش Firebase ولا DOM) عشان يتختبر لوحده، وكل الأرقام
 * جاية من `PLAN_LIMITS` في `plans.ts` — مفيش رقم مكتوب هنا.
 *
 * قاعدتين بيحكمهما الملف:
 * 1. **الأسئلة**: الأسئلة بتتحسب وقت ما **تتقدّم للطالب** (تترسم على الشاشة)،
 *    مش وقت ما يحلها. فالبوابة بتقول «هينفع أقدّم كام سؤال في المحاولة دي».
 * 2. **الامتحانات**: البوابة بتتفتح مرة واحدة عند **بداية** المحاولة. محاولة
 *    بدأت في حدود الباقة بتخلص مهما حصل، ومفيش أي فحص في النص.
 *
 * الفترات: اليوم والشهر بتقويم الجهاز المحلي، والأسبوع بيبدأ السبت (أسبوع
 * المدرسة في مصر). الفترة بتتعرّف بمفتاح مخزّن مع العدّاد، فلما المفتاح يتغيّر
 * العدّاد بيرجع صفر لوحده.
 */
import type { PlanUsage, SubscriptionPlan } from '../types';
import { NEXT_PLAN, PLAN_LIMITS, isUnlimited, planInfo, type PlanLimits } from './plans';

/* ------------------------------------------------------------------ */
/*  مفاتيح الفترات                                                     */
/* ------------------------------------------------------------------ */

const pad = (n: number): string => String(n).padStart(2, '0');

/** تاريخ محلي YYYY-MM-DD (نفس شكل toLocalIsoDate في studentStats) */
export const dayKey = (now: Date): string =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

/** شهر محلي YYYY-MM */
export const monthKey = (now: Date): string => `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;

/**
 * مفتاح الأسبوع = تاريخ السبت اللي بدأ منه الأسبوع.
 * السبت في JS رقمه 6، فالإزاحة ليه 0 والأحد 1 ... والجمعة 6.
 */
export const weekKey = (now: Date): string => {
  const offset = (now.getDay() + 1) % 7;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
  return dayKey(start);
};

/* ------------------------------------------------------------------ */
/*  العدّادات                                                          */
/* ------------------------------------------------------------------ */

/** العدّادات بعد التطبيع: كل مفتاح معاه عدّاده، مفيش حقل ناقص */
export interface UsageCounters {
  qDay: string;
  qCount: number;
  examMonth: string;
  examMonthCount: number;
  examWeek: string;
  examWeekCount: number;
}

/** عدّاد مصفّر للفترة الحالية */
export const emptyUsage = (now: Date): UsageCounters => ({
  qDay: dayKey(now),
  qCount: 0,
  examMonth: monthKey(now),
  examMonthCount: 0,
  examWeek: weekKey(now),
  examWeekCount: 0
});

const safeCount = (value: unknown): number => {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/**
 * بيقرا العدّادات المخزّنة ويرجّعها للفترة الحالية: عدّاد فاتح فترته بيرجع صفر،
 * والقيم الغلط (سالب، نص، NaN) بتبقى صفر. مستند قديم من غير `usage` خالص =
 * عدّادات مصفّرة، مش خطأ.
 */
export const normalizeUsage = (raw: PlanUsage | null | undefined, now: Date): UsageCounters => {
  const base = emptyUsage(now);
  if (!raw) return base;
  return {
    qDay: base.qDay,
    qCount: raw.qDay === base.qDay ? safeCount(raw.qCount) : 0,
    examMonth: base.examMonth,
    examMonthCount: raw.examMonth === base.examMonth ? safeCount(raw.examMonthCount) : 0,
    examWeek: base.examWeek,
    examWeekCount: raw.examWeek === base.examWeek ? safeCount(raw.examWeekCount) : 0
  };
};

/** تسجيل أسئلة اتقدّمت في الفترة الحالية */
export const withQuestions = (usage: PlanUsage | null | undefined, served: number, now: Date): UsageCounters => {
  const base = normalizeUsage(usage, now);
  return { ...base, qCount: base.qCount + safeCount(served) };
};

/** تسجيل امتحان بدأ في الفترة الحالية (بيزيد عدّاد الشهر والأسبوع مع بعض) */
export const withExam = (usage: PlanUsage | null | undefined, now: Date): UsageCounters => {
  const base = normalizeUsage(usage, now);
  return { ...base, examMonthCount: base.examMonthCount + 1, examWeekCount: base.examWeekCount + 1 };
};

/**
 * عدّادات محاولة درس واحدة: الأسئلة بتتحسب في كل الأوضاع، والامتحان بيتحسب
 * في وضع الامتحان بس. التدريب المصحّح (الباقة اللي مفيهاش امتحانات) والمراجعة
 * مش امتحانات، فمش بياخدوا من حد الشهر ولا الأسبوع.
 */
export const withQuizAttempt = (
  usage: PlanUsage | null | undefined,
  served: number,
  mode: 'exam' | 'practice' | 'review',
  now: Date
): UsageCounters =>
  mode === 'exam' ? withExam(withQuestions(usage, served, now), now) : withQuestions(usage, served, now);

/**
 * دمج نسختين من العدّادات (اللي على السيرفر واللي على الجهاز).
 * بناخد **الأكبر** لكل عدّاد في نفس الفترة: لو الكتابة على السيرفر فشلت،
 * العدّاد المحلي بيحمي الطالب من إنه يبدأ من صفر بعد refresh، وإحنا في كل
 * الأحوال بنفضّل نعدّ عليه أكتر ما نعدّ له أقل.
 */
export const mergeUsage = (a: PlanUsage | null | undefined, b: PlanUsage | null | undefined, now: Date): UsageCounters => {
  const left = normalizeUsage(a, now);
  const right = normalizeUsage(b, now);
  return {
    ...left,
    qCount: Math.max(left.qCount, right.qCount),
    examMonthCount: Math.max(left.examMonthCount, right.examMonthCount),
    examWeekCount: Math.max(left.examWeekCount, right.examWeekCount)
  };
};

/* ------------------------------------------------------------------ */
/*  البوابات                                                           */
/* ------------------------------------------------------------------ */

export type LimitReason = 'ok' | 'lesson-cap' | 'daily-cap' | 'none-in-plan' | 'monthly' | 'weekly';

export interface QuestionAllowance {
  /** عدد الأسئلة اللي ينفع تتقدّم في المحاولة دي */
  allowed: number;
  /** ليه وقفنا عند الرقم ده */
  reason: LimitReason;
  /** الباقي النهاردة (Infinity = من غير حد) */
  dailyLeft: number;
  /** حد الدرس الواحد (Infinity = كل الدرس) */
  perLesson: number;
}

/**
 * كام سؤال ينفع يتقدّم للطالب في المحاولة دي؟
 * السقف = أقل حاجة بين: أسئلة الدرس نفسه، حد الدرس، والباقي من حد اليوم.
 */
export const questionAllowance = (
  limits: PlanLimits,
  usage: PlanUsage | null | undefined,
  lessonTotal: number,
  now: Date
): QuestionAllowance => {
  const fresh = normalizeUsage(usage, now);
  const dailyLeft = isUnlimited(limits.maxQuestionsPerDay)
    ? Infinity
    : Math.max(0, limits.maxQuestionsPerDay - fresh.qCount);
  const perLesson = isUnlimited(limits.maxQuestionsPerLesson) ? Infinity : Math.max(0, limits.maxQuestionsPerLesson);
  const total = Number.isFinite(lessonTotal) ? Math.max(0, Math.floor(lessonTotal)) : 0;
  const allowed = Math.max(0, Math.min(total, perLesson, dailyLeft));
  const reason: LimitReason = allowed > 0 ? 'ok' : dailyLeft <= 0 ? 'daily-cap' : 'lesson-cap';
  return { allowed, reason, dailyLeft, perLesson };
};

export interface ExamAllowance {
  allowed: boolean;
  reason: LimitReason;
  /** الباقي في الشهر (Infinity = من غير حد) */
  monthLeft: number;
  /** الباقي في الأسبوع (Infinity = من غير حد) */
  weekLeft: number;
}

/**
 * وضع محاولة الدرس. `exam` لما الباقة فيها امتحان متاح، و`practice` لما الباقة
 * مفيهاش امتحانات أصلاً: التصحيح شغال ودفتر الأخطاء بيستقبل الغلط، بس المحاولة
 * مش بتتحسب امتحان. و`review` لما الباقة فيها امتحانات والحد خلص، وده سلوك
 * الباقات المدفوعة زي ما هو.
 */
export type LessonAttemptMode = 'exam' | 'practice' | 'review';

export const lessonAttemptMode = (exams: ExamAllowance): LessonAttemptMode =>
  exams.allowed ? 'exam' : exams.reason === 'none-in-plan' ? 'practice' : 'review';

/**
 * ينفع الطالب يبدأ امتحان دلوقتي؟
 *
 * السقف = أقل حاجة بين الباقي في الشهر والباقي في الأسبوع. صفر امتحانات في
 * الباقة (`maxExamsPerMonth: 0`) مش «باقي صفر» بل «الباقة مفيهاش امتحانات»،
 * والرسالة اللي بتطلع للطالب بتختلف.
 */
export const examAllowance = (
  limits: PlanLimits,
  usage: PlanUsage | null | undefined,
  now: Date
): ExamAllowance => {
  const fresh = normalizeUsage(usage, now);
  const monthLeft = isUnlimited(limits.maxExamsPerMonth)
    ? Infinity
    : Math.max(0, limits.maxExamsPerMonth - fresh.examMonthCount);
  const weekLeft = isUnlimited(limits.maxExamsPerWeek)
    ? Infinity
    : Math.max(0, limits.maxExamsPerWeek - fresh.examWeekCount);
  const left = Math.min(monthLeft, weekLeft);
  if (left > 0) return { allowed: true, reason: 'ok', monthLeft, weekLeft };
  const noExamsInPlan = limits.maxExamsPerMonth === 0 && limits.maxExamsPerWeek === 0;
  const reason: LimitReason = noExamsInPlan ? 'none-in-plan' : weekLeft <= 0 ? 'weekly' : 'monthly';
  return { allowed: false, reason, monthLeft, weekLeft };
};

/* ------------------------------------------------------------------ */
/*  النصوص                                                             */
/* ------------------------------------------------------------------ */

/** «امتحان في الأسبوع» / «امتحانين في الأسبوع» / «3 امتحانات في الأسبوع» */
const examsAr = (n: number, per: 'month' | 'week'): string => {
  const unit = per === 'month' ? 'الشهر' : 'الأسبوع';
  if (n === 1) return `امتحان في ${unit}`;
  if (n === 2) return `امتحانين في ${unit}`;
  return `${n} امتحانات في ${unit}`;
};

const examsEn = (n: number, per: 'month' | 'week'): string =>
  `${n} exam${n === 1 ? '' : 's'} a ${per}`;

/** «سؤال واحد» / «سؤالين» / «5 أسئلة» */
export const questionsAr = (n: number): string => (n === 1 ? 'سؤال واحد' : n === 2 ? 'سؤالين' : `${n} أسئلة`);

/**
 * سطر واحد بيوصف اللي باقة بتديه، مبني من أرقام `PLAN_LIMITS` نفسها.
 * مستخدم في رسالة الحدود عشان الطالب يعرف الباقة اللي بعدها بتفتح إيه.
 */
export const tierSummary = (plan: SubscriptionPlan, isArabic: boolean): string => {
  const limits = PLAN_LIMITS[plan];
  const parts: string[] = [];
  if (isArabic) {
    parts.push(isUnlimited(limits.maxSubjects) ? 'كل المواد' : `لحد ${limits.maxSubjects} مواد`);
    if (!isUnlimited(limits.maxQuestionsPerLesson)) {
      parts.push(`أول ${limits.maxQuestionsPerLesson} أسئلة من كل درس`);
    } else if (!isUnlimited(limits.maxQuestionsPerDay)) {
      parts.push(`${limits.maxQuestionsPerDay} سؤال في اليوم`);
    } else {
      parts.push('أسئلة من غير حد');
    }
    if (limits.maxExamsPerMonth === 0 && limits.maxExamsPerWeek === 0) {
      parts.push('من غير امتحانات');
    } else if (!isUnlimited(limits.maxExamsPerWeek)) {
      parts.push(examsAr(limits.maxExamsPerWeek, 'week'));
    } else if (!isUnlimited(limits.maxExamsPerMonth)) {
      parts.push(examsAr(limits.maxExamsPerMonth, 'month'));
    }
    if (limits.parentReports) parts.push('وحساب ولي الأمر والتقارير');
  } else {
    parts.push(isUnlimited(limits.maxSubjects) ? 'every subject' : `up to ${limits.maxSubjects} subjects`);
    if (!isUnlimited(limits.maxQuestionsPerLesson)) {
      parts.push(`the first ${limits.maxQuestionsPerLesson} questions of each lesson`);
    } else if (!isUnlimited(limits.maxQuestionsPerDay)) {
      parts.push(`${limits.maxQuestionsPerDay} questions a day`);
    } else {
      parts.push('unlimited questions');
    }
    if (limits.maxExamsPerMonth === 0 && limits.maxExamsPerWeek === 0) {
      parts.push('no exams');
    } else if (!isUnlimited(limits.maxExamsPerWeek)) {
      parts.push(examsEn(limits.maxExamsPerWeek, 'week'));
    } else if (!isUnlimited(limits.maxExamsPerMonth)) {
      parts.push(examsEn(limits.maxExamsPerMonth, 'month'));
    }
    if (limits.parentReports) parts.push('plus the parent account and reports');
  }
  return parts.join(isArabic ? '، و' : ', ');
};

/** اسم الباقة اللي بعدها، أو null لو إحنا في آخر السلّم */
export const nextPlanOf = (plan: SubscriptionPlan): SubscriptionPlan | null => NEXT_PLAN[plan];

/** اسم الباقة في جملة: «الباقة المجانية» بس، و«باقة Basic» للباقي */
export const planPhrase = (plan: SubscriptionPlan, isArabic: boolean): string => {
  const info = planInfo(plan);
  if (plan === 'Free') return isArabic ? 'الباقة المجانية' : 'the Free plan';
  return isArabic ? `باقة ${info.nameAr}` : `the ${info.nameEn} plan`;
};

/**
 * نص الرسالة اللي بتتقال للطالب لما يخبط في حد: إيه اللي وقف، وإنهي باقة
 * بتفتحه. سطرين على الأكثر، من غير تحذير ولا لوم، ومن غير أي شرطة طويلة.
 */
export const limitNotice = (
  plan: SubscriptionPlan,
  reason: LimitReason,
  isArabic: boolean,
  now: Date = new Date()
): string => {
  const limits = PLAN_LIMITS[plan];
  const next = NEXT_PLAN[plan];
  const nextPhrase = next ? planPhrase(next, isArabic) : '';
  const nextGives = next ? tierSummary(next, isArabic) : '';
  const current = planPhrase(plan, isArabic);
  // آخر باقة في السلّم مفيش بعدها: الرسالة بتقف عند الحقيقة من غير جملة فاضية
  const upsell = next
    ? isArabic
      ? ` ${nextPhrase} بتديك ${nextGives}.`
      : ` ${nextPhrase.charAt(0).toUpperCase()}${nextPhrase.slice(1)} gives you ${nextGives}.`
    : '';

  switch (reason) {
    case 'daily-cap':
      return isArabic
        ? `خلصت ${limits.maxQuestionsPerDay} سؤال النهاردة.${next ? ` ${nextPhrase} بتشيل الحد اليومي: ${nextGives}.` : ''}`
        : `You have used today's ${limits.maxQuestionsPerDay} questions.${next ? ` ${nextPhrase.charAt(0).toUpperCase()}${nextPhrase.slice(1)} removes the daily cap: ${nextGives}.` : ''}`;
    case 'lesson-cap':
      return isArabic
        ? `${current} بتديك أول ${limits.maxQuestionsPerLesson} أسئلة من كل درس.${upsell}`
        : `${current} gives you the first ${limits.maxQuestionsPerLesson} questions of each lesson.${upsell}`;
    case 'none-in-plan':
      return isArabic
        ? `${current} من غير امتحانات، وفيها أول ${limits.maxQuestionsPerLesson} أسئلة من كل درس للمراجعة.${upsell}`
        : `${current} has no exams. It gives you the first ${limits.maxQuestionsPerLesson} questions of each lesson to review.${upsell}`;
    case 'monthly': {
      // الحد بيتكتب بين قوسين لو له رقم فعلاً؛ باقة من غير حد شهري مش بتطلع رقم وهمي
      const cap = Number.isFinite(limits.maxExamsPerMonth)
        ? (isArabic ? ` (${examsAr(limits.maxExamsPerMonth, 'month')})` : ` (${examsEn(limits.maxExamsPerMonth, 'month')})`)
        : '';
      return isArabic
        ? `امتحانات الشهر ده خلصت${cap}. لسه تقدر تراجع أسئلة الدروس.${upsell}`
        : `You have used this month's exams${cap}. You can still review the lesson questions.${upsell}`;
    }
    case 'weekly': {
      const cap = Number.isFinite(limits.maxExamsPerWeek)
        ? (isArabic ? ` (${examsAr(limits.maxExamsPerWeek, 'week')})` : ` (${examsEn(limits.maxExamsPerWeek, 'week')})`)
        : '';
      return isArabic
        ? `امتحانات الأسبوع ده خلصت${cap}. لسه تقدر تراجع أسئلة الدروس.${upsell}`
        : `You have used this week's exams${cap}. You can still review the lesson questions.${upsell}`;
    }
    default:
      return '';
  }
};

/**
 * نص جوه الكويز نفسه لما الأسئلة تتقصّ بسبب **حد اليوم** (شاطر مثلاً): بيقول
 * ليه ناقصة من غير ما يزعّج. القصّ بسبب حد الدرس (مجاني) سايبه لرسالة الباقة
 * نفسها، عشان ما نقولش نفس الكلام مرتين في نفس السطر.
 */
export const cappedNotice = (
  plan: SubscriptionPlan,
  served: number,
  total: number,
  isArabic: boolean
): string => {
  if (served >= total) return '';
  const limits = PLAN_LIMITS[plan];
  if (limits.maxQuestionsPerDay === Infinity) return '';
  return isArabic
    ? `بتشوف ${questionsAr(served)} من ${total} في الدرس ده، عشان حد اليوم (${limits.maxQuestionsPerDay} سؤال).`
    : `${served} of ${total} questions here, because of the daily limit (${limits.maxQuestionsPerDay} questions).`;
};

