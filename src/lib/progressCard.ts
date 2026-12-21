/**
 * بطاقة التقدم القابلة للمشاركة — منطق نقي (بيتختبر بـ node --test).
 * =================================================================
 * ملخص أسبوعي من بيانات حقيقية بس: جلسات الأسبوع (السبت للجمعة، نفس
 * أسبوع printableWeek)، دقايق الجلسات اللي خلصت فيه، السلسلة الحالية،
 * الشارات المكسوبة (dailyQuest)، المواد اللي حصل فيها إتمام، والعد
 * التنازلي للامتحان لو تاريخه صالح ولسه جاي.
 *
 * قاعدة ولي الأمر (نفس lessonWeakness): نتيجة الاختبارات بتروح لولي
 * الأمر لو تقاريره مشمولة في باقة الطالب، وإلا للطالب نفسه. فالبطاقة
 * اللي بيولّدها الطالب ممنوع تشيل درجات أو نسب ضعف لما تقارير ولي
 * الأمر في باقته، والبطاقة اللي بيولّدها ولي الأمر تشيل بس اللي هو
 * شايفه أصلاً في لوحته. المدرس مش طرف هنا: مراجعة وإضافة أسئلة بس.
 *
 * مفيش تقدم = حالة فاضية صريحة، من غير أرقام مخترعة ولا أزرار مشاركة.
 */
import type { QuizResult, StudySession } from '../types/index.ts';
import { buildDailyQuest } from './dailyQuest.ts';
import { cairoTodayIso, daysToExam, isIsoDate } from './examCountdown.ts';
import { formatMinutes, subjectOf } from './parentReport.ts';
import { formatDayAr, formatDayArWithYear, weekStartOf } from './printableWeek.ts';
import { computeStreak } from './streak.ts';
import { quizAttemptKey } from './quizHistory.ts';

export type ProgressCardAudience = 'student' | 'guardian';
export type ProgressCardStatus = 'ready' | 'empty' | 'no-plan';

export interface ProgressCardInput {
  /** جلسات الخطة، أو null/undefined لو مفيش خطة أصلاً */
  sessions?: StudySession[] | null;
  quizResults?: QuizResult[] | null;
  /** النهارده YYYY-MM-DD زي ما الشاشة المضيفة بتحسبه */
  today: string;
  /** أيام الراحة الأسبوعية (0=الأحد .. 6=السبت) */
  daysOff?: number[] | null;
  /** تاريخ الامتحان YYYY-MM-DD لو معروف */
  examDate?: string | null;
  /** مين اللي بيولّد البطاقة: الطالب نفسه ولا ولي أمره */
  audience: ProgressCardAudience;
  /** تقارير ولي الأمر مشمولة في باقة الطالب؟ (parentReports) */
  guardianReportingInPlan: boolean;
  studentName?: string;
  stageLabel?: string;
}

export interface ProgressCardQuiz {
  count: number;
  correct: number;
  total: number;
  percent: number;
}

export interface ProgressCard {
  status: ProgressCardStatus;
  audience: ProgressCardAudience;
  /** الدرجات مسموح تظهر في البطاقة دي؟ (قاعدة ولي الأمر فوق) */
  scoresIncluded: boolean;
  studentName: string;
  stageLabel: string;
  /** سبت الأسبوع وجمعته، وفاضيين لو «النهارده» نفسه بايظ */
  weekStart: string;
  weekEnd: string;
  /** جلسات متجدولة في الأسبوع ده، ومنها اللي خلص */
  weekTotal: number;
  weekDone: number;
  /** دقايق جلسات الأسبوع اللي خلصت (نفس أساس تقرير ولي الأمر) */
  minutesStudied: number;
  /** السلسلة الحالية بالأيام */
  streakDays: number;
  /** شارات مكسوبة فعلاً وأسماؤها */
  badgesEarned: number;
  badgeLabelsAr: string[];
  badgeLabelsEn: string[];
  /** مواد حصل فيها إتمام جلسة واحدة على الأقل الأسبوع ده */
  subjectsProgressed: string[];
  /** أيام لحد الامتحان، أو null لو التاريخ بايظ أو عدّى */
  examDaysLeft: number | null;
  /** ملخص اختبارات الأسبوع، أو null لو ممنوع أو مفيش اختبارات */
  quizzes: ProgressCardQuiz | null;
}

const DAY_MS = 86_400_000;
const addDays = (iso: string, n: number): string =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/** دقايق جلسة واحدة: البايظ صفر، والأطول من يوم كامل بيانات بايظة */
const cleanMinutes = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(24 * 60, Math.max(0, Math.round(n))) : 0;
};

