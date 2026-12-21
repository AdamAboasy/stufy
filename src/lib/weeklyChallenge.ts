/**
 * تحدي الأسبوع: هدف أسبوعي شخصي (السبت للجمعة) من خطة الطالب الحقيقية.
 * =====================================================================
 * بيتبني على مهمة اليوم والشارات (`dailyQuest.ts`) والسلسلة (`streak.ts`)
 * وبطاقة التقدم (`progressCard.ts`)، من غير عدّادات جديدة ولا حقول
 * Firestore جديدة: الأهداف من اللي متجدول الأسبوع ده فعلاً، والتقدم من
 * الإتمام الفعلي المسجل (`completedAt`، وللقديم تاريخ الجلسة).
 *
 * قواعد ثابتة:
 * - التحدي بيعدّ الإتمام بس. نوع مدخل الاختبارات ما فيهوش `correct`
 *   أصلاً، فمفيش درجة ولا نسبة ضعف تقدر تظهر هنا أو في نص المشاركة،
 *   سواء تقارير ولي الأمر مشمولة في باقة الطالب أو لا. النتيجة بتفضل
 *   على قاعدة `lessonWeakness`: لولي الأمر لو مشمول في الباقة، وإلا
 *   للطالب نفسه في مكانها المخصص، مش في تحدي قابل للمشاركة.
 * - «أيام المذاكرة» هي أيام الإتمام الفعلي، لأن مؤقت التركيز ما بيتحفظش
 *   له تاريخ دائم في مستند الطالب. ما بنخترعش أيام تركيز مش متسجلة.
 * - أيام الراحة (`daysOff`) بره هدف أيام المذاكرة: التحدي ما بيطلبش
 *   مذاكرة في يوم راحة. لو الطالب ذاكر فيه فعلاً بيتحسب له، محصور
 *   في الهدف.
 * - الأهداف ليها سقوف معلنة تحت عشان خطة تقيلة ما تبقاش تحدي مستحيل،
 *   والعدد المخطط الأصلي بيرجع في النتيجة عشان الواجهة تقوله بصراحة.
 * - مفيش خطة أو مفيش جلسات الأسبوع ده = حالة فاضية صريحة، من غير
 *   أهداف مخترعة ولا أزرار مشاركة.
 * - المشاركة اختيار الطالب وحده من الواجهة؛ المكتبة دي بتجهز النص بس.
 *
 * Pure module, unit-tested with node --test.
 */
import type { QuizResult, StudySession } from '../types/index.ts';
import { buildDailyQuest } from './dailyQuest.ts';
import { cairoTodayIso, isIsoDate } from './examCountdown.ts';
import { quizAttemptKey } from './quizHistory.ts';
import { computeStreak } from './streak.ts';

/** سقف هدف الجلسات: ٣ جلسات في اليوم في المتوسط على أسبوع كامل */
export const WEEKLY_SESSIONS_CAP = 21;
/** سقف هدف أيام المذاكرة: يوم slack واحد على الأقل في الأسبوع */
export const WEEKLY_ACTIVE_DAYS_CAP = 6;
/** سقف هدف الاختبارات السريعة في الأسبوع */
export const WEEKLY_QUIZZES_CAP = 5;
/** سقف هدف المراجعات المتباعدة المستحقة في الأسبوع */
export const WEEKLY_REVIEWS_CAP = 10;

/** حدود المستويات كنسبة من متوسط تقدم الأهداف، معلنة للواجهة */
export const WEEKLY_LEVEL_THRESHOLDS = { bronze: 40, silver: 70, gold: 90 } as const;

export type WeeklyChallengeStatus = 'active' | 'completed' | 'empty-week' | 'no-plan';
export type WeeklyChallengeLevel = 'none' | 'bronze' | 'silver' | 'gold';
export type WeeklyGoalKind = 'sessions' | 'active-days' | 'quizzes' | 'reviews';

export interface WeeklyGoal {
  kind: WeeklyGoalKind;
  /** اللي اتعمل فعلاً الأسبوع ده، محصور في الهدف */
  current: number;
  target: number;
  remaining: number;
  /** نسبة تقدم الهدف 0 لحد 100 */
  percent: number;
  done: boolean;
  /** العدد الحقيقي في الخطة قبل السقف (جلسات مخططة، مراجعات مستحقة) */
  planned: number;
  /** الهدف اتقص بالسقف؟ الواجهة لازم تقول كده لو أيوه */
  capped: boolean;
}

