/**
 * مهمة اليوم والشارات: حلقة هدف يومي هادية من بيانات الطالب الحقيقية.
 * =====================================================================
 * مفيش عدّادات جديدة ولا حقول Firestore جديدة: كل حاجة بتتشتق وقت العرض
 * من اللي متسجل أصلاً، جلسات الخطة (`isCompleted` و`completedAt`) ونتائج
 * اختبارات الدروس (`quizResults`) وسلسلة الأيام (`streak.ts`).
 *
 * قواعد ثابتة:
 * - المهمة بتتختار بشكل حتمي من تاريخ النهارده ومن اللي متجدول النهارده
 *   فعلاً، فهي ثابتة طول اليوم ومش بتتغير لما الطالب يخلّص حاجة.
 *   مفيش جلسات النهارده = مفيش مهمة، وحالة فاضية صريحة بدل مهمة مخترعة.
 * - الاختبار بيتحسب «اتعمل» بس. درجة الاختبار ونسب الضعف مش بتتقرا هنا
 *   أصلاً (نوع المدخل ما فيهوش `correct`)، فالمهمة والشارات مستحيل
 *   تسرّب نتيجة للطالب لما تقارير ولي الأمر مشمولة في باقته، وده نفس
 *   الشكل بالظبط لما مش مشمولة. النتيجة بتفضل على قاعدة `lessonWeakness`.
 * - الشارات من إنجازات قابلة للتحقق من البيانات الحالية بس. مفيش شارة
 *   تركيز ولا إنقاذ، لأن مفيش تسجيل دائم لهم في مستند الطالب.
 * - «النهارده» سلسلة YYYY-MM-DD زي ما لوحة الطالب بتحسبها وتمررها
 *   للسلسلة. يوم نتيجة الاختبار بيتحسب بتوقيت القاهرة من لحظة الإنهاء.
 *
 * Pure module, unit-tested with node --test.
 */
import type { QuizResult, StudySession } from '../types/index.ts';
import { cairoTodayIso, isIsoDate } from './examCountdown.ts';
import { computeStreak, studyActivityDays } from './streak.ts';
import { quizAttemptKey } from './quizHistory.ts';

export type DailyQuestKind = 'sessions' | 'review' | 'quiz';
export type DailyQuestStatus = 'active' | 'completed' | 'rest' | 'empty-day' | 'no-plan';

export interface DailyQuest {
  status: DailyQuestStatus;
  /** نوع المهمة، أو null في الحالات الفاضية */
  kind: DailyQuestKind | null;
  /** اللي اتعمل فعلاً النهارده، محصور في الهدف */
  current: number;
  target: number;
  remaining: number;
  /** نسبة التقدم 0 لحد 100 */
  percent: number;
  completed: boolean;
  /** جلسات متجدولة النهارده في الخطة */
  scheduledToday: number;
  /** مراجعات متباعدة متجدولة النهارده */
  reviewsDueToday: number;
}

export type BadgeId =
  | 'first-session'
  | 'sessions-25'
  | 'streak-3'
  | 'streak-7'
  | 'streak-14'
  | 'streak-30'
  | 'first-quiz'
  | 'quiz-10'
  | 'first-review';

export interface Badge {
  id: BadgeId;
  labelAr: string;
  labelEn: string;
  /** إزاي بتتكسب، بأرقام إنجاز بس ومن غير أي درجة اختبار */
  hintAr: string;
  hintEn: string;
  earned: boolean;
  /** التقدم الحالي محصور في الهدف */
  current: number;
  target: number;
}

export interface DailyQuestResult {
  quest: DailyQuest;
  badges: Badge[];
  earnedBadges: Badge[];
  /** أقرب شارة لسه ما اتكسبتش، أو null لو الكل اتكسب */
  nextBadge: Badge | null;
  /** أطول سلسلة أيام نشاط وصلها الطالب، بأيام الراحة محايدة */
  longestStreak: number;
  completedSessions: number;
  completedReviews: number;
  /** اختبارات صالحة اتعملت، عدّ بس ومن غير درجات */
  quizzesTaken: number;
}

export interface DailyQuestInput {
  /** جلسات الخطة، أو null/undefined لو مفيش خطة أصلاً */
  sessions?: StudySession[] | null;
  /**
   * نتائج الاختبارات من غير الدرجة: النوع بيمنع قراءة `correct` هنا،
   * فمفيش طريق لعرض نسبة ضعف على الطالب من الكارت ده.
   */
  quizResults?: Pick<QuizResult, 'lessonId' | 'total' | 'at' | 'attemptId'>[] | null;
  today: string;
  /** أيام الراحة الأسبوعية (0=الأحد .. 6=السبت) */
  daysOff?: number[] | null;
}

const DAY_MS = 86_400_000;
const weekdayOf = (iso: string): number => new Date(`${iso}T00:00:00Z`).getUTCDay();
const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

const cleanSessions = (sessions: DailyQuestInput['sessions']): StudySession[] =>
  (Array.isArray(sessions) ? sessions : []).filter(
    (s): s is StudySession => Boolean(s) && typeof s === 'object'
  );

