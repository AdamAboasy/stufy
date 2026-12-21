/**
 * مراجعة الأسبوع: طقس أسبوعي بيقفل أسبوع ويفتح اللي بعده.
 * ==========================================================
 * الأسبوع عندنا السبت للجمعة (نفس printableWeek وweeklyChallenge).
 * «أسبوع التخطيط» هو السبت اللي بيبدأ: النهارده لو سبت، وإلا السبت
 * الجاي. أسبوع المراجعة هو السبت للجمعة اللي قبله على طول، فالجمعة
 * بتراجع الأسبوع اللي بيخلص النهارده وبتجهّز للسبت، والسبت بيراجع
 * الأسبوع اللي خلص امبارح وبيخطط للأسبوع اللي بيبدأ. في نص الأسبوع
 * المراجعة لسه شغالة، والأرقام بتتقال «لحد النهارده» بصراحة.
 *
 * بتجمع اللي موجود أصلًا من غير ما تكرره: مستوى تحدي أسبوع المراجعة
 * من weeklyChallenge.ts نفسه، وإشارة خطة الإنقاذ من الشاشة المضيفة
 * (هي اللي عندها الخطة الكاملة)، وملخص الأسبوع (guardianDigest)
 * بيتلينك له كإجراء لما يكون من حق الطالب، من غير إعادة حساب
 * تفاصيله هنا. الأسبوع المطبوع بيتلينك من شاشة الخطة.
 *
 * قاعدة الدرجات (قرار آدم): دقة الاختبارات بتتحسب وبتظهر بس لما
 * تقارير ولي الأمر مش مشمولة في باقة الطالب، فالنتيجة من حق الطالب
 * نفسه. لو مشمولة، الدقة ما بتتحسبش أصلًا في شكل البيانات (null)
 * والاختبارات بتتعدّ «اتعملت» بس، وتغيير أي درجة ما بيغيّرش الناتج
 * ولا نص المشاركة. أسباب الإنقاذ التفصيلية (توقف/ضعف) نفس القاعدة:
 * بره الناتج لما ولي الأمر في الباقة، وبيفضل بس إن فيه خطة إنقاذ.
 * المدرس مش طرف: مراجعة وإضافة أسئلة بس ومش مربوط بالطلبة.
 *
 * Pure module, unit-tested with node --test.
 */
import type { QuizResult, StudySession } from '../types/index.ts';
import { cairoTodayIso, daysToExam, examPhase, isIsoDate, type ExamPhase } from './examCountdown.ts';
import { quizAttemptKey } from './quizHistory.ts';
import { computeStreak } from './streak.ts';
import { buildWeeklyChallenge, weeklyLevelLabel, type WeeklyChallengeLevel } from './weeklyChallenge.ts';

export type WeeklyReviewStatus = 'ready' | 'empty' | 'no-plan';
export type WeeklyReviewPhase = 'closing' | 'opening' | 'midweek';
export type WeeklyReviewActionTarget =
  | 'rescue'
  | 'reschedule'
  | 'challenge'
  | 'digest'
  | 'printable-week'
  | 'today-tasks'
  | 'plan'
  | 'setup';

export interface WeeklyReviewInput {
  /** جلسات الخطة، أو null/undefined لو مفيش خطة أصلًا */
  sessions?: StudySession[] | null;
  quizResults?: QuizResult[] | null;
  /** النهارده YYYY-MM-DD زي ما الشاشة المضيفة بتحسبه */
  today: string;
  /** أيام الراحة الأسبوعية (0=الأحد .. 6=السبت) */
  daysOff?: number[] | null;
  /** تقارير ولي الأمر مشمولة في باقة الطالب؟ (parentReports) */
  guardianReportingInPlan?: boolean;
  examDate?: string | null;
  /** خطة الإنقاذ مطلوبة فعلًا؟ من buildRescuePlan في الشاشة المضيفة */
  rescueNeeded?: boolean;
  /** أسباب الإنقاذ، وبتتشال من الناتج لما تقارير ولي الأمر في الباقة */
  rescueTriggers?: string[] | null;
  /** كارت ملخص الأسبوع ظاهر للطالب ده فعلًا؟ (مش لولي الأمر) */
  digestAvailable?: boolean;
}

export interface WeeklyReviewSubject {
  nameAr: string;
  nameEn: string;
  sessions: number;
  minutes: number;
}

export interface WeeklyReviewAction {
  target: WeeklyReviewActionTarget;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
}