export interface PreviousWeekResult {
  weekStart: string;
  weekEnd: string;
  percent: number;
  level: WeeklyChallengeLevel;
  sessionsDone: number;
  sessionsTarget: number;
}

export interface WeeklyChallenge {
  status: WeeklyChallengeStatus;
  /** سبت الأسبوع وجمعته، وفاضيين لو «النهارده» نفسه بايظ */
  weekStart: string;
  weekEnd: string;
  goals: WeeklyGoal[];
  /** متوسط نسب الأهداف 0 لحد 100 */
  percent: number;
  level: WeeklyChallengeLevel;
  /** المستوى الجاي وحدّه، أو null لو ذهبي خلاص */
  nextLevel: { level: Exclude<WeeklyChallengeLevel, 'none'>; atPercent: number } | null;
  completed: boolean;
  /** أيام فاضلة في الأسبوع شامل النهارده (الجمعة = 1) */
  daysLeft: number;
  /** النهارده يوم راحة في خطة الطالب؟ */
  isRestToday: boolean;
  /** أيام راحة الأسبوع ده حسب إعداد الطالب */
  restDaysThisWeek: number;
  /** جلسات متجدولة الأسبوع ده قبل أي سقف */
  plannedSessions: number;
  /** السلسلة الحالية بالأيام (streak.ts) */
  streakDays: number;
  /** شارات مكسوبة فعلاً (dailyQuest.ts) */
  badgesEarned: number;
  /** تقارير ولي الأمر مشمولة في الباقة؟ بيتحفظ للتوثيق، والأرقام واحدة في الحالتين */
  guardianReportingInPlan: boolean;
  /** نتيجة الأسبوع اللي فات لو كان فيه خطة فيه، وإلا null */
  previousWeek: PreviousWeekResult | null;
}

export interface WeeklyChallengeInput {
  /** جلسات الخطة، أو null/undefined لو مفيش خطة أصلاً */
  sessions?: StudySession[] | null;
  /**
   * نتائج الاختبارات من غير الدرجة: النوع بيمنع قراءة `correct` هنا،
   * فالتحدي بيعدّ الاختبار «اتعمل» بس في كل الحالات.
   */
  quizResults?: Pick<QuizResult, 'lessonId' | 'total' | 'at' | 'attemptId'>[] | null;
  /** النهارده YYYY-MM-DD زي ما الشاشة المضيفة بتحسبه */
  today: string;
  /** أيام الراحة الأسبوعية (0=الأحد .. 6=السبت) */
  daysOff?: number[] | null;
  /** تقارير ولي الأمر مشمولة في باقة الطالب؟ (parentReports) */
  guardianReportingInPlan?: boolean;
}

const DAY_MS = 86_400_000;
const addDays = (iso: string, n: number): string =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const weekdayOf = (iso: string): number => new Date(`${iso}T00:00:00Z`).getUTCDay();

// سبت الأسبوع وتنسيق اليوم محليين هنا بنفس قاعدة printableWeek،
// عشان كارت النهارده الثابت ما يشدّش كود الأسبوع المطبوع الكسول معاه
const weekStartOf = (iso: string): string =>
  isIsoDate(iso) ? addDays(iso, -((weekdayOf(iso) + 1) % 7)) : '';

const formatDayAr = (iso: string, withYear = false): string =>
  isIsoDate(iso)
    ? new Date(`${iso}T00:00:00`).toLocaleDateString('ar-EG', {
        day: 'numeric',
        month: 'long',
        ...(withYear ? { year: 'numeric' as const } : {})
      })
    : iso || '';
const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

const cleanSessions = (sessions: WeeklyChallengeInput['sessions']): StudySession[] => {
  // تكرار الـid (بيانات بايظة) ما يعدّش الجلسة مرتين، زي بطاقة التقدم
  const seenIds = new Set<string>();
  return (Array.isArray(sessions) ? sessions : []).filter((s): s is StudySession => {
    if (!s || typeof s !== 'object') return false;
    if (typeof s.id === 'string' && s.id) {
      if (seenIds.has(s.id)) return false;
      seenIds.add(s.id);
    }
    return true;
  });
};

const cleanDaysOff = (daysOff: WeeklyChallengeInput['daysOff']): Set<number> =>
  new Set(
    (Array.isArray(daysOff) ? daysOff : []).filter(
      d => Number.isInteger(d) && d >= 0 && d <= 6
    )
  );

