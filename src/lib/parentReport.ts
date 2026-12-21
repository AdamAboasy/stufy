/**
 * تقارير ولي الأمر — منطق نقي بيتختبر (مفيش Firebase ولا DOM).
 * ============================================================
 * القاعدة اللي ماشي عليها: مبنعرضش رقم مالوش أصل في البيانات.
 *
 * اللي بيتسجل فعلاً في التطبيق دلوقتي:
 *  - `generatedPlan.sessions[]`: كل جلسة ليها تاريخ ومدة وحالة إنجاز. ده أساس
 *    وقت المذاكرة والجلسات المكتملة والفايتة.
 *  - `quizResults[]`: نتيجة كل اختبار درس (صح/إجمالي) — بيتسجل من النسخة دي.
 *    الحسابات القديمة عندها المصفوفة فاضية، فالتقرير بيقول «مفيش» مش صفر مضلّل.
 *
 * اللي مش متسجل ومش بنعرضه: دقة إجابة سؤال بسؤال، وقت مذاكرة حقيقي بالثانية،
 * درجات «إتقان» لكل درس. الحقول دي موجودة في النوع من زمان ومحدش بيكتبها.
 */
import type { GeneratedPlan, QuizResult, Student, StudySession } from '../types/index.ts';
import { countQuizAttempts } from './quizHistory.ts';

export type ReportPeriod = 'day' | 'week' | 'month';

export const PERIOD_DAYS: Record<ReportPeriod, number> = { day: 1, week: 7, month: 30 };

export const PERIOD_LABEL: Record<ReportPeriod, { ar: string; en: string }> = {
  day: { ar: 'تقرير اليوم', en: 'Today' },
  week: { ar: 'آخر ٧ أيام', en: 'Last 7 days' },
  month: { ar: 'آخر ٣٠ يوم', en: 'Last 30 days' }
};

const toIso = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const addDays = (iso: string, delta: number): string => {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + delta);
  return toIso(d);
};

/** مدى الفترة شامل الطرفين، بينتهي النهاردة */
export const periodRange = (period: ReportPeriod, today: string): { from: string; to: string } => ({
  from: addDays(today, -(PERIOD_DAYS[period] - 1)),
  to: today
});

