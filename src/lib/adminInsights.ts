/**
 * رؤى الأدمن: فين الطالب بيوقف، وتحويل الباقات، والتفعيل.
 * ==========================================================
 * تجميع نقي من بيانات موجودة أصلًا بس: مستندات الطلاب اللي لوحة الأدمن
 * بتقراها، ومانيفست بنك الأسئلة، وصفوف مراجعات المدرسين. مفيش تتبع جديد
 * ومفيش حقل جديد بيتكتب، ومفيش اسم ولا إيميل ولا تليفون بيطلع من هنا:
 * أعداد ونسب مجمعة بس.
 *
 * الصدق في الأرقام:
 * - كل خطوة في الفانل محسوبة تراكميًا (اللي وصلها ووصل اللي قبلها كلها)،
 *   فالأعداد ما بتزيدش وانت نازل.
 * - اللي حقلهم ناقص أو بايظ بيتحسبوا في عمود «بيانات ناقصة» لوحده،
 *   ومش بيتحسبوا واصلين ولا واقفين. النسبة مقامها اللي وصلوا الخطوة
 *   اللي قبلها، وده مكتوب في الواجهة.
 * - «أول جلسة» معناها أول جلسة اتعلّمت «خلصت» لأن مفيش حقل لبداية جلسة
 *   في مستند الطالب. و«نشط» معناها فتح التطبيق (`lastActivity`)، مش مذاكرة.
 */
import { daysLeft, effectivePlan, isTrial } from './plans.ts';
import type { Manifest } from './questionIndex.ts';
import { buildReviewProgress, type ReviewProgress } from './reviewProgress.ts';
import { subjectOfBook } from './subjects.ts';
import type { SubscriptionPlan } from '../types/index.ts';

const DAY_MS = 24 * 3600 * 1000;

/** الشكل الأدنى اللي التجميع بيقراه من مستند الطالب، وكل حقل ممكن يبقى ناقص أو بايظ */
export interface InsightStudent {
  registrationDate?: unknown;
  generatedPlan?: { sessions?: unknown } | null;
  quizResults?: unknown;
  lastActivity?: unknown;
  subscriptionPlan?: unknown;
  subscriptionExpiryDate?: unknown;
  activationHistory?: unknown;
  trialStartedAt?: unknown;
}

/** وقت من أي شكل محفوظ: ISO أو رقم أو Timestamp بتاع Firestore. NaN لو مش وقت */
export const insightTimeMs = (value: unknown): number => {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : NaN;
  if (typeof value === 'string') {
    const t = new Date(value).getTime();
    return Number.isFinite(t) ? t : NaN;
  }
  if (value && typeof value === 'object') {
    const maybe = value as { toDate?: unknown; seconds?: unknown };
    if (typeof maybe.toDate === 'function') {
      try {
        const t = (maybe.toDate as () => Date)().getTime();
        return Number.isFinite(t) ? t : NaN;
      } catch {
        return NaN;
      }
    }
    if (typeof maybe.seconds === 'number' && Number.isFinite(maybe.seconds)) return maybe.seconds * 1000;
  }
  return NaN;
};

const asArray = (value: unknown): unknown[] | null => (Array.isArray(value) ? value : null);

const percentOf = (part: number, whole: number): number | null =>
  whole > 0 ? Math.round((part / whole) * 1000) / 10 : null;

/* ------------------------------------------------------------------ */
/* الفانل: تسجيل ← خطة ← أول جلسة خلصت ← أول اختبار ← نشط آخر ٧ أيام */
/* ------------------------------------------------------------------ */

export type InsightFunnelStep = 'signed_up' | 'plan_built' | 'first_session_done' | 'first_quiz' | 'active_7d';

export interface InsightFunnelRow {
  step: InsightFunnelStep;
  /** اللي وصلوا الخطوة دي واللي قبلها كلها */
  reached: number;
  /** نسبة من اللي وصلوا الخطوة اللي قبلها. null لو المقام صفر */
  fromPreviousPercent: number | null;
  /** وقفوا قبل الخطوة دي (وصلوا اللي قبلها وماوصلوش دي، وبياناتهم معروفة) */
  stoppedBefore: number;
  /** اللي وصلوا اللي قبلها وحقل الخطوة دي عندهم ناقص أو بايظ، فمش محسوبين في أي اتجاه */
  unknown: number;
}