/** يوم إتمام الجلسة فعلياً، وللجلسات القديمة تاريخها المجدول */
const completionDay = (s: StudySession): string | null => {
  if (!s.isCompleted) return null;
  if (isIsoDate(s.completedAt)) return s.completedAt;
  return isIsoDate(s.date) ? s.date : null;
};

/** أيام محاولات اختبار صالحة للعدّ، بنفس قاعدة مهمة اليوم */
const validQuizDays = (results: WeeklyChallengeInput['quizResults']): string[] => {
  const days: string[] = [];
  // محاكاة واحدة بتتسجل نتيجة لكل درس بنفس attemptId: بتتعد اختبار واحد
  const seenAttempts = new Set<string>();
  (Array.isArray(results) ? results : []).forEach((r, index) => {
    if (!r || typeof r.lessonId !== 'string' || !r.lessonId.trim()) return;
    const total = Number(r.total);
    if (!Number.isFinite(total) || total <= 0) return;
    const day = typeof r.at === 'string' ? cairoTodayIso(r.at) : '';
    if (!day) return;
    const key = quizAttemptKey(r, index);
    if (seenAttempts.has(key)) return;
    seenAttempts.add(key);
    days.push(day);
  });
  return days;
};

export const weeklyLevelFor = (percent: number): WeeklyChallengeLevel => {
  const p = Number.isFinite(percent) ? percent : 0;
  if (p >= WEEKLY_LEVEL_THRESHOLDS.gold) return 'gold';
  if (p >= WEEKLY_LEVEL_THRESHOLDS.silver) return 'silver';
  if (p >= WEEKLY_LEVEL_THRESHOLDS.bronze) return 'bronze';
  return 'none';
};

const nextLevelFor = (
  level: WeeklyChallengeLevel
): WeeklyChallenge['nextLevel'] =>
  level === 'gold'
    ? null
    : level === 'silver'
      ? { level: 'gold', atPercent: WEEKLY_LEVEL_THRESHOLDS.gold }
      : level === 'bronze'
        ? { level: 'silver', atPercent: WEEKLY_LEVEL_THRESHOLDS.silver }
        : { level: 'bronze', atPercent: WEEKLY_LEVEL_THRESHOLDS.bronze };

interface WeekComputation {
  goals: WeeklyGoal[];
  percent: number;
  plannedSessions: number;
}

/**
 * أهداف أسبوع واحد وتقدمها. `countUntil` هو آخر يوم يتحسب فيه الإتمام:
 * النهارده للأسبوع الحالي (إتمام بتاريخ مستقبلي بيانات بايظة ما يتحسبش)،
 * وجمعة الأسبوع اللي فات لنتيجته (إتمام متأخر الأسبوع ده ما يرجّعش
 * نتيجة أسبوع خلص).
 */
const computeWeek = (
  sessions: StudySession[],
  quizDays: string[],
  weekStart: string,
  rest: Set<number>,
  countUntil: string
): WeekComputation => {
  const weekEnd = addDays(weekStart, 6);
  const inWeek = (day: string | null): day is string =>
    day !== null && day >= weekStart && day <= weekEnd && day <= countUntil;

  const scheduled = sessions.filter(s => isIsoDate(s.date) && s.date >= weekStart && s.date <= weekEnd);
  const plannedSessions = scheduled.length;
  if (plannedSessions === 0) return { goals: [], percent: 0, plannedSessions: 0 };

  const doneThisWeek = sessions.filter(s => inWeek(completionDay(s)));
  const reviewsDue = scheduled.filter(s => Boolean(s.spacedReviewOf)).length;
  // أيام مذاكرة مخططة: أيام فيها جلسات ومش أيام راحة
  const plannedStudyDays = new Set(
    scheduled.map(s => s.date).filter(day => !rest.has(weekdayOf(day)))
  ).size;
  const activeDays = new Set(doneThisWeek.map(s => completionDay(s) as string)).size;

  const goal = (
    kind: WeeklyGoalKind,
    rawCurrent: number,
    target: number,
    planned: number
  ): WeeklyGoal => {
    const current = Math.min(Math.max(0, rawCurrent), target);
    return {
      kind,
      current,
      target,
      remaining: target - current,
      percent: target > 0 ? Math.round((current / target) * 100) : 0,
      done: target > 0 && current >= target,
      planned,
      capped: target < planned
    };
  };

  const sessionsTarget = Math.min(plannedSessions, WEEKLY_SESSIONS_CAP);
  const goals: WeeklyGoal[] = [
    goal('sessions', doneThisWeek.length, sessionsTarget, plannedSessions)
  ];
  if (plannedStudyDays > 0) {
    goals.push(
      goal(
        'active-days',
        activeDays,
        Math.min(plannedStudyDays, WEEKLY_ACTIVE_DAYS_CAP),
        plannedStudyDays
      )
    );
  }
  // اختبار سريع لكل ٣ جلسات في الهدف، بسقف معلن وبحد أدنى واحد
  const quizzesTarget = Math.min(
    WEEKLY_QUIZZES_CAP,
    Math.max(1, Math.ceil(sessionsTarget / 3))
  );
  goals.push(
    goal('quizzes', quizDays.filter(day => inWeek(day)).length, quizzesTarget, quizzesTarget)
  );
  if (reviewsDue > 0) {
    goals.push(
      goal(
        'reviews',
        doneThisWeek.filter(s => Boolean(s.spacedReviewOf)).length,
        Math.min(reviewsDue, WEEKLY_REVIEWS_CAP),
        reviewsDue
      )
    );
  }

  const percent = Math.round(
    goals.reduce((sum, g) => sum + g.percent, 0) / goals.length
  );
  return { goals, percent, plannedSessions };
};