/** كل أيام الفترة بالترتيب من الأقدم للأحدث */
export const daysIn = (from: string, to: string): string[] => {
  const out: string[] = [];
  let cursor = from;
  // سقف أمان: مستحيل نتجاوز ٤٠٠ يوم مهما حصل في البيانات
  for (let i = 0; i < 400 && cursor <= to; i++) {
    out.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return out;
};

export interface SubjectSlice {
  key: string;
  name: string;
  sessions: number;
  done: number;
  minutes: number;
}

export interface DaySlice {
  date: string;
  sessions: number;
  done: number;
  minutes: number;
}

export interface PeriodReport {
  period: ReportPeriod;
  from: string;
  to: string;
  /** جلسات مجدولة في الفترة */
  sessions: number;
  /** منها اللي الطالب علّمه خلص */
  done: number;
  /** فاتت من غير إنجاز (تاريخها قبل النهاردة) */
  missed: number;
  /** دقايق المذاكرة المسجّلة (جلسات مكتملة بس) */
  minutes: number;
  /** أيام فيها مذاكرة فعلية */
  activeDays: number;
  bySubject: SubjectSlice[];
  byDay: DaySlice[];
  /** اختبارات الدروس في الفترة — null لو مفيش أي اختبار متسجل */
  quizzes: { count: number; correct: number; total: number; percent: number } | null;
}

/**
 * مفتاح المادة لجلسة. الخطط الجديدة فيها `subjectId`، والقديمة لأ —
 * فبنرجع لبادئة العنوان (المُخطِّط نفسه بيكتبها `اسم المادة، الباب...`).
 */
export const subjectOf = (
  session: StudySession,
  isArabic: boolean
): { key: string; name: string } => {
  if (session.subjectId) {
    return { key: session.subjectId, name: session.subjectNameAr || session.subjectId };
  }
  const title = (isArabic ? session.titleAr || session.title : session.title || session.titleAr) || '';
  const sep = isArabic ? '،' : '—';
  const at = title.indexOf(sep);
  const prefix = at > 0 ? title.slice(0, at).trim() : '';
  return prefix
    ? { key: `name:${prefix}`, name: prefix }
    : { key: 'other', name: isArabic ? 'من غير مادة' : 'No subject' };
};

const inRange = (date: string, from: string, to: string): boolean => !!date && date >= from && date <= to;

/**
 * يوم نتيجة الاختبار بتوقيت الطالب المحلي. النتيجة بتتسجل ISO بـUTC،
 * فقصّ أول ١٠ حروف كان بيحسب اختبار ١٢:٣٠ بعد نص الليل في القاهرة
 * على امبارح في تقرير ولي الأمر (نفس قاعدة earlyWarning).
 */
const quizLocalDay = (at: string | undefined): string => {
  if (!at) return '';
  if (!at.includes('T')) return at.slice(0, 10);
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? at.slice(0, 10) : toIso(d);
};

export const buildPeriodReport = (
  student: Student | null | undefined,
  period: ReportPeriod,
  today: string,
  isArabic: boolean
): PeriodReport => {
  const { from, to } = periodRange(period, today);
  const plan: GeneratedPlan | null = student?.generatedPlan || null;
  const all = plan?.sessions || [];
  const sessions = all.filter(s => inRange(s.date, from, to));
  const done = sessions.filter(s => s.isCompleted);
  const safeMinutes = (v: number): number => (Number.isFinite(v) && v > 0 ? v : 0);
  const minutes = done.reduce((sum, s) => sum + safeMinutes(s.durationMinutes), 0);

  const byDayMap = new Map<string, DaySlice>();
  for (const date of daysIn(from, to)) byDayMap.set(date, { date, sessions: 0, done: 0, minutes: 0 });
  const bySubjectMap = new Map<string, SubjectSlice>();

  for (const s of sessions) {
    const day = byDayMap.get(s.date);
    if (day) {
      day.sessions += 1;
      if (s.isCompleted) {
        day.done += 1;
        day.minutes += safeMinutes(s.durationMinutes);
      }
    }
    const subject = subjectOf(s, isArabic);
    const slice = bySubjectMap.get(subject.key) || { key: subject.key, name: subject.name, sessions: 0, done: 0, minutes: 0 };
    slice.sessions += 1;
    if (s.isCompleted) {
      slice.done += 1;
      slice.minutes += safeMinutes(s.durationMinutes);
    }
    bySubjectMap.set(subject.key, slice);
  }

  const byDay = daysIn(from, to).map(date => byDayMap.get(date)!);
  const bySubject = [...bySubjectMap.values()].sort((a, b) => b.minutes - a.minutes || b.sessions - a.sessions);

  const quizResults: QuizResult[] = (student?.quizResults || []).filter(q =>
    inRange(quizLocalDay(q.at), from, to)
  );
  const quizzes = quizResults.length
    ? (() => {
        const total = quizResults.reduce((n, q) => n + Math.max(0, q.total || 0), 0);
        // الصح ما يعدّيش الإجمالي أبداً، حتى لو البيانات القديمة بايظة
        const correct = Math.min(
          total,
          quizResults.reduce((n, q) => n + Math.max(0, q.correct || 0), 0)
        );
        return { count: countQuizAttempts(quizResults), correct, total, percent: total ? Math.round((correct / total) * 100) : 0 };
      })()
    : null;

  return {
    period,
    from,
    to,
    sessions: sessions.length,
    done: done.length,
    missed: sessions.filter(s => !s.isCompleted && s.date < today).length,
    minutes,
    activeDays: byDay.filter(d => d.minutes > 0).length,
    bySubject,
    byDay,
    quizzes
  };
};

export interface PlanSnapshot {
  hasPlan: boolean;
  examDate: string | null;
  daysToExam: number | null;
  progressPercent: number;
  totalSessions: number;
  completedSessions: number;
  /** أطول سلسلة أيام متتالية فيها مذاكرة، بتنتهي النهاردة أو امبارح */
  streakDays: number;
}

/** صورة سريعة لحالة الخطة — كلها مشتقّة من جلسات الطالب نفسها */
export const planSnapshot = (student: Student | null | undefined, today: string): PlanSnapshot => {
  const plan = student?.generatedPlan || null;
  const sessions = plan?.sessions || [];
  const done = sessions.filter(s => s.isCompleted);
  const progressPercent = sessions.length ? Math.round((done.length / sessions.length) * 100) : 0;

  // السلسلة على يوم الإتمام الفعلي (وللقديم تاريخ الجلسة) — نفس قاعدة
  // streak.ts بتاعة الطالب، عشان رقم ولي الأمر ما يختلفش عن رقم ابنه.
  const minutesByDay = new Set(
    done.map(s => (/^\d{4}-\d{2}-\d{2}$/.test(s.completedAt || '') ? (s.completedAt as string) : s.date))
  );
  let cursor = minutesByDay.has(today) ? today : addDays(today, -1);
  let streakDays = 0;
  while (minutesByDay.has(cursor) && streakDays < 400) {
    streakDays += 1;
    cursor = addDays(cursor, -1);
  }

  const examDate = plan?.examDate || null;
  const daysToExam = examDate
    ? Math.max(0, Math.round((new Date(`${examDate}T00:00:00`).getTime() - new Date(`${today}T00:00:00`).getTime()) / 86400000))
    : null;

  return {
    hasPlan: !!plan,
    examDate,
    daysToExam,
    progressPercent,
    totalSessions: sessions.length,
    completedSessions: done.length,
    streakDays
  };
};

/** صيغة عربية سليمة للعدّ: ١ ساعة / ساعتين / ٥ ساعات / ١١ ساعة */
const arabicCount = (n: number, one: string, two: string, few: string, many: string): string => {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
};

/** «ساعة و٢٠ دقيقة» — عرض عربي مقروء بدل ٨٠ دقيقة */
export const formatMinutes = (minutes: number, isArabic: boolean): string => {
  const total = Number.isFinite(minutes) ? Math.max(0, Math.round(minutes)) : 0;
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (isArabic) {
    const h = arabicCount(hours, 'ساعة', 'ساعتين', 'ساعات', 'ساعة');
    const m = arabicCount(rest, 'دقيقة', 'دقيقتين', 'دقايق', 'دقيقة');
    if (hours === 0) return m;
    if (rest === 0) return h;
    return `${h} و${m}`;
  }
  if (hours === 0) return `${rest} min`;
  if (rest === 0) return `${hours} h`;
  return `${hours} h ${rest} min`;
};