/** حالة خطوة عند طالب واحد: وصل، ما وصلش، أو البيانات ناقصة فمش عارفين */
type StepState = 'yes' | 'no' | 'unknown';

const planState = (s: InsightStudent): StepState => {
  if (s.generatedPlan === undefined) return 'unknown';
  if (s.generatedPlan === null) return 'no';
  const sessions = asArray(s.generatedPlan.sessions);
  if (!sessions) return 'unknown';
  return sessions.length > 0 ? 'yes' : 'no';
};

const sessionState = (s: InsightStudent): StepState => {
  const plan = planState(s);
  if (plan !== 'yes') return plan;
  const sessions = asArray((s.generatedPlan as { sessions?: unknown }).sessions) ?? [];
  return sessions.some(
    session => !!session && typeof session === 'object' && (session as { isCompleted?: unknown }).isCompleted === true
  )
    ? 'yes'
    : 'no';
};

const quizState = (s: InsightStudent): StepState => {
  if (s.quizResults === undefined) return 'unknown';
  const results = asArray(s.quizResults);
  if (!results) return 'unknown';
  return results.some(r => !!r && typeof r === 'object') ? 'yes' : 'no';
};

const activeState = (s: InsightStudent, now: number): StepState => {
  const t = insightTimeMs(s.lastActivity);
  if (!Number.isFinite(t)) return 'unknown';
  // وقت في المستقبل بأكتر من يوم = بيانات بايظة، مش نشاط
  if (t > now + DAY_MS) return 'unknown';
  return now - t <= 7 * DAY_MS ? 'yes' : 'no';
};

export const INSIGHT_FUNNEL_STEPS: InsightFunnelStep[] = [
  'signed_up',
  'plan_built',
  'first_session_done',
  'first_quiz',
  'active_7d'
];

export const insightFunnel = (students: InsightStudent[], now: number): InsightFunnelRow[] => {
  const list = asArray(students) ?? [];
  const states: StepState[][] = list.map(s => {
    const student = (s && typeof s === 'object' ? s : {}) as InsightStudent;
    return ['yes', planState(student), sessionState(student), quizState(student), activeState(student, now)];
  });

  return INSIGHT_FUNNEL_STEPS.map((step, i) => {
    let reached = 0;
    let stoppedBefore = 0;
    let unknown = 0;
    let previousReached = 0;
    for (const row of states) {
      const reachedPrevious = row.slice(0, i).every(state => state === 'yes');
      if (i > 0 && reachedPrevious) previousReached += 1;
      if (!reachedPrevious) continue;
      if (row[i] === 'yes') reached += 1;
      else if (row[i] === 'unknown') unknown += 1;
      else stoppedBefore += 1;
    }
    return {
      step,
      reached,
      fromPreviousPercent: i === 0 ? null : percentOf(reached, previousReached),
      stoppedBefore: i === 0 ? 0 : stoppedBefore,
      unknown: i === 0 ? 0 : unknown
    };
  });
};

/* ------------------------------------------------------------------ */
/* دفعات التسجيل: كل أسبوع تسجيل وصل لفين                              */
/* ------------------------------------------------------------------ */

export interface SignupCohort {
  /** مفتاح ثابت للترجمة في الواجهة */
  key: 'last_7d' | 'd8_14' | 'd15_21' | 'd22_28' | 'older' | 'unknown_date';
  students: number;
  planBuiltPercent: number | null;
  sessionDonePercent: number | null;
  active7dPercent: number | null;
}