export interface WeeklyReview {
  status: WeeklyReviewStatus;
  /** النهارده جمعة (قفل) أو سبت (فتح)؟ الكارت بيتفتح لوحده وقتها */
  isRitualDay: boolean;
  phase: WeeklyReviewPhase;
  today: string;
  /** أسبوع المراجعة: السبت للجمعة اللي قبل أسبوع التخطيط */
  recapStart: string;
  recapEnd: string;
  /** أسبوع المراجعة لسه ما خلصش (نص الأسبوع)، والأرقام لحد النهارده */
  recapInProgress: boolean;
  /** أسبوع التخطيط: السبت اللي بيبدأ وجمعته */
  planningStart: string;
  planningEnd: string;
  guardianReportingInPlan: boolean;
  /** دقة الاختبارات من حق الطالب نفسه؟ (ولي الأمر مش في الباقة) */
  accuracyAllowed: boolean;
  recap: {
    /** جلسات مجدولة في أسبوع المراجعة */
    scheduledSessions: number;
    /** إتمامات فعلية جوّه أسبوع المراجعة ولحد النهارده */
    doneSessions: number;
    minutesStudied: number;
    activeDays: number;
    restDays: number;
    /** سلسلة المذاكرة الحالية لحد النهارده (streak.ts) */
    streakDays: number;
    /** محاولات اختبار اتعملت في أسبوع المراجعة (المحاكاة الواحدة مرة) */
    quizAttempts: number;
    /** الدقة بس لما accuracyAllowed، وإلا null ومش بتتحسب أصلًا */
    quizCorrect: number | null;
    quizTotal: number | null;
    quizAccuracyPercent: number | null;
    /** مستوى تحدي أسبوع المراجعة، أو null لو ماكانش فيه تحدي */
    challengePercent: number | null;
    challengeLevel: WeeklyChallengeLevel | null;
  };
  wins: {
    bestDay: { date: string; weekday: number; completions: number; minutes: number } | null;
    bestSubject: WeeklyReviewSubject | null;
  };
  slips: {
    /** جلسات مفتوحة تاريخها عدّى لحد النهارده، من الخطة كلها */
    overdueSessions: number;
    /** جلسات أسبوع المراجعة المجدولة ولسه مفتوحة وتاريخها عدّى */
    recapOpenSessions: number;
    /**
     * أيام وقوف: يوم في أسبوع المراجعة عدّى، مش راحة، وكان عليه
     * جلسات مجدولة، ومفيش ولا إتمام فيه. يوم من غير جلسات مش وقوف.
     */
    stoppedDays: string[];
  };
  nextWeek: {
    scheduledSessions: number;
    /** جلسات لسه مفتوحة في أسبوع التخطيط، وهي اللي بتتخطط */
    openSessions: number;
    openMinutes: number;
    restDays: number;
    /** أول جلسة مفتوحة في أسبوع التخطيط، أو '' لو مفيش */
    firstOpenDate: string;
    /** مواد الجلسات المفتوحة، الأكتر جلسات الأول، لحد ٤ */
    subjects: WeeklyReviewSubject[];
  };
  exam: {
    date: string;
    daysLeft: number | null;
    phase: ExamPhase;
  };
  rescueNeeded: boolean;
  /** أسباب إنقاذ معروفة بس، وفاضية لما تقارير ولي الأمر في الباقة */
  rescueTriggers: string[];
  actions: WeeklyReviewAction[];
}

const DAY_MS = 86_400_000;
const addDays = (iso: string, n: number): string =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const weekdayOf = (iso: string): number => new Date(`${iso}T00:00:00Z`).getUTCDay();

export const WEEKLY_REVIEW_DAY_NAMES_AR = [
  'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'
];
export const WEEKLY_REVIEW_DAY_NAMES_EN = [
  'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'
];

const KNOWN_RESCUE_TRIGGERS = new Set([
  'stopped', 'behind', 'overdue', 'weak', 'review-due', 'exam-soon'
]);

const cleanMinutes = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(24 * 60, Math.max(0, Math.round(n))) : 0;
};

/** نص آمن للعرض والمشاركة: سطر واحد، من غير حروف تحكم أو بايدي */
const cleanText = (value: unknown, max = 60): string =>
  typeof value === 'string'
    ? value
        .replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069\u2028\u2029]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        // القص بالحروف مش بوحدات UTF-16 عشان إيموجي ما يتقسمش نصين
        .slice(0, max * 2)
        .split(/(?=[\s\S])/u)
        .slice(0, max)
        .join('')
        .trim()
    : '';