// نص آمن للعرض والمشاركة: سطر واحد من غير حروف تحكم أو بايدي،
// فاسم أو مادة بايظة ما تزقّش سطر درجة مزيف في نص المشاركة
const cleanText = (value: unknown): string =>
  typeof value === 'string'
    ? [...value.replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069\u2028\u2029\uFEFF]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()].slice(0, 80).join('')
    : '';

export const buildProgressCard = (input: ProgressCardInput): ProgressCard => {
  const audience: ProgressCardAudience = input?.audience === 'guardian' ? 'guardian' : 'student';
  const guardianInPlan = Boolean(input?.guardianReportingInPlan);
  // الدرجات لولي الأمر لو مشمول في الباقة، وإلا للطالب. أي تركيبة تانية
  // (طالب وباقة فيها ولي أمر، أو ولي أمر وباقة ما تشملوش) ممنوع تظهر.
  const scoresIncluded = guardianInPlan ? audience === 'guardian' : audience === 'student';

  const today = isIsoDate(input?.today) ? input.today : '';
  const weekStart = today ? weekStartOf(today) : '';
  const weekEnd = weekStart ? addDays(weekStart, 6) : '';
  const hasPlan = Array.isArray(input?.sessions);
  const sessions = (hasPlan ? input.sessions! : []).filter(
    (s): s is StudySession => Boolean(s) && typeof s === 'object'
  );
  const daysOff = Array.isArray(input?.daysOff) ? input.daysOff : [];

  // تكرار الـid (بيانات بايظة) ما يعدّش الجلسة مرتين، زي الأسبوع المطبوع
  const seenIds = new Set<string>();
  const weekSessions = sessions.filter(s => {
    if (!weekStart || !isIsoDate(s.date) || s.date < weekStart || s.date > weekEnd) return false;
    if (typeof s.id === 'string' && s.id) {
      if (seenIds.has(s.id)) return false;
      seenIds.add(s.id);
    }
    return true;
  });
  const weekDoneSessions = weekSessions.filter(s => Boolean(s.isCompleted));
  const minutesStudied = weekDoneSessions.reduce((sum, s) => sum + cleanMinutes(s.durationMinutes), 0);

  const subjects: string[] = [];
  for (const s of weekDoneSessions) {
    const name = cleanText(s.subjectNameAr) || subjectOf(s, true).name;
    if (name && name !== 'من غير مادة' && !subjects.includes(name)) subjects.push(name);
  }

  const streakDays = today ? computeStreak(sessions, today, daysOff).current : 0;
  const quest = buildDailyQuest({
    sessions: hasPlan ? sessions : null,
    quizResults: Array.isArray(input?.quizResults) ? input.quizResults : null,
    today,
    daysOff
  });

  const examLeft = today && isIsoDate(input?.examDate) ? daysToExam(today, input.examDate) : null;

  let quizzes: ProgressCardQuiz | null = null;
  if (scoresIncluded && weekStart) {
    let count = 0;
    let correct = 0;
    let total = 0;
    const seenAttempts = new Set<string>();
    (Array.isArray(input?.quizResults) ? input.quizResults : []).forEach((q, index) => {
      if (!q || typeof q !== 'object') return;
      const day = typeof q.at === 'string' ? cairoTodayIso(q.at) : '';
      if (!day || day < weekStart || day > weekEnd) return;
      const qTotal = Number(q.total);
      const qCorrect = Number(q.correct);
      if (!Number.isFinite(qTotal) || qTotal <= 0 || !Number.isFinite(qCorrect)) return;
      // الأسئلة بتتجمع من كل دروس المحاولة، والعدّ محاولة واحدة
      const key = quizAttemptKey(q, index);
      if (!seenAttempts.has(key)) {
        seenAttempts.add(key);
        count += 1;
      }
      total += Math.floor(qTotal);
      correct += Math.min(Math.floor(qTotal), Math.max(0, Math.floor(qCorrect)));
    });
    if (count > 0 && total > 0) {
      quizzes = { count, correct, total, percent: Math.round((correct / total) * 100) };
    }
  }

  return {
    status: !hasPlan ? 'no-plan' : weekDoneSessions.length === 0 ? 'empty' : 'ready',
    audience,
    scoresIncluded,
    studentName: cleanText(input?.studentName),
    stageLabel: cleanText(input?.stageLabel),
    weekStart,
    weekEnd,
    weekTotal: weekSessions.length,
    weekDone: weekDoneSessions.length,
    minutesStudied,
    streakDays,
    badgesEarned: quest.earnedBadges.length,
    badgeLabelsAr: quest.earnedBadges.map(b => b.labelAr),
    badgeLabelsEn: quest.earnedBadges.map(b => b.labelEn),
    subjectsProgressed: subjects.slice(0, 6),
    examDaysLeft: examLeft !== null && examLeft >= 0 ? examLeft : null,
    quizzes
  };
};