export const signupCohorts = (students: InsightStudent[], now: number): SignupCohort[] => {
  const buckets: Record<SignupCohort['key'], InsightStudent[]> = {
    last_7d: [],
    d8_14: [],
    d15_21: [],
    d22_28: [],
    older: [],
    unknown_date: []
  };
  for (const raw of asArray(students) ?? []) {
    const s = (raw && typeof raw === 'object' ? raw : {}) as InsightStudent;
    const t = insightTimeMs(s.registrationDate);
    if (!Number.isFinite(t) || t > now + DAY_MS) buckets.unknown_date.push(s);
    else {
      const ageDays = Math.floor((now - t) / DAY_MS);
      if (ageDays <= 6) buckets.last_7d.push(s);
      else if (ageDays <= 13) buckets.d8_14.push(s);
      else if (ageDays <= 20) buckets.d15_21.push(s);
      else if (ageDays <= 27) buckets.d22_28.push(s);
      else buckets.older.push(s);
    }
  }
  return (Object.keys(buckets) as SignupCohort['key'][])
    .map(key => {
      const group = buckets[key];
      const count = (fn: (s: InsightStudent) => StepState) => group.filter(s => fn(s) === 'yes').length;
      return {
        key,
        students: group.length,
        planBuiltPercent: percentOf(count(planState), group.length),
        sessionDonePercent: percentOf(count(sessionState), group.length),
        active7dPercent: percentOf(count(s => activeState(s, now)), group.length)
      };
    })
    .filter(cohort => cohort.students > 0 || cohort.key !== 'unknown_date');
};

/* ------------------------------------------------------------------ */
/* الباقات والتجربة والتحويل                                           */
/* ------------------------------------------------------------------ */

export interface PlanMixRow {
  plan: SubscriptionPlan;
  students: number;
  /** نسبة من كل الطلاب */
  percent: number | null;
}

export interface PlanInsights {
  total: number;
  /** الباقة الفعلية دلوقتي (المنتهية بترجع مجاني، زي ما الطالب شايفها) */
  mix: PlanMixRow[];
  /** قيمة باقة مش معروفة في المستند، اتحسبت مجاني في الخلط واتعدت هنا لوحدها */
  unknownPlan: number;
  /** تجربة شغالة دلوقتي */
  trialActive: number;
  /** تجربة شغالة وفاضلها يوم أو أقل */
  trialExpiringSoon: number;
  /** آخر تفعيل كان تجربة وخلصت، ولسه على المجاني */
  trialEndedOnFree: number;
  /** دفعوا فعلًا دلوقتي (باقة مدفوعة شغالة ومش تجربة) */
  paidNow: number;
  /** كان عندهم تجربة في سجل التفعيل ودلوقتي مدفوعين */
  trialToPaid: number;
  /** كان عندهم تجربة في سجل التفعيل أصلًا، وهو مقام نسبة التحويل */
  everTrial: number;
  trialToPaidPercent: number | null;
  /** سجل التفعيل ناقص أو بايظ، فمش داخلين في مقام التحويل */
  unknownHistory: number;
}

const KNOWN_PLANS: SubscriptionPlan[] = ['Free', 'Basic', 'Pro', 'Elite VIP', 'Elite'];

export const planInsights = (students: InsightStudent[], now: number): PlanInsights => {
  const list = (asArray(students) ?? []).map(
    raw => (raw && typeof raw === 'object' ? raw : {}) as InsightStudent
  );
  const counts = new Map<SubscriptionPlan, number>(KNOWN_PLANS.map(plan => [plan, 0]));
  let unknownPlan = 0;
  let trialActive = 0;
  let trialExpiringSoon = 0;
  let trialEndedOnFree = 0;
  let paidNow = 0;
  let trialToPaid = 0;
  let everTrial = 0;
  let unknownHistory = 0;

  for (const s of list) {
    const holder = {
      subscriptionPlan: typeof s.subscriptionPlan === 'string' ? s.subscriptionPlan : undefined,
      subscriptionExpiryDate: typeof s.subscriptionExpiryDate === 'string' ? s.subscriptionExpiryDate : undefined,
      activationHistory: asArray(s.activationHistory) as { isTrial?: boolean; code?: string }[] | undefined,
      trialStartedAt: s.trialStartedAt
    };
    if (holder.subscriptionPlan !== undefined && !KNOWN_PLANS.includes(holder.subscriptionPlan as SubscriptionPlan)) {
      unknownPlan += 1;
    }
    const effective = effectivePlan(holder, now);
    counts.set(effective, (counts.get(effective) ?? 0) + 1);

    const trial = isTrial(holder);
    const left = daysLeft(holder, now);
    const paid = effective !== 'Free' && !trial;
    if (paid) paidNow += 1;
    if (trial && effective !== 'Free') {
      trialActive += 1;
      if (left !== null && left <= 1) trialExpiringSoon += 1;
    } else if (trial && effective === 'Free') {
      trialEndedOnFree += 1;
    }

    const history = asArray(s.activationHistory);
    if (!history) unknownHistory += 1;
    else if (
      history.some(
        entry => !!entry && typeof entry === 'object' && (entry as { isTrial?: unknown }).isTrial === true
      )
    ) {
      everTrial += 1;
      if (paid) trialToPaid += 1;
    }
  }

  return {
    total: list.length,
    mix: KNOWN_PLANS.map(plan => ({
      plan,
      students: counts.get(plan) ?? 0,
      percent: percentOf(counts.get(plan) ?? 0, list.length)
    })),
    unknownPlan,
    trialActive,
    trialExpiringSoon,
    trialEndedOnFree,
    paidNow,
    trialToPaid,
    everTrial,
    trialToPaidPercent: percentOf(trialToPaid, everTrial),
    unknownHistory
  };
};