const subjectNames = (s: StudySession): { key: string; nameAr: string; nameEn: string } => {
  const titleAr = cleanText(s.titleAr);
  const titleEn = cleanText(s.title);
  const prefixAr = titleAr.includes('،') ? cleanText(titleAr.split('،')[0]) : '';
  const prefixEn = titleEn.includes('\u2014')
    ? cleanText(titleEn.split('\u2014')[0])
    : titleEn.includes(' - ')
      ? cleanText(titleEn.split(' - ')[0])
      : '';
  const nameAr = cleanText(s.subjectNameAr) || prefixAr || 'من غير مادة';
  const nameEn = prefixEn || cleanText(s.subjectId) || nameAr;
  return { key: cleanText(s.subjectId) || `name:${nameAr}`, nameAr, nameEn };
};

/** يوم إتمام الجلسة فعليًا، وللجلسات القديمة تاريخها المجدول */
const completionDay = (s: StudySession): string | null => {
  if (!s.isCompleted) return null;
  if (isIsoDate(s.completedAt)) return s.completedAt;
  return isIsoDate(s.date) ? s.date : null;
};

const formatDayAr = (iso: string, withYear = false): string =>
  isIsoDate(iso)
    ? new Date(`${iso}T00:00:00`).toLocaleDateString('ar-EG', {
        day: 'numeric',
        month: 'long',
        ...(withYear ? { year: 'numeric' as const } : {})
      })
    : '';

const rangeAr = (from: string, to: string): string => {
  if (!from || !to) return '';
  const withYear = from.slice(0, 4) !== to.slice(0, 4);
  return `من ${formatDayAr(from, withYear)} لـ${formatDayAr(to, withYear)}`;
};

const daysPhraseAr = (n: number): string =>
  n === 1 ? 'يوم واحد' : n === 2 ? 'يومين' : n <= 10 ? `${n} أيام` : `${n} يوم`;
const sessionsPhraseAr = (n: number): string =>
  n === 1 ? 'جلسة واحدة' : n === 2 ? 'جلستين' : n <= 10 ? `${n} جلسات` : `${n} جلسة`;
const minutesPhraseAr = (n: number): string =>
  n === 1 ? 'دقيقة واحدة' : n === 2 ? 'دقيقتين' : n <= 10 ? `${n} دقايق` : `${n} دقيقة`;

const emptyReview = (
  status: WeeklyReviewStatus,
  guardianInPlan: boolean
): WeeklyReview => ({
  status,
  isRitualDay: false,
  phase: 'midweek',
  today: '',
  recapStart: '',
  recapEnd: '',
  recapInProgress: false,
  planningStart: '',
  planningEnd: '',
  guardianReportingInPlan: guardianInPlan,
  accuracyAllowed: !guardianInPlan,
  recap: {
    scheduledSessions: 0,
    doneSessions: 0,
    minutesStudied: 0,
    activeDays: 0,
    restDays: 0,
    streakDays: 0,
    quizAttempts: 0,
    quizCorrect: null,
    quizTotal: null,
    quizAccuracyPercent: null,
    challengePercent: null,
    challengeLevel: null
  },
  wins: { bestDay: null, bestSubject: null },
  slips: { overdueSessions: 0, recapOpenSessions: 0, stoppedDays: [] },
  nextWeek: {
    scheduledSessions: 0,
    openSessions: 0,
    openMinutes: 0,
    restDays: 0,
    firstOpenDate: '',
    subjects: []
  },
  exam: { date: '', daysLeft: null, phase: 'no-date' },
  rescueNeeded: false,
  rescueTriggers: [],
  actions: []
});