/** «من ٢٠ ديسمبر لـ٢٦ ديسمبر» وبالسنة لو الأسبوع بيعدّي حدود سنة */
const weekRangeAr = (card: ProgressCard): string => {
  if (!card.weekStart || !card.weekEnd) return '';
  const fmt = card.weekStart.slice(0, 4) !== card.weekEnd.slice(0, 4)
    ? formatDayArWithYear
    : formatDayAr;
  return `من ${fmt(card.weekStart)} لـ${fmt(card.weekEnd)}`;
};

const daysPhraseAr = (n: number): string =>
  n === 1 ? 'يوم واحد' : n === 2 ? 'يومين' : n <= 10 ? `${n} أيام` : `${n} يوم`;

export interface ProgressCardLine {
  label: string;
  value: string;
}

/**
 * سطور البطاقة (تسمية وقيمة) للصورة والمعاينة على الشاشة.
 * سطر بيظهر بس لو وراه رقم حقيقي، فالبطاقة الفاضية سطورها فاضية.
 */
export const progressCardLines = (card: ProgressCard, isArabic: boolean): ProgressCardLine[] => {
  if (!card || card.status !== 'ready') return [];
  const lines: ProgressCardLine[] = [
    {
      label: isArabic ? 'جلسات الأسبوع' : 'Sessions this week',
      value: isArabic
        ? `خلص ${card.weekDone} من ${card.weekTotal}`
        : `${card.weekDone} of ${card.weekTotal} done`
    },
    {
      label: isArabic ? 'وقت المذاكرة' : 'Study time',
      value: formatMinutes(card.minutesStudied, isArabic)
    }
  ];
  if (card.streakDays > 0) {
    lines.push({
      label: isArabic ? 'سلسلة المذاكرة' : 'Study streak',
      value: isArabic ? daysPhraseAr(card.streakDays) : `${card.streakDays} day${card.streakDays === 1 ? '' : 's'}`
    });
  }
  if (card.badgesEarned > 0) {
    lines.push({
      label: isArabic ? 'شارات مكسوبة' : 'Badges earned',
      value: String(card.badgesEarned)
    });
  }
  if (card.subjectsProgressed.length > 0) {
    lines.push({
      label: isArabic ? 'مواد تقدم فيها' : 'Subjects progressed',
      value: card.subjectsProgressed.join(isArabic ? '، ' : ', ')
    });
  }
  if (card.quizzes) {
    lines.push({
      label: isArabic ? 'اختبارات الأسبوع' : 'Quizzes this week',
      value: isArabic
        ? `${card.quizzes.correct} صح من ${card.quizzes.total} (${card.quizzes.percent}٪)`
        : `${card.quizzes.correct} correct of ${card.quizzes.total} (${card.quizzes.percent}%)`
    });
  }
  if (card.examDaysLeft !== null) {
    lines.push({
      label: isArabic ? 'الامتحان' : 'Exam',
      value: card.examDaysLeft === 0
        ? isArabic ? 'النهارده' : 'today'
        : isArabic
          ? `فاضل ${daysPhraseAr(card.examDaysLeft)}`
          : `${card.examDaysLeft} day${card.examDaysLeft === 1 ? '' : 's'} left`
    });
  }
  return lines;
};

/** نص المشاركة: نفس أرقام البطاقة، من غير أي رقم مش فيها */
export const progressCardShareText = (card: ProgressCard, isArabic: boolean): string => {
  const who = [cleanText(card?.studentName), cleanText(card?.stageLabel)].filter(Boolean).join(' · ');
  if (!card || card.status !== 'ready') {
    const head = isArabic ? 'تقدم الأسبوع' : 'Weekly progress';
    const body = card?.status === 'no-plan'
      ? isArabic
        ? 'لسه مفيش خطة مذاكرة، فمفيش تقدم يتشارك دلوقتي.'
        : 'No study plan yet, so there is no progress to share.'
      : isArabic
        ? 'لسه مفيش جلسات خلصت الأسبوع ده، فمفيش تقدم يتشارك دلوقتي.'
        : 'No sessions finished this week yet, so there is no progress to share.';
    return [head, who, body].filter(Boolean).join('\n');
  }
  const range = isArabic
    ? weekRangeAr(card)
    : card.weekStart
      ? `${card.weekStart} to ${card.weekEnd}`
      : '';
  const lines = [
    isArabic ? `تقدم الأسبوع${range ? ` (${range})` : ''}` : `Weekly progress${range ? ` (${range})` : ''}`
  ];
  if (who) lines.push(who);
  for (const line of progressCardLines(card, isArabic)) {
    lines.push(`${line.label}: ${line.value}`);
  }
  lines.push(isArabic ? 'مخطط الدراسة الذكي SSP' : 'Smart Study Planner SSP');
  return lines.join('\n');
};