export const buildWeeklyChallenge = (input: WeeklyChallengeInput): WeeklyChallenge => {
  const today = isIsoDate(input?.today) ? input.today : '';
  const hasPlan = Array.isArray(input?.sessions);
  const sessions = cleanSessions(input?.sessions);
  const rest = cleanDaysOff(input?.daysOff);
  const quizDays = validQuizDays(input?.quizResults);
  const guardianReportingInPlan = Boolean(input?.guardianReportingInPlan);

  const weekStart = today ? weekStartOf(today) : '';
  const weekEnd = weekStart ? addDays(weekStart, 6) : '';

  const base: WeeklyChallenge = {
    status: 'no-plan',
    weekStart,
    weekEnd,
    goals: [],
    percent: 0,
    level: 'none',
    nextLevel: nextLevelFor('none'),
    completed: false,
    daysLeft: today && weekEnd ? daysBetween(today, weekEnd) + 1 : 0,
    isRestToday: today ? rest.has(weekdayOf(today)) : false,
    restDaysThisWeek: weekStart
      ? Array.from({ length: 7 }, (_, i) => weekdayOf(addDays(weekStart, i))).filter(d =>
          rest.has(d)
        ).length
      : 0,
    plannedSessions: 0,
    streakDays: today ? computeStreak(sessions, today, [...rest]).current : 0,
    badgesEarned: buildDailyQuest({
      sessions: hasPlan ? sessions : null,
      quizResults: Array.isArray(input?.quizResults) ? input.quizResults : null,
      today,
      daysOff: [...rest]
    }).earnedBadges.length,
    guardianReportingInPlan,
    previousWeek: null
  };

  if (!hasPlan || !today) return base;

  const current = computeWeek(sessions, quizDays, weekStart, rest, today);
  const level = weeklyLevelFor(current.percent);
  const completed =
    current.goals.length > 0 && current.goals.every(g => g.done);

  // الأسبوع اللي فات بيظهر بس لو كان فيه جلسات مخططة فيه فعلاً
  const prevStart = addDays(weekStart, -7);
  const prevEnd = addDays(weekStart, -1);
  const prev = computeWeek(sessions, quizDays, prevStart, rest, prevEnd);
  const prevSessionsGoal = prev.goals.find(g => g.kind === 'sessions');
  const previousWeek: PreviousWeekResult | null =
    prev.plannedSessions > 0 && prevSessionsGoal
      ? {
          weekStart: prevStart,
          weekEnd: prevEnd,
          percent: prev.percent,
          level: weeklyLevelFor(prev.percent),
          sessionsDone: prevSessionsGoal.current,
          sessionsTarget: prevSessionsGoal.target
        }
      : null;

  return {
    ...base,
    status:
      current.plannedSessions === 0 ? 'empty-week' : completed ? 'completed' : 'active',
    goals: current.goals,
    percent: current.percent,
    level,
    nextLevel: nextLevelFor(level),
    completed,
    plannedSessions: current.plannedSessions,
    previousWeek
  };
};