export const buildWeeklyReview = (input: WeeklyReviewInput): WeeklyReview => {
  const guardianInPlan = Boolean(input?.guardianReportingInPlan);
  const accuracyAllowed = !guardianInPlan;
  const hasPlan = Array.isArray(input?.sessions);
  const today = isIsoDate(input?.today) ? input.today : '';
  if (!today) return emptyReview(hasPlan ? 'empty' : 'no-plan', guardianInPlan);

  const weekday = weekdayOf(today);
  const phase: WeeklyReviewPhase =
    weekday === 5 ? 'closing' : weekday === 6 ? 'opening' : 'midweek';
  // السبت اللي بيبدأ أسبوع التخطيط: النهارده لو سبت، وإلا السبت الجاي
  const planningStart = addDays(today, (6 - weekday + 7) % 7);
  const planningEnd = addDays(planningStart, 6);
  const recapStart = addDays(planningStart, -7);
  const recapEnd = addDays(planningStart, -1);
  const recapInProgress = today < recapEnd;

  const rest = new Set(
    (Array.isArray(input?.daysOff) ? input.daysOff : []).filter(
      d => Number.isInteger(d) && d >= 0 && d <= 6
    )
  );

  // تكرار الـid (بيانات بايظة) ما يعدّش الجلسة مرتين، زي باقي الكروت
  const seenIds = new Set<string>();
  const sessions = (hasPlan ? (input.sessions as StudySession[]) : []).filter(
    (s): s is StudySession => {
      if (!s || typeof s !== 'object' || !isIsoDate(s.date)) return false;
      if (typeof s.id === 'string' && s.id) {
        if (seenIds.has(s.id)) return false;
        seenIds.add(s.id);
      }
      return true;
    }
  );

  const recapScheduled = sessions.filter(s => s.date >= recapStart && s.date <= recapEnd);
  const recapDone = sessions.filter(s => {
    const day = completionDay(s);
    return day !== null && day >= recapStart && day <= recapEnd && day <= today;
  });
  const minutesStudied = recapDone.reduce((sum, s) => sum + cleanMinutes(s.durationMinutes), 0);
  const activeDaySet = new Set(recapDone.map(s => completionDay(s) as string));

  // أحسن يوم وأحسن مادة بالإتمام الفعلي، والتعادل للأبدر أو الأطول
  const byDay = new Map<string, { completions: number; minutes: number }>();
  const bySubject = new Map<string, WeeklyReviewSubject>();
  for (const s of recapDone) {
    const day = completionDay(s) as string;
    const minutes = cleanMinutes(s.durationMinutes);
    const dayRow = byDay.get(day) || { completions: 0, minutes: 0 };
    dayRow.completions += 1;
    dayRow.minutes += minutes;
    byDay.set(day, dayRow);
    const names = subjectNames(s);
    const subjectRow =
      bySubject.get(names.key) ||
      { nameAr: names.nameAr, nameEn: names.nameEn, sessions: 0, minutes: 0 };
    subjectRow.sessions += 1;
    subjectRow.minutes += minutes;
    bySubject.set(names.key, subjectRow);
  }
  const bestDayEntry = [...byDay.entries()].sort(
    (a, b) =>
      b[1].completions - a[1].completions ||
      b[1].minutes - a[1].minutes ||
      a[0].localeCompare(b[0])
  )[0];
  const bestSubject =
    [...bySubject.values()].sort(
      (a, b) =>
        b.sessions - a.sessions || b.minutes - a.minutes || a.nameAr.localeCompare(b.nameAr)
    )[0] || null;

  const overdueSessions = sessions.filter(s => !s.isCompleted && s.date < today).length;
  const recapOpenSessions = recapScheduled.filter(
    s => !s.isCompleted && s.date < today
  ).length;
  const scheduledDaySet = new Set(recapScheduled.map(s => s.date));
  const stoppedDays: string[] = [];
  for (let day = recapStart; day <= recapEnd && day < today; day = addDays(day, 1)) {
    if (rest.has(weekdayOf(day))) continue;
    if (scheduledDaySet.has(day) && !activeDaySet.has(day)) stoppedDays.push(day);
  }

  // اختبارات أسبوع المراجعة: عدّ محاولات دايمًا، ودقة بس لما من حق الطالب
  const quizResults = (Array.isArray(input?.quizResults) ? input.quizResults : []).filter(
    (q): q is QuizResult => Boolean(q) && typeof q === 'object'
  );
  let quizAttempts = 0;
  let quizCorrect = 0;
  let quizTotal = 0;
  const seenAttempts = new Set<string>();
  const seenAttemptLessons = new Set<string>();
  quizResults.forEach((q, index) => {
    if (typeof q.lessonId !== 'string' || !q.lessonId.trim()) return;
    const total = Number(q.total);
    if (!Number.isFinite(total) || total <= 0) return;
    const day = typeof q.at === 'string' ? cairoTodayIso(q.at) : '';
    if (!day || day < recapStart || day > recapEnd || day > today) return;
    const key = quizAttemptKey(q, index);
    if (!seenAttempts.has(key)) {
      seenAttempts.add(key);
      quizAttempts += 1;
    }
    // نفس الدرس في نفس المحاولة متكرر (بيانات بايظة) ما يتحسبش مرتين
    // في الصح والمجموع، ودرس تاني في نفس المحاولة المختلطة بيتحسب عادي
    const lessonKey = typeof q.attemptId === 'string' && q.attemptId.trim()
      ? `${q.attemptId.trim().slice(0, 80)}|${q.lessonId.trim()}`
      : `entry:${index}`;
    if (seenAttemptLessons.has(lessonKey)) return;
    seenAttemptLessons.add(lessonKey);
    if (accuracyAllowed) {
      const cleanTotal = Math.floor(total);
      const correct = Number(q.correct);
      quizTotal += cleanTotal;
      quizCorrect += Number.isFinite(correct)
        ? Math.min(cleanTotal, Math.max(0, Math.floor(correct)))
        : 0;
    }
  });

  // تحدي أسبوع المراجعة من مكتبته نفسها، و«النهارده» بتاعه آخر يوم
  // اتحسب فعلًا عشان إتمام مستقبلي بايظ ما يزوّدش مستوى أسبوع لسه شغال
  const challenge = hasPlan
    ? buildWeeklyChallenge({
        sessions,
        quizResults: quizResults.map(q => ({
          lessonId: q.lessonId,
          total: q.total,
          at: q.at,
          attemptId: q.attemptId
        })),
        today: today <= recapEnd ? today : recapEnd,
        daysOff: [...rest],
        guardianReportingInPlan: guardianInPlan
      })
    : null;
  const hasChallenge = Boolean(challenge && challenge.goals.length > 0);

  const planningScheduled = sessions.filter(
    s => s.date >= planningStart && s.date <= planningEnd
  );
  const planningOpen = planningScheduled
    .filter(s => !s.isCompleted)
    .sort((a, b) => a.date.localeCompare(b.date));
  const nextBySubject = new Map<string, WeeklyReviewSubject>();
  for (const s of planningOpen) {
    const names = subjectNames(s);
    const row =
      nextBySubject.get(names.key) ||
      { nameAr: names.nameAr, nameEn: names.nameEn, sessions: 0, minutes: 0 };
    row.sessions += 1;
    row.minutes += cleanMinutes(s.durationMinutes);
    nextBySubject.set(names.key, row);
  }
  const nextSubjects = [...nextBySubject.values()]
    .sort(
      (a, b) =>
        b.sessions - a.sessions || b.minutes - a.minutes || a.nameAr.localeCompare(b.nameAr)
    )
    .slice(0, 4);
  const nextOpenMinutes = planningOpen.reduce(
    (sum, s) => sum + cleanMinutes(s.durationMinutes),
    0
  );

  const examDate = isIsoDate(input?.examDate) ? input.examDate : '';
  const examDaysLeft = examDate ? daysToExam(today, examDate) : null;

  const rescueNeeded = Boolean(input?.rescueNeeded) && hasPlan;
  const rescueTriggers = accuracyAllowed
    ? [...new Set((Array.isArray(input?.rescueTriggers) ? input.rescueTriggers : []))].filter(
        (t): t is string => typeof t === 'string' && KNOWN_RESCUE_TRIGGERS.has(t)
      )
    : [];

  const hasData =
    recapScheduled.length > 0 ||
    recapDone.length > 0 ||
    quizAttempts > 0 ||
    planningScheduled.length > 0 ||
    overdueSessions > 0;
  const status: WeeklyReviewStatus = !hasPlan ? 'no-plan' : hasData ? 'ready' : 'empty';

  const actions: WeeklyReviewAction[] = [];
  if (status === 'no-plan' || status === 'empty') {
    actions.push({
      target: 'setup',
      titleAr: status === 'no-plan' ? 'ابني خطتك الأول' : 'راجع إعداد خطتك',
      titleEn: status === 'no-plan' ? 'Build your plan first' : 'Review your plan setup',
      bodyAr:
        status === 'no-plan'
          ? 'أول ما الخطة تتبني، مراجعة الأسبوع هتظهر هنا بأرقام حقيقية من جلساتك.'
          : 'مفيش جلسات في أسبوع المراجعة ولا أسبوع التخطيط، فمفيش مراجعة حقيقية دلوقتي.',
      bodyEn:
        status === 'no-plan'
          ? 'Once your plan is built, the weekly review will appear here with real numbers from your sessions.'
          : 'No sessions in the review week or the planning week, so there is no real review right now.'
    });
  } else {
    if (rescueNeeded) {
      actions.push({
        target: 'rescue',
        titleAr: 'شوف خطة الإنقاذ للأسبوع الجاي',
        titleEn: 'See the rescue plan for next week',
        bodyAr: accuracyAllowed && overdueSessions > 0
          ? `فيه ${sessionsPhraseAr(overdueSessions)} متأجلة، وخطة الإنقاذ مرتّبة أولويات الأسبوع الجاي. راجعها وطبّقها بس لو مناسبة ليك.`
          : 'خطة الإنقاذ مرتّبة أولويات الأسبوع الجاي. راجعها وطبّقها بس لو مناسبة ليك.',
        bodyEn: accuracyAllowed && overdueSessions > 0
          ? `There are ${overdueSessions} postponed session${overdueSessions === 1 ? '' : 's'}, and the rescue plan has next week priorities sorted. Review it and apply it only if it fits you.`
          : 'The rescue plan has next week priorities sorted. Review it and apply it only if it fits you.'
      });
    } else if (overdueSessions > 0) {
      actions.push({
        target: 'reschedule',
        titleAr: 'رتّب المتأجل على الأيام الجاية',
        titleEn: 'Fit the postponed sessions into the coming days',
        bodyAr: `فيه ${sessionsPhraseAr(overdueSessions)} متأجلة. ترتيبها على أيام جاية أهدى من محاولة تعويضها كلها مرة واحدة.`,
        bodyEn: `There are ${overdueSessions} postponed session${overdueSessions === 1 ? '' : 's'}. Spreading them over coming days is calmer than catching up all at once.`
      });
    }
    if (planningOpen.length > 0 || hasChallenge) {
      actions.push({
        target: 'challenge',
        titleAr: 'شوف تحدي الأسبوع',
        titleEn: 'See the weekly challenge',
        bodyAr:
          planningOpen.length > 0
            ? `أسبوع التخطيط فيه ${sessionsPhraseAr(planningOpen.length)} لسه مفتوحة، والتحدي هيتبني منها من السبت.`
            : 'مستوى تحدي أسبوع المراجعة فوق، والتحدي الجاي بيبدأ السبت من خطتك.',
        bodyEn:
          planningOpen.length > 0
            ? `The planning week has ${planningOpen.length} open session${planningOpen.length === 1 ? '' : 's'}, and the challenge builds from them starting Saturday.`
            : 'Your review week challenge level is above, and the next challenge starts Saturday from your plan.'
      });
    }
    if (Boolean(input?.digestAvailable)) {
      actions.push({
        target: 'digest',
        titleAr: 'راجع ملخص الأسبوع',
        titleEn: 'Review the weekly digest',
        bodyAr: 'الملخص فيه تفاصيل أسبوعك ونصه جاهز للمشاركة لو حابب تبعته بنفسك.',
        bodyEn: 'The digest has your week details, with share text ready if you want to send it yourself.'
      });
    }
    if (planningScheduled.length > 0) {
      actions.push({
        target: 'printable-week',
        titleAr: 'اطبع أسبوع التخطيط أو شاركه',
        titleEn: 'Print or share the planning week',
        bodyAr: 'من شاشة خطتك تقدر تطبع الأسبوع وتعلّقه، أو تشاركه كنص.',
        bodyEn: 'From your plan screen you can print the week and pin it up, or share it as text.'
      });
    }
    if (actions.length === 0) {
      actions.push({
        target: 'today-tasks',
        titleAr: 'ابدأ بجلسة واحدة النهارده',
        titleEn: 'Start with one session today',
        bodyAr: 'اختار أقصر جلسة في مهام النهارده وابدأ بيها، وباقي الأسبوع هيتظبط وراها.',
        bodyEn: 'Pick the shortest session in today tasks and start with it. The rest of the week follows.'
      });
    }
  }

  return {
    status,
    isRitualDay: phase !== 'midweek',
    phase,
    today,
    recapStart,
    recapEnd,
    recapInProgress,
    planningStart,
    planningEnd,
    guardianReportingInPlan: guardianInPlan,
    accuracyAllowed,
    recap: {
      scheduledSessions: recapScheduled.length,
      doneSessions: recapDone.length,
      minutesStudied,
      activeDays: activeDaySet.size,
      restDays: Array.from({ length: 7 }, (_, i) => weekdayOf(addDays(recapStart, i))).filter(
        d => rest.has(d)
      ).length,
      streakDays: computeStreak(sessions, today, [...rest]).current,
      quizAttempts,
      quizCorrect: accuracyAllowed ? quizCorrect : null,
      quizTotal: accuracyAllowed ? quizTotal : null,
      quizAccuracyPercent:
        accuracyAllowed && quizAttempts > 0 && quizTotal > 0
          ? Math.round((quizCorrect / quizTotal) * 100)
          : null,
      challengePercent: hasChallenge ? (challenge as NonNullable<typeof challenge>).percent : null,
      challengeLevel: hasChallenge ? (challenge as NonNullable<typeof challenge>).level : null
    },
    wins: {
      bestDay: bestDayEntry
        ? {
            date: bestDayEntry[0],
            weekday: weekdayOf(bestDayEntry[0]),
            completions: bestDayEntry[1].completions,
            minutes: bestDayEntry[1].minutes
          }
        : null,
      bestSubject
    },
    slips: { overdueSessions, recapOpenSessions, stoppedDays },
    nextWeek: {
      scheduledSessions: planningScheduled.length,
      openSessions: planningOpen.length,
      openMinutes: nextOpenMinutes,
      restDays: Array.from({ length: 7 }, (_, i) =>
        weekdayOf(addDays(planningStart, i))
      ).filter(d => rest.has(d)).length,
      firstOpenDate: planningOpen[0]?.date || '',
      subjects: nextSubjects
    },
    exam: { date: examDate, daysLeft: examDaysLeft, phase: examPhase(examDaysLeft) },
    rescueNeeded,
    rescueTriggers,
    actions: actions.slice(0, 4)
  };
};

