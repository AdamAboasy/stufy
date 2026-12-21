/**
 * المراجعة المتباعدة: لما الطالب يخلّص درس، بنجدول له مراجعات سريعة
 * بعد 3 أيام وأسبوع و3 أسابيع من يوم ما خلّصه فعلاً — مش جولة مراجعة
 * واحدة في آخر الخطة وبس. المراجعة بتاخد 35% من زمن الدرس (نفس نسبة
 * جولات المراجعة في curriculumPlanner) وبسقف 30 دقيقة.
 *
 * قواعد الجدولة:
 * - مفيش مراجعة في يوم راحة، ولا يوم الامتحان أو بعده.
 * - مفيش يوم يعدّي سقف الوقت اليومي (plan.dailyMinutes): لو اليوم
 *   المستهدف مليان، المراجعة بتتزحزح لأقرب يوم بعده فيه مكان
 *   (في حدود أسبوع، والمراجعة الأخيرة لحد قبل الامتحان).
 * - لو مفيش مكان قبل الامتحان، المراجعة بتتساب وبتتحسب في `skipped`
 *   بدل ما تختفي في صمت.
 * - id المراجعة ثابت (`sr-<درس>-<offset>`) فإعادة التعليم على نفس
 *   الدرس ما بتكرّرش المراجعات، وإلغاء «خلصت» بيشيل المراجعات اللي
 *   لسه ما اتعملتش (اللي اتعملت بتفضل، دي مذاكرة حصلت فعلاً).
 *
 * Pure module — unit-tested with node --test.
 */
import type { GeneratedPlan, StudySession } from '../types/index.ts';

export const SPACED_REVIEW_OFFSETS = [3, 7, 21] as const;
/** زمن المراجعة السريعة كنسبة من زمن الدرس */
export const SPACED_REVIEW_RATIO = 0.35;
const MAX_REVIEW_MINUTES = 30;
const MIN_REVIEW_MINUTES = 10;
/** أقصى تزحزح عن اليوم المستهدف لما يكون مليان (المراجعة الأخيرة مستثناة) */
const DRIFT_WINDOW_DAYS = 6;
/**
 * سقف بحث المراجعة الأخيرة: لحد قبل الامتحان، بس مش أبعد من سنتين عن
 * معادها. من غير السقف ده، خطة من غير تاريخ امتحان (أو بتاريخ بعيد
 * جدًا) وكل أيامها راحة/مليانة بتخلي الحلقة تمسح آلاف السنين يوم يوم
 * وتجمّد الشاشة ثواني.
 */
const LAST_REVIEW_MAX_DRIFT_DAYS = 730;

const DAY_MS = 24 * 3600 * 1000;

// حساب التواريخ بـUTC على سلاسل YYYY-MM-DD نفسها: الحساب المحلي بـ24 ساعة
// بيبوظ في يوم انتهاء التوقيت الصيفي في مصر (اليوم 25 ساعة، فـ«بكرة»
// بترجع نفس اليوم والحلقات ممكن ما تخلصش).
const addDays = (iso: string, days: number): string =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

const weekdayOf = (iso: string): number => new Date(`${iso}T00:00:00Z`).getUTCDay();