/* ------------------------------------------------------------------ */
/* الوقوف: آخر فتح للتطبيق من قد إيه                                   */
/* ------------------------------------------------------------------ */

export interface InactivityInsights {
  total: number;
  /** آخر فتح من أقل من ٣ أيام */
  activeUnder3d: number;
  /** وقفوا من ٣ لـ٦ أيام */
  stopped3to6d: number;
  /** وقفوا من ٧ لـ١٣ يوم */
  stopped7to13d: number;
  /** وقفوا من ١٤ يوم أو أكتر */
  stopped14dPlus: number;
  /** تراكمي: وقفوا ٣ أيام أو أكتر */
  stopped3Plus: number;
  /** تراكمي: وقفوا ٧ أيام أو أكتر */
  stopped7Plus: number;
  /** مفيش آخر نشاط صالح في المستند */
  unknown: number;
  /** مقام النسب: اللي آخر نشاطهم معروف */
  known: number;
}

export const inactivityInsights = (students: InsightStudent[], now: number): InactivityInsights => {
  const out: InactivityInsights = {
    total: 0,
    activeUnder3d: 0,
    stopped3to6d: 0,
    stopped7to13d: 0,
    stopped14dPlus: 0,
    stopped3Plus: 0,
    stopped7Plus: 0,
    unknown: 0,
    known: 0
  };
  for (const raw of asArray(students) ?? []) {
    const s = (raw && typeof raw === 'object' ? raw : {}) as InsightStudent;
    out.total += 1;
    const t = insightTimeMs(s.lastActivity);
    if (!Number.isFinite(t) || t > now + DAY_MS) {
      out.unknown += 1;
      continue;
    }
    out.known += 1;
    const ageDays = Math.floor(Math.max(0, now - t) / DAY_MS);
    if (ageDays < 3) out.activeUnder3d += 1;
    else if (ageDays < 7) out.stopped3to6d += 1;
    else if (ageDays < 14) out.stopped7to13d += 1;
    else out.stopped14dPlus += 1;
  }
  out.stopped3Plus = out.stopped3to6d + out.stopped7to13d + out.stopped14dPlus;
  out.stopped7Plus = out.stopped7to13d + out.stopped14dPlus;
  return out;
};

/* ------------------------------------------------------------------ */
/* تغطية بنك الأسئلة لكل مادة من المانيفست                             */
/* ------------------------------------------------------------------ */

export interface SubjectCoverage {
  subject: string;
  banks: number;
  lessons: number;
  /** صفوف دروس في المانيفست من غير ولا سؤال (ممكن يكون منها عناوين أبواب) */
  lessonsWithoutQuestions: number;
  questions: number;
  /** نسبة الدروس اللي عندها أسئلة من كل دروس المادة في المانيفست */
  coveredPercent: number | null;
}