/**
 * نص مشاركة المراجعة: نفس أرقام الكارت، والدقة فيه بس لما من حق
 * الطالب. الحالة الفاضية نصها صريح إن مفيش حاجة تتشارك.
 */
export const weeklyReviewShareText = (review: WeeklyReview, isArabic: boolean): string => {
  const head = isArabic ? 'مراجعة الأسبوع' : 'Weekly review';
  if (!review || review.status !== 'ready') {
    const body =
      review?.status === 'no-plan'
        ? isArabic
          ? 'لسه مفيش خطة مذاكرة، فمفيش مراجعة أسبوع تتشارك دلوقتي.'
          : 'No study plan yet, so there is no weekly review to share.'
        : isArabic
          ? 'مفيش جلسات في أسبوع المراجعة ولا أسبوع التخطيط، فمفيش مراجعة تتشارك دلوقتي.'
          : 'No sessions in the review week or the planning week, so there is no review to share.';
    return `${head}\n${body}`;
  }

  const recapRange = isArabic
    ? rangeAr(review.recapStart, review.recapEnd)
    : `${review.recapStart} to ${review.recapEnd}`;
  const lines: string[] = [`${head} (${recapRange})`];
  if (review.recapInProgress) {
    lines.push(
      isArabic
        ? 'الأسبوع لسه ما خلصش، والأرقام دي لحد النهارده.'
        : 'The week is not over yet, and these numbers are up to today.'
    );
  }
  lines.push(
    isArabic
      ? `خلّصت ${sessionsPhraseAr(review.recap.doneSessions)} من ${review.recap.scheduledSessions} مجدولة · ${minutesPhraseAr(review.recap.minutesStudied)} مذاكرة · ${daysPhraseAr(review.recap.activeDays)} نشاط`
      : `Finished ${review.recap.doneSessions} of ${review.recap.scheduledSessions} scheduled sessions · ${review.recap.minutesStudied} study minutes · ${review.recap.activeDays} active day${review.recap.activeDays === 1 ? '' : 's'}`
  );
  if (review.recap.streakDays > 0) {
    lines.push(
      isArabic
        ? `سلسلة المذاكرة: ${daysPhraseAr(review.recap.streakDays)}`
        : `Study streak: ${review.recap.streakDays} day${review.recap.streakDays === 1 ? '' : 's'}`
    );
  }
  if (review.recap.quizAttempts > 0) {
    const accuracy =
      review.accuracyAllowed && review.recap.quizAccuracyPercent !== null
        ? isArabic
          ? ` · الدقة ${review.recap.quizAccuracyPercent}٪ (${review.recap.quizCorrect} صح من ${review.recap.quizTotal})`
          : ` · accuracy ${review.recap.quizAccuracyPercent}% (${review.recap.quizCorrect} correct of ${review.recap.quizTotal})`
        : '';
    lines.push(
      isArabic
        ? `اختبارات اتعملت: ${review.recap.quizAttempts}${accuracy}`
        : `Quizzes taken: ${review.recap.quizAttempts}${accuracy}`
    );
  } else {
    lines.push(
      isArabic ? 'اختبارات اتعملت: مفيش اختبارات متسجلة في أسبوع المراجعة.' : 'Quizzes taken: none recorded in the review week.'
    );
  }
  if (review.recap.challengeLevel !== null && review.recap.challengePercent !== null) {
    lines.push(
      isArabic
        ? `تحدي الأسبوع: ${weeklyLevelLabel(review.recap.challengeLevel, true)} · ${review.recap.challengePercent}٪`
        : `Weekly challenge: ${weeklyLevelLabel(review.recap.challengeLevel, false)} · ${review.recap.challengePercent}%`
    );
  }
  if (review.wins.bestDay) {
    lines.push(
      isArabic
        ? `أحسن يوم: ${WEEKLY_REVIEW_DAY_NAMES_AR[review.wins.bestDay.weekday]} ${formatDayAr(review.wins.bestDay.date)} (${sessionsPhraseAr(review.wins.bestDay.completions)})`
        : `Best day: ${WEEKLY_REVIEW_DAY_NAMES_EN[review.wins.bestDay.weekday]} ${review.wins.bestDay.date} (${review.wins.bestDay.completions} session${review.wins.bestDay.completions === 1 ? '' : 's'})`
    );
  }
  if (review.wins.bestSubject) {
    lines.push(
      isArabic
        ? `أكتر مادة خلّصت فيها: ${review.wins.bestSubject.nameAr} (${sessionsPhraseAr(review.wins.bestSubject.sessions)})`
        : `Most finished subject: ${review.wins.bestSubject.nameEn} (${review.wins.bestSubject.sessions} session${review.wins.bestSubject.sessions === 1 ? '' : 's'})`
    );
  }
  if (review.slips.overdueSessions > 0 || review.slips.stoppedDays.length > 0) {
    const parts: string[] = [];
    if (review.slips.overdueSessions > 0) {
      parts.push(
        isArabic
          ? `${sessionsPhraseAr(review.slips.overdueSessions)} متأجلة هتتوزع على الأيام الجاية`
          : `${review.slips.overdueSessions} postponed session${review.slips.overdueSessions === 1 ? '' : 's'} to spread over coming days`
      );
    }
    if (review.slips.stoppedDays.length > 0) {
      parts.push(
        isArabic
          ? `${daysPhraseAr(review.slips.stoppedDays.length)} وقوف في أسبوع المراجعة`
          : `${review.slips.stoppedDays.length} stopped day${review.slips.stoppedDays.length === 1 ? '' : 's'} in the review week`
      );
    }
    lines.push(
      isArabic
        ? `اللي اتعطّل: ${parts.join(' · ')}. بيحصل، والمهم الرجوع بخطوة صغيرة.`
        : `What slipped: ${parts.join(' · ')}. It happens, and a small step back is what counts.`
    );
  }

  const planningRange = isArabic
    ? rangeAr(review.planningStart, review.planningEnd)
    : `${review.planningStart} to ${review.planningEnd}`;
  if (review.nextWeek.openSessions > 0) {
    const subjects = review.nextWeek.subjects
      .map(row =>
        isArabic
          ? `${row.nameAr} ${sessionsPhraseAr(row.sessions)}`
          : `${row.nameEn} ${row.sessions} session${row.sessions === 1 ? '' : 's'}`
      )
      .join(isArabic ? '، ' : ', ');
    lines.push(
      isArabic
        ? `أسبوع التخطيط (${planningRange}): ${sessionsPhraseAr(review.nextWeek.openSessions)} مفتوحة · ${minutesPhraseAr(review.nextWeek.openMinutes)}${subjects ? ` · ${subjects}` : ''}`
        : `Planning week (${planningRange}): ${review.nextWeek.openSessions} open sessions · ${review.nextWeek.openMinutes} minutes${subjects ? ` · ${subjects}` : ''}`
    );
  } else {
    lines.push(
      isArabic
        ? `أسبوع التخطيط (${planningRange}): مفيش جلسات مفتوحة مجدولة.`
        : `Planning week (${planningRange}): no open sessions scheduled.`
    );
  }
  if (review.exam.daysLeft !== null) {
    lines.push(
      review.exam.daysLeft >= 0
        ? isArabic
          ? `الامتحان فاضل عليه ${daysPhraseAr(review.exam.daysLeft)}.`
          : `The exam is in ${review.exam.daysLeft} day${review.exam.daysLeft === 1 ? '' : 's'}.`
        : isArabic
          ? 'تاريخ الامتحان المسجل عدّى.'
          : 'The recorded exam date has passed.'
    );
  }
  const firstAction = review.actions[0];
  if (firstAction) {
    lines.push(
      isArabic
        ? `خطوة جاية: ${firstAction.titleAr}.`
        : `Next step: ${firstAction.titleEn}.`
    );
  }
  lines.push(isArabic ? 'مخطط الدراسة الذكي SSP' : 'Smart Study Planner SSP');
  return lines.join('\n');
};