const dayIndexFrom = (plan: GeneratedPlan, date: string, fallback: number): number => {
  if (!plan.startDate) return fallback;
  const diff = Math.round(
    (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${plan.startDate}T00:00:00Z`)) / DAY_MS
  );
  return Number.isFinite(diff) && diff >= 0 ? diff : fallback;
};

export interface SpacedReviewResult {
  plan: GeneratedPlan;
  added: StudySession[];
  /** مراجعات ملقيناش لها مكان قبل الامتحان */
  skipped: number;
}

/**
 * يجدول مراجعات الدرس المتباعدة. `daysOff` هي أيام راحة الطالب
 * (0=الأحد .. 6=السبت)؛ لو مش معروفة بنحط المراجعات على أيام موجودة
 * أصلاً في الخطة بس، فمبنخترعش يوم مذاكرة جديد ممكن يكون يوم راحة.
 */
export const scheduleSpacedReviews = (
  plan: GeneratedPlan,
  source: StudySession,
  completedOn: string,
  daysOff?: number[]
): SpacedReviewResult => {
  if (source.kind !== 'study' || source.spacedReviewOf) return { plan, added: [], skipped: 0 };

  const examDate = plan.examDate || '9999-12-31';
  const cap = Math.max(30, plan.dailyMinutes || 0);
  const sourceMinutes = Number(source.durationMinutes);
  const minutes = Math.min(
    MAX_REVIEW_MINUTES,
    Math.max(
      MIN_REVIEW_MINUTES,
      Number.isFinite(sourceMinutes) && sourceMinutes > 0
        ? Math.round(sourceMinutes * SPACED_REVIEW_RATIO)
        : MIN_REVIEW_MINUTES
    )
  );

  const existingIds = new Set(plan.sessions.map(s => s.id));
  const used = new Map<string, number>();
  for (const s of plan.sessions) used.set(s.date, (used.get(s.date) || 0) + s.durationMinutes);
  const planDates = new Set(plan.sessions.map(s => s.date));

  const isCandidateDay = (date: string): boolean => {
    if (date <= completedOn || date >= examDate) return false;
    return daysOff ? !daysOff.includes(weekdayOf(date)) : planDates.has(date);
  };

  const added: StudySession[] = [];
  const takenDates = new Set<string>();
  let skipped = 0;

  for (const offset of SPACED_REVIEW_OFFSETS) {
    const id = `sr-${source.id}-${offset}`;
    if (existingIds.has(id)) continue; // متجدولة قبل كده — مش تكرار ولا تخطّي
    const target = addDays(completedOn, offset);
    const lastTry = offset === SPACED_REVIEW_OFFSETS[SPACED_REVIEW_OFFSETS.length - 1]
      ? [addDays(examDate, -1), addDays(target, LAST_REVIEW_MAX_DRIFT_DAYS)].sort()[0]
      : addDays(target, DRIFT_WINDOW_DAYS);

    let placed: string | null = null;
    for (let date = target; date <= lastTry && date < examDate; date = addDays(date, 1)) {
      if (!isCandidateDay(date) || takenDates.has(date)) continue;
      if ((used.get(date) || 0) + minutes > cap) continue;
      placed = date;
      break;
    }
    if (!placed) {
      skipped += 1;
      continue;
    }
    takenDates.add(placed);
    used.set(placed, (used.get(placed) || 0) + minutes);
    added.push({
      id,
      // المراجعة بتورث هوية درس جلستها الأصلية (لو الخطة جديدة وعندها)
      ...(source.lessonId ? { lessonId: source.lessonId } : {}),
      dayIndex: dayIndexFrom(plan, placed, source.dayIndex + offset),
      date: placed,
      // خطط قديمة ممكن ما يكونش فيها المادة: المفتاح غايب خالص، مش undefined
      ...(source.subjectId ? { subjectId: source.subjectId } : {}),
      ...(source.subjectNameAr ? { subjectNameAr: source.subjectNameAr } : {}),
      chapterTitle: source.chapterTitle,
      chapterTitleAr: source.chapterTitleAr,
      pageFrom: source.pageFrom,
      pageTo: source.pageTo,
      durationMinutes: minutes,
      kind: 'revision',
      roundNumber: 0,
      title: `Quick review — ${source.title}`,
      titleAr: `مراجعة سريعة، ${source.titleAr}`,
      isCompleted: false,
      spacedReviewOf: source.id,
      reviewOffsetDays: offset,
      // المراجعة بتفتح نفس مصدر الدرس اللي الطالب ربطه، لو ربط واحد
      ...(source.sourceUrl ? { sourceUrl: source.sourceUrl } : {})
    });
  }

  if (added.length === 0) return { plan, added, skipped };
  const sessions = [...plan.sessions, ...added].sort(
    (a, b) => a.date.localeCompare(b.date) || a.dayIndex - b.dayIndex || a.id.localeCompare(b.id)
  );
  return { plan: { ...plan, sessions }, added, skipped };
};

/** يشيل مراجعات درس المتباعدة اللي لسه ما اتعملتش (عند إلغاء «خلصت») */
export const removePendingSpacedReviews = (
  plan: GeneratedPlan,
  sourceId: string
): { plan: GeneratedPlan; removed: number } => {
  const sessions = plan.sessions.filter(s => !(s.spacedReviewOf === sourceId && !s.isCompleted));
  const removed = plan.sessions.length - sessions.length;
  return removed === 0 ? { plan, removed } : { plan: { ...plan, sessions }, removed };
};

const COMPLETED_AT_TIME =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|[+-]\d{2}:?\d{2})$/;

/**
 * طابع لحظة الإتمام بصيغته القانونية (ISO بـUTC)، أو null لو مش طابع
 * كامل صالح فعلاً. تاريخ بس أو كلام بايظ أو يوم مش موجود (30 فبراير)
 * بيرجع null: الإتمام بيتحسب بتاريخه، ومبنخترعش ساعة ولا بنخزن بايظ.
 */
export const normalizeCompletedAtTime = (value: unknown): string | null => {
  const text =
    value instanceof Date ? (Number.isFinite(value.getTime()) ? value.toISOString() : '')
    : typeof value === 'string' ? value.trim()
    : '';
  const m = COMPLETED_AT_TIME.exec(text);
  if (!m) return null;
  const [y, mo, d, h, mi, sec] = [m[1], m[2], m[3], m[4], m[5], m[6] || '0'].map(Number);
  const day = new Date(Date.UTC(y, mo - 1, d));
  if (
    day.getUTCFullYear() !== y || day.getUTCMonth() !== mo - 1 || day.getUTCDate() !== d ||
    h > 23 || mi > 59 || sec > 59
  ) return null;
  const ms = Date.parse(text);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
};

export interface ToggleSessionResult {
  plan: GeneratedPlan;
  /** الجلسة بقت «خلصت» بعد التبديل؟ */
  nowCompleted: boolean;
  reviewsAdded: number;
  reviewsSkipped: number;
  reviewsRemoved: number;
}

/**
 * تبديل حالة جلسة واحدة مع كل اللي بيترتب عليها: تسجيل يوم الإتمام
 * وجدولة المراجعة المتباعدة عند الإتمام، وشيل المراجعات المعلّقة
 * عند الإلغاء.
 */
export const toggleSessionCompletion = (
  plan: GeneratedPlan,
  sessionId: string,
  today: string,
  daysOff?: number[],
  /** لحظة الإتمام الفعلية من واجهة الطالب؛ غيابها أو بطلانها = تاريخ بس زي القديم */
  completedAtTime?: string | Date | null
): ToggleSessionResult => {
  const session = plan.sessions.find(s => s.id === sessionId);
  if (!session) {
    return { plan, nowCompleted: false, reviewsAdded: 0, reviewsSkipped: 0, reviewsRemoved: 0 };
  }
  const nowCompleted = !session.isCompleted;
  const toggled: GeneratedPlan = {
    ...plan,
    sessions: plan.sessions.map(s => {
      if (s.id !== sessionId) return s;
      if (nowCompleted) {
        // ساعة قديمة بايظة على جلسة مش مكتملة ما تتنسبش للإتمام ده
        const { completedAtTime: _staleTime, ...rest } = s;
        const time = normalizeCompletedAtTime(completedAtTime);
        return {
          ...rest,
          isCompleted: true,
          completedAt: today,
          ...(time ? { completedAtTime: time } : {})
        };
      }
      // الإلغاء بيشيل يوم الإتمام ولحظته ومكان الإنجاز خالص (مش undefined —
      // Firestore بيرفضها جوه الجلسات)؛ رابط المصدر بيفضل، ده ربط الطالب
      const {
        completedAt: _completedAt,
        completedAtTime: _completedAtTime,
        doneAtSource: _doneAtSource,
        ...rest
      } = s;
      return { ...rest, isCompleted: false };
    })
  };
  if (nowCompleted) {
    const r = scheduleSpacedReviews(toggled, session, today, daysOff);
    return {
      plan: r.plan,
      nowCompleted,
      reviewsAdded: r.added.length,
      reviewsSkipped: r.skipped,
      reviewsRemoved: 0
    };
  }
  const r = removePendingSpacedReviews(toggled, sessionId);
  return { plan: r.plan, nowCompleted, reviewsAdded: 0, reviewsSkipped: 0, reviewsRemoved: r.removed };
};