export interface CoverageInsights {
  subjects: SubjectCoverage[];
  totalLessons: number;
  totalWithoutQuestions: number;
  totalQuestions: number;
  /** صفوف دروس بايظة في المانيفست اتعدت لوحدها ومادخلتش في الدروس */
  malformedLessons: number;
}

const nonNegative = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;

export const subjectCoverage = (manifest: Manifest | null | undefined): CoverageInsights => {
  const bySubject = new Map<string, SubjectCoverage>();
  let malformedLessons = 0;
  const banks = manifest && Array.isArray(manifest.banks) ? manifest.banks : [];
  for (const bank of banks) {
    if (!bank || typeof bank !== 'object') continue;
    const subject = typeof bank.bookKey === 'string' && subjectOfBook(bank.bookKey) ? subjectOfBook(bank.bookKey) : 'unknown';
    const row = bySubject.get(subject) ?? {
      subject,
      banks: 0,
      lessons: 0,
      lessonsWithoutQuestions: 0,
      questions: 0,
      coveredPercent: null
    };
    row.banks += 1;
    row.questions += nonNegative(bank.questions);
    const lessons = asArray(bank.lessons);
    if (lessons) {
      for (const lesson of lessons) {
        if (!Array.isArray(lesson) || lesson.length < 6) {
          malformedLessons += 1;
          continue;
        }
        row.lessons += 1;
        // صف الدرس: [slug, title, pageFrom, pageTo, graded, reviewed, printed, authored]
        if (nonNegative(lesson[4]) + nonNegative(lesson[5]) === 0) row.lessonsWithoutQuestions += 1;
      }
    }
    bySubject.set(subject, row);
  }
  const subjects = [...bySubject.values()]
    .map(row => ({
      ...row,
      coveredPercent: percentOf(row.lessons - row.lessonsWithoutQuestions, row.lessons)
    }))
    .sort(
      (a, b) =>
        b.lessonsWithoutQuestions - a.lessonsWithoutQuestions ||
        (a.coveredPercent ?? 101) - (b.coveredPercent ?? 101) ||
        a.subject.localeCompare(b.subject)
    );
  return {
    subjects,
    totalLessons: subjects.reduce((sum, row) => sum + row.lessons, 0),
    totalWithoutQuestions: subjects.reduce((sum, row) => sum + row.lessonsWithoutQuestions, 0),
    totalQuestions: subjects.reduce((sum, row) => sum + row.questions, 0),
    malformedLessons
  };
};

/* ------------------------------------------------------------------ */
/* تقدم مراجعة المدرسين مجمعًا (أسئلة بس، من غير أي ربط بالطلبة)       */
/* ------------------------------------------------------------------ */

export interface TeacherReviewInsights {
  progress: ReviewProgress;
  approved: number;
  edited: number;
  flagged: number;
  deleteRequested: number;
  otherStatus: number;
  /** أسئلة المدرس ضافها بنفسه، بره مقام المانيفست */
  custom: number;
}

export const teacherReviewInsights = (
  manifest: Manifest | null | undefined,
  reviews: unknown
): TeacherReviewInsights => {
  const rows = (asArray(reviews) ?? []).filter(
    (row): row is { bookKey?: unknown; status?: unknown; custom?: unknown } =>
      !!row && typeof row === 'object'
  );
  const out = { approved: 0, edited: 0, flagged: 0, deleteRequested: 0, otherStatus: 0, custom: 0 };
  const forProgress: { bookKey: string; status: string; custom?: boolean }[] = [];
  for (const row of rows) {
    if (row.custom === true) {
      out.custom += 1;
      continue;
    }
    if (row.status === 'approved') out.approved += 1;
    else if (row.status === 'edited') out.edited += 1;
    else if (row.status === 'flagged') out.flagged += 1;
    else if (row.status === 'delete_requested') out.deleteRequested += 1;
    else out.otherStatus += 1;
    if (typeof row.bookKey === 'string' && typeof row.status === 'string') {
      forProgress.push({ bookKey: row.bookKey, status: row.status });
    }
  }
  const safeManifest: Manifest =
    manifest && Array.isArray(manifest.banks) ? manifest : { version: 0, banks: [] };
  return { progress: buildReviewProgress(safeManifest, forProgress), ...out };
};