const LEVEL_LABEL: Record<WeeklyChallengeLevel, { ar: string; en: string }> = {
  none: { ar: 'لسه من غير مستوى', en: 'No level yet' },
  bronze: { ar: 'برونزي', en: 'Bronze' },
  silver: { ar: 'فضي', en: 'Silver' },
  gold: { ar: 'ذهبي', en: 'Gold' }
};

export const weeklyLevelLabel = (level: WeeklyChallengeLevel, isArabic: boolean): string =>
  isArabic ? LEVEL_LABEL[level].ar : LEVEL_LABEL[level].en;

const GOAL_LABEL: Record<WeeklyGoalKind, { ar: string; en: string }> = {
  sessions: { ar: 'جلسات مخلّصة', en: 'Sessions finished' },
  'active-days': { ar: 'أيام مذاكرة', en: 'Study days' },
  quizzes: { ar: 'اختبارات سريعة اتعملت', en: 'Quick quizzes taken' },
  reviews: { ar: 'مراجعات سريعة مخلّصة', en: 'Quick reviews finished' }
};

export const weeklyGoalLabel = (kind: WeeklyGoalKind, isArabic: boolean): string =>
  isArabic ? GOAL_LABEL[kind].ar : GOAL_LABEL[kind].en;

/** «من ٢٠ ديسمبر لـ٢٦ ديسمبر» وبالسنة لو الأسبوع بيعدّي حدود سنة */
const weekRangeAr = (challenge: WeeklyChallenge): string => {
  if (!challenge.weekStart || !challenge.weekEnd) return '';
  const withYear = challenge.weekStart.slice(0, 4) !== challenge.weekEnd.slice(0, 4);
  return `من ${formatDayAr(challenge.weekStart, withYear)} لـ${formatDayAr(challenge.weekEnd, withYear)}`;
};

/**
 * نص المشاركة: أرقام إتمام بس، من غير أي درجة اختبار في أي حالة.
 * الحالة الفاضية نصها صريح إن مفيش حاجة تتشارك، والواجهة ما بتعرضش
 * أزرار مشاركة وقتها أصلاً.
 */
export const weeklyChallengeShareText = (
  challenge: WeeklyChallenge,
  isArabic: boolean
): string => {
  if (!challenge || challenge.goals.length === 0) {
    const head = isArabic ? 'تحدي الأسبوع' : 'Weekly challenge';
    const body =
      challenge?.status === 'no-plan'
        ? isArabic
          ? 'لسه مفيش خطة مذاكرة، فمفيش تحدي يتشارك دلوقتي.'
          : 'No study plan yet, so there is no challenge to share.'
        : isArabic
          ? 'مفيش جلسات في خطتي الأسبوع ده، فمفيش تحدي يتشارك دلوقتي.'
          : 'No sessions in my plan this week, so there is no challenge to share.';
    return `${head}\n${body}`;
  }
  const range = isArabic
    ? weekRangeAr(challenge)
    : challenge.weekStart
      ? `${challenge.weekStart} to ${challenge.weekEnd}`
      : '';
  const lines = [
    isArabic
      ? `تحدي الأسبوع${range ? ` (${range})` : ''}`
      : `Weekly challenge${range ? ` (${range})` : ''}`,
    isArabic
      ? `المستوى: ${weeklyLevelLabel(challenge.level, true)} · ${challenge.percent}٪ من أهداف الأسبوع`
      : `Level: ${weeklyLevelLabel(challenge.level, false)} · ${challenge.percent}% of the week goals`
  ];
  for (const goal of challenge.goals) {
    lines.push(
      `${weeklyGoalLabel(goal.kind, isArabic)}: ${goal.current} ${isArabic ? 'من' : 'of'} ${goal.target}`
    );
  }
  if (challenge.streakDays > 0) {
    lines.push(
      isArabic
        ? `سلسلة المذاكرة: ${challenge.streakDays === 1 ? 'يوم واحد' : challenge.streakDays === 2 ? 'يومين' : `${challenge.streakDays} ${challenge.streakDays <= 10 ? 'أيام' : 'يوم'}`}`
        : `Study streak: ${challenge.streakDays} day${challenge.streakDays === 1 ? '' : 's'}`
    );
  }
  lines.push(isArabic ? 'مخطط الدراسة الذكي SSP' : 'Smart Study Planner SSP');
  return lines.join('\n');
};