/** يوم إتمام الجلسة فعلياً، وللجلسات القديمة تاريخها المجدول */
const completionDay = (s: StudySession): string | null => {
  if (!s.isCompleted) return null;
  if (isIsoDate(s.completedAt)) return s.completedAt;
  return isIsoDate(s.date) ? s.date : null;
};

/** محاولة اختبار صالحة للعدّ: درس معروف وأسئلة حقيقية ووقت صالح */
const validQuizDays = (results: DailyQuestInput['quizResults']): string[] => {
  const days: string[] = [];
  // محاكاة واحدة بتتسجل نتيجة لكل درس بنفس attemptId: بتتعد اختبار
  // واحد هنا، وإلا شارة «١٠ اختبارات» تتكسب من محاكاة واحدة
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

/**
 * أطول سلسلة أيام نشاط في تاريخ الطالب. أيام الراحة محايدة زي السلسلة
 * الحالية، ويوم فايت واحد ممكن التجميد يغطيه مرة واحدة في السلسلة لو
 * قبلها ٣ أيام نشاط على الأقل، بنفس قاعدة `computeStreak`.
 */
export const longestStreakDays = (
  sessions: StudySession[] | null | undefined,
  daysOff: number[] | null | undefined = []
): number => {
  const active = [...studyActivityDays(cleanSessions(sessions))].sort();
  if (active.length === 0) return 0;
  const rest = new Set(
    (Array.isArray(daysOff) ? daysOff : []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6)
  );
  let best = 1;
  let run = 1;
  let freezeUsed = false;
  for (let i = 1; i < active.length; i++) {
    const gap = daysBetween(active[i - 1], active[i]);
    if (gap <= 1) {
      run += 1;
    } else {
      // الأيام اللي بين يومي نشاط: الراحة محايدة، والفايت بيتحسب
      // حسابيًا مش بلفة يوم يوم: فجوة آلاف السنين من بيانات بايظة
      // كانت بتجمّد الشاشة ثواني
      const between = gap - 1;
      const fullWeeks = Math.floor(between / 7);
      let restDays = fullWeeks * rest.size;
      const firstWeekday = weekdayOf(active[i - 1]);
      for (let d = 1; d <= between % 7; d++) {
        if (rest.has((firstWeekday + d) % 7)) restDays += 1;
      }
      const missed = between - restDays;
      if (missed === 0) {
        run += 1;
      } else if (missed === 1 && run >= 3 && !freezeUsed) {
        freezeUsed = true;
        run += 1;
      } else {
        run = 1;
        freezeUsed = false;
      }
    }
    if (run > best) best = run;
  }
  return best;
};

/** اختيار حتمي ثابت طول اليوم من التاريخ نفسه، من غير عشوائية */
const pickKind = (today: string, eligible: DailyQuestKind[]): DailyQuestKind => {
  let hash = 0;
  for (const ch of today) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return eligible[hash % eligible.length];
};

const BADGE_DEFS: {
  id: BadgeId;
  labelAr: string;
  labelEn: string;
  hintAr: string;
  hintEn: string;
  target: number;
  value: (stats: { sessions: number; streak: number; quizzes: number; reviews: number }) => number;
}[] = [
  {
    id: 'first-session',
    labelAr: 'أول جلسة',
    labelEn: 'First session',
    hintAr: 'خلّص أول جلسة في خطتك',
    hintEn: 'Finish your first planned session',
    target: 1,
    value: s => s.sessions
  },
  {
    id: 'sessions-25',
    labelAr: '٢٥ جلسة',
    labelEn: '25 sessions',
    hintAr: 'خلّص ٢٥ جلسة في خطتك',
    hintEn: 'Finish 25 planned sessions',
    target: 25,
    value: s => s.sessions
  },
  {
    id: 'streak-3',
    labelAr: 'سلسلة ٣ أيام',
    labelEn: '3-day streak',
    hintAr: 'ذاكر ٣ أيام في سلسلة واحدة',
    hintEn: 'Study on 3 days in one streak',
    target: 3,
    value: s => s.streak
  },
  {
    id: 'streak-7',
    labelAr: 'سلسلة أسبوع',
    labelEn: 'Week streak',
    hintAr: 'ذاكر ٧ أيام في سلسلة واحدة',
    hintEn: 'Study on 7 days in one streak',
    target: 7,
    value: s => s.streak
  },
  {
    id: 'streak-14',
    labelAr: 'سلسلة أسبوعين',
    labelEn: 'Two-week streak',
    hintAr: 'ذاكر ١٤ يوم في سلسلة واحدة',
    hintEn: 'Study on 14 days in one streak',
    target: 14,
    value: s => s.streak
  },
  {
    id: 'streak-30',
    labelAr: 'سلسلة شهر',
    labelEn: 'Month streak',
    hintAr: 'ذاكر ٣٠ يوم في سلسلة واحدة',
    hintEn: 'Study on 30 days in one streak',
    target: 30,
    value: s => s.streak
  },
  {
    id: 'first-quiz',
    labelAr: 'أول اختبار',
    labelEn: 'First quiz',
    hintAr: 'اعمل أول اختبار سريع لدرس',
    hintEn: 'Take your first quick lesson quiz',
    target: 1,
    value: s => s.quizzes
  },
  {
    id: 'quiz-10',
    labelAr: '١٠ اختبارات',
    labelEn: '10 quizzes',
    hintAr: 'اعمل ١٠ اختبارات سريعة للدروس',
    hintEn: 'Take 10 quick lesson quizzes',
    target: 10,
    value: s => s.quizzes
  },
  {
    id: 'first-review',
    labelAr: 'أول مراجعة سريعة',
    labelEn: 'First quick review',
    hintAr: 'خلّص أول مراجعة متباعدة في خطتك',
    hintEn: 'Finish your first spaced review',
    target: 1,
    value: s => s.reviews
  }
];

export const buildDailyQuest = (input: DailyQuestInput): DailyQuestResult => {
  const today = isIsoDate(input?.today) ? input.today : '';
  const hasPlan = Array.isArray(input?.sessions);
  const sessions = cleanSessions(input?.sessions);
  const daysOff = Array.isArray(input?.daysOff) ? input.daysOff : [];
  const quizDays = validQuizDays(input?.quizResults);

  const completedSessions = sessions.filter(s => s.isCompleted).length;
  const completedReviews = sessions.filter(s => s.isCompleted && Boolean(s.spacedReviewOf)).length;
  // السلسلة الحالية ممكن تكون أطول من أطول سلسلة تاريخية لو التجميد
  // غطّى يوم في النص، فبناخد الأكبر عشان الشارة ما تناقضش كارت الأسبوع
  const longestStreak = Math.max(
    longestStreakDays(sessions, daysOff),
    today ? computeStreak(sessions, today, daysOff).current : 0
  );

  const stats = {
    sessions: completedSessions,
    streak: longestStreak,
    quizzes: quizDays.length,
    reviews: completedReviews
  };
  const badges: Badge[] = BADGE_DEFS.map(def => {
    const raw = Math.max(0, Math.floor(def.value(stats)) || 0);
    return {
      id: def.id,
      labelAr: def.labelAr,
      labelEn: def.labelEn,
      hintAr: def.hintAr,
      hintEn: def.hintEn,
      earned: raw >= def.target,
      current: Math.min(raw, def.target),
      target: def.target
    };
  });
  const earnedBadges = badges.filter(b => b.earned);
  const nextBadge =
    badges
      .filter(b => !b.earned)
      .sort((a, b) => b.current / b.target - a.current / a.target)[0] ?? null;

  const scheduled = today ? sessions.filter(s => s.date === today) : [];
  const reviewsDueToday = scheduled.filter(s => Boolean(s.spacedReviewOf)).length;
  const emptyQuest = (status: DailyQuestStatus): DailyQuest => ({
    status,
    kind: null,
    current: 0,
    target: 0,
    remaining: 0,
    percent: 0,
    completed: false,
    scheduledToday: scheduled.length,
    reviewsDueToday
  });

  let quest: DailyQuest;
  if (!hasPlan || !today) {
    quest = emptyQuest('no-plan');
  } else if (scheduled.length === 0) {
    const rest = new Set(
      daysOff.filter(d => Number.isInteger(d) && d >= 0 && d <= 6)
    );
    quest = emptyQuest(rest.has(weekdayOf(today)) ? 'rest' : 'empty-day');
  } else {
    // الأهلية من المتجدول النهارده بس، فالمهمة ثابتة مهما خلّص الطالب.
    // الاختبار متاح بعد أي جلسة مخلّصة من شاشة النهارده، فهو هدف حقيقي
    // طول ما فيه جلسة النهارده، وبيتحسب بالإتمام بس مش بالنتيجة.
    const eligible: DailyQuestKind[] = ['sessions'];
    if (reviewsDueToday > 0) eligible.push('review');
    eligible.push('quiz');
    const kind = pickKind(today, eligible);

    const doneToday = sessions.filter(s => completionDay(s) === today);
    const rawCurrent =
      kind === 'sessions'
        ? doneToday.length
        : kind === 'review'
          ? doneToday.filter(s => Boolean(s.spacedReviewOf)).length
          : quizDays.filter(day => day === today).length;
    const target =
      kind === 'sessions'
        ? Math.min(2, scheduled.length)
        : kind === 'review'
          ? Math.min(2, reviewsDueToday)
          : 1;
    const current = Math.min(rawCurrent, target);
    const completed = current >= target;
    quest = {
      status: completed ? 'completed' : 'active',
      kind,
      current,
      target,
      remaining: target - current,
      percent: target > 0 ? Math.round((current / target) * 100) : 0,
      completed,
      scheduledToday: scheduled.length,
      reviewsDueToday
    };
  }

  return {
    quest,
    badges,
    earnedBadges,
    nextBadge,
    longestStreak,
    completedSessions,
    completedReviews,
    quizzesTaken: quizDays.length
  };
};
