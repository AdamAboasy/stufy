/**
 * سلسلة أيام المذاكرة (Streak) — دوال نقية بتتختبر بـ node --test.
 *
 * المصدر الوحيد للحقيقة هو نشاط الإتمام الفعلي في الجلسات:
 * `completedAt` (يوم ما الطالب علّم «خلصت»)، وللجلسات القديمة اللي
 * اتعملت قبل الحقل ده بنرجع لتاريخ الجلسة نفسه.
 *
 * القواعد:
 * - اليوم بيتحسب لو فيه جلسة واحدة على الأقل خلصت فيه.
 * - أيام الراحة (daysOff) محايدة: لا بتزوّد السلسلة ولا بتكسرها.
 * - النهارده لسه مخلصش مش بيكسر السلسلة، بس بيعلّمها «في خطر».
 * - تجميد واحد بيحمي السلسلة من يوم فايت واحد، بشرط يكون قبلها
 *   ٣ أيام نشاط على الأقل في نفس السلسلة. يومين فايتين ورا بعض
 *   بيكسروها مهما كان.
 *
 * كل التواريخ YYYY-MM-DD محلية (القاهرة، زي ما اللوحة بتحسب «النهارده»)،
 * والحساب هنا على سلاسل التاريخ نفسها بUTC فمفيش انحراف منطقة زمنية.
 */
import type { StudySession } from '../types/index.ts';

export interface StreakInfo {
  /** طول السلسلة الحالية بالأيام (أيام نشاط فقط، الراحة والتجميد مش بيتحسبوا) */
  current: number;
  /** خلّص جلسة النهارده فعلاً؟ */
  activeToday: boolean;
  /** السلسلة عايشة بس النهارده لسه فاضي: جلسة واحدة تحافظ عليها */
  atRisk: boolean;
  /** التجميد اتستخدم في السلسلة الحالية؟ */
  freezeUsed: boolean;
  /** اليوم اللي التجميد غطّاه، لو اتستخدم */
  freezeDate: string | null;
  /** آخر يوم نشاط فعلي قبل النهارده أو فيه */
  lastActiveDate: string | null;
}

const DAY_MS = 86_400_000;
const MIN_DAYS_FOR_FREEZE = 3;

const isIsoDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
};

const toMs = (iso: string): number => Date.parse(`${iso}T00:00:00Z`);
const toIso = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
const addDays = (iso: string, n: number): string => toIso(toMs(iso) + n * DAY_MS);
const weekdayOf = (iso: string): number => new Date(`${iso}T00:00:00Z`).getUTCDay();

/** أيام النشاط الفعلي: يوم الإتمام، وللقديم تاريخ الجلسة */
export const studyActivityDays = (sessions: StudySession[]): Set<string> => {
  const days = new Set<string>();
  // مستند قديم/بايظ: sessions مش مصفوفة أو فيها عناصر فاضية ما توقّعش الشاشة
  for (const s of Array.isArray(sessions) ? sessions : []) {
    if (!s || !s.isCompleted) continue;
    const day = isIsoDate(s.completedAt) ? s.completedAt : s.date;
    if (isIsoDate(day)) days.add(day);
  }
  return days;
};

export const computeStreak = (
  sessions: StudySession[],
  today: string,
  daysOff: number[] = []
): StreakInfo => {
  const empty: StreakInfo = {
    current: 0, activeToday: false, atRisk: false,
    freezeUsed: false, freezeDate: null, lastActiveDate: null
  };
  if (!isIsoDate(today)) return empty;

  const active = studyActivityDays(sessions);
  const rest = new Set((Array.isArray(daysOff) ? daysOff : []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6));
  const activeToday = active.has(today);
  const pastActive = [...active].filter(d => d <= today).sort();
  const lastActiveDate = pastActive.length > 0 ? pastActive[pastActive.length - 1] : null;
  if (!lastActiveDate) return { ...empty, activeToday };

  let current = 0;
  let freezeUsed = false;
  let freezeDate: string | null = null;
  let missedRun = 0;

  // بنمشي لورا من النهارده. النهارده الفاضي مش كسر، هو بس «لسه».
  const earliest = pastActive[0];
  // سقف أمان ١٠ سنين: أكتر من أي سلسلة مدرسية، وبيمنع مسح آلاف السنين
  const floor = addDays(today, -3650);
  for (let day = today; day >= earliest && day >= floor; day = addDays(day, -1)) {
    if (active.has(day)) {
      current += 1;
      missedRun = 0;
      continue;
    }
    if (day === today) continue;
    if (rest.has(weekdayOf(day))) continue;
    missedRun += 1;
    // يوم فايت واحد ممكن التجميد يغطيه لو السلسلة قبلها تستاهل.
    // «قبلها» هنا يعني أيام النشاط الأقدم منه، فبنعدّ اللي وراه الأول:
    // بنأجل الحكم لما نعرف طول ما قبل اليوم الفايت، وده بيحصل تحت.
    if (missedRun >= 2) break;
    // يوم فايت وحيد مؤقتاً: لو اللي وراه أقل من الحد، السلسلة بتقف عنده.
    let before = 0;
    for (let d = addDays(day, -1); d >= earliest && d >= floor; d = addDays(d, -1)) {
      if (active.has(d)) {
        before += 1;
        if (before >= MIN_DAYS_FOR_FREEZE) break; // الحكم محتاج الحد بس مش العدد كله
      }
      else if (rest.has(weekdayOf(d))) continue;
      else break;
    }
    if (!freezeUsed && before >= MIN_DAYS_FOR_FREEZE) {
      freezeUsed = true;
      freezeDate = day;
      continue;
    }
    break;
  }

  return {
    current,
    activeToday,
    atRisk: current > 0 && !activeToday && !rest.has(weekdayOf(today)),
    freezeUsed,
    freezeDate,
    lastActiveDate
  };
};

/** جملة السلسلة للطالب: هادية، من غير تأنيب */
export const streakMessage = (info: StreakInfo, isArabic: boolean): string => {
  if (info.current === 0) {
    return isArabic ? 'ابدأ سلسلتك النهارده بجلسة واحدة.' : 'Start your streak today with one session.';
  }
  const days = isArabic
    ? info.current === 1 ? 'يوم واحد' : info.current === 2 ? 'يومين' : info.current <= 10 ? `${info.current} أيام` : `${info.current} يوم`
    : info.current === 1 ? '1 day' : `${info.current} days`;
  if (info.activeToday) {
    return isArabic ? `سلسلة ${days}. النهارده اتحسب، كمّل كده.` : `${days} streak. Today counts, keep going.`;
  }
  return isArabic
    ? `سلسلة ${days}. جلسة واحدة النهارده وتحافظ عليها.`
    : `${days} streak. One session today keeps it alive.`;
};
