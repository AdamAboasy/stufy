/**
 * توقيت التذكير الذكي — منطق نقي (بدون React وبدون شبكة) عشان يتختبر لوحده.
 *
 * بيقرا تاريخ الإتمام اللي متسجل أصلاً وبيقترح ساعة تذكير، ومبيغيّرش أي
 * حاجة لوحده: الاقتراح كلام، والتطبيق زرار الطالب بيضغطه في الإعدادات
 * وبيعدّي على نفس مسار الحفظ الحالي. مفيش إرسال جديد ولا تغيير في سلوك
 * الإشعارات هنا.
 *
 * مصادر الوقت بصراحة:
 * - `completedAtTime` على جلسة الخطة لحظة إتمامها بساعة (جلسات جديدة)،
 *   وهو المصدر الأول لتحليل الساعات لما يكون صالح.
 * - `completedAt` على جلسة الخطة تاريخ بس (YYYY-MM-DD) من غير ساعة
 *   (جلسات قديمة)، فبيتحسب في تحليل الأيام ومبيخترعش ساعة نص الليل،
 *   وهو يوم الإتمام المعتمد حتى لو لحظة الإتمام وقعت في يوم تاني
 *   بتوقيت القاهرة (فرق منطقة جهاز الطالب مثلاً).
 * - من غير لحظة جلسة، الطابع الكامل بساعة (زي وقت إتمام اختبار درس)
 *   هو اللي بيتحسب في تحليل الساعات. الدرجات مش داخلة أصلاً.
 *
 * كل يوم مذاكرة ليه صوت واحد في تحليل الساعات (وسيط إتمامات اليوم)،
 * فاليوم اللي فيه اختبارات كتير مبيزوّدش وزنه عن أي يوم تاني.
 * أيام الراحة بره حساب الساعة لأن التذكير مش بيتبعت فيها أصلاً.
 */

import { isValidReminderTime } from './reminders.ts';

/** أقل عدد أيام مذاكرة بساعة متسجلة قبل ما نقترح أي وقت */
export const MIN_TIMED_DAYS = 5;
/** بنبص على آخر كام يوم بس، عشان عادة قديمة ما تحكمش الاقتراح */
export const LOOKBACK_DAYS = 56;
/** عرض نافذة الإتمام المعتادة بالدقايق */
export const WINDOW_MINUTES = 120;
/** التذكير بييجي قبل بداية النافذة بكام دقيقة (الإتمام بعد المذاكرة) */
export const REMINDER_LEAD_MINUTES = 45;
/** حدود ساعة التذكير المقترحة: مفيش اقتراح الفجر ولا نص الليل */
export const EARLIEST_SUGGESTION_MINUTES = 5 * 60;
export const LATEST_SUGGESTION_MINUTES = 22 * 60 + 30;

export interface CompletionStamp {
  /** تاريخ بس (YYYY-MM-DD) أو طابع كامل بساعة، زي ما هو متسجل */
  completedAt?: unknown;
  /** لحظة إتمام الجلسة بساعة لو متسجلة؛ بتتقدم على أي طابع تاني */
  completedAtTime?: unknown;
}

export type TimingConfidence = 'low' | 'medium' | 'high';

export interface ReminderTiming {
  status: 'insufficient' | 'ready';
  /** أيام مذاكرة ليها ساعة متسجلة (بره أيام الراحة، في فترة النظر) */
  timedDays: number;
  /** أيام إتمام متسجلة بالتاريخ على الأقل (شاملة اللي بساعة) */
  datedDays: number;
  /** أيام لسه محتاجينها قبل الاقتراح (صفر لو جاهز) */
  neededDays: number;
  /** إتمامات وقعت في أيام راحة واتشالت من حساب الساعة */
  restDayStamps: number;
  confidence: TimingConfidence | null;
  /** نافذة الإتمام المعتادة بدقايق من نص الليل بتوقيت القاهرة */
  windowStart: number | null;
  windowEnd: number | null;
  /** كام يوم من الأيام المحسوبة وسيطه جوّه النافذة */
  windowDays: number;
  /** نسبة الأيام المحسوبة اللي وسيطها جوّه النافذة (0..1) */
  windowShare: number;
  /** ساعة التذكير المقترحة HH:MM */
  suggestedTime: string | null;
  /** الاقتراح اتقص على حدود الصبح/الليل ولا لأ */
  clamped: boolean;
  /** أكتر يوم مذاكرة بره أيام الراحة (0=الأحد .. 6=السبت) */
  bestDay: number | null;
  bestDayCount: number;
  /** مقارنة بالإعداد الحالي */
  currentTime: string | null;
  /** المقترح ناقص الحالي بالدقايق (سالب يعني المقترح أبدر) */
  diffMinutes: number | null;
  verdict: 'matches' | 'earlier' | 'later' | 'unknown';
}

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

const isRealDate = (y: number, m: number, d: number): boolean => {
  const ms = Date.UTC(y, m - 1, d);
  const back = new Date(ms);
  return back.getUTCFullYear() === y && back.getUTCMonth() === m - 1 && back.getUTCDate() === d;
};

const pad = (n: number): string => `${n}`.padStart(2, '0');

export const minuteToTime = (minute: number): string => {
  const wrapped = ((Math.round(minute) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(wrapped / 60))}:${pad(wrapped % 60)}`;
};

const timeToMinute = (time: string): number => {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
};

interface CairoParts {
  date: string;
  weekday: number;
  minute: number;
}

const WEEKDAYS: Record<string, number> = {
  Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6
};

// منسّق واحد لكل منطقة بيتعاد استخدامه: بناء Intl.DateTimeFormat
// لكل طابع إتمام كان بيكلّف أضعاف الحساب نفسه على تاريخ طويل
const formatterCache = new Map<string, Intl.DateTimeFormat>();
const formatterFor = (timeZone: string): Intl.DateTimeFormat => {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
};

/** أجزاء اللحظة بتوقيت القاهرة (أو المنطقة المطلوبة) من Intl */
const zonedParts = (ms: number, timeZone: string): CairoParts | null => {
  try {
    const parts = formatterFor(timeZone).formatToParts(new Date(ms));
    const get = (type: string): string => parts.find(p => p.type === type)?.value || '';
    const weekday = WEEKDAYS[get('weekday')];
    const hour = Number(get('hour')) % 24;
    const minute = Number(get('minute'));
    if (weekday === undefined || !Number.isFinite(hour) || !Number.isFinite(minute)) return null;
    return {
      date: `${get('year')}-${get('month')}-${get('day')}`,
      weekday,
      minute: hour * 60 + minute
    };
  } catch {
    return null;
  }
};

interface ParsedStamp {
  date: string;
  weekday: number;
  /** دقيقة الإتمام، أو null لو الطابع تاريخ بس من غير ساعة */
  minute: number | null;
  /** لحظة الطابع بالمللي ثانية لو بساعة، لرفض لحظة لسه ما حصلتش */
  ms: number | null;
}

const parseStamp = (value: unknown, timeZone: string): ParsedStamp | null => {
  if (typeof value === 'string') {
    const text = value.trim();
    const dateOnly = DATE_ONLY.exec(text);
    if (dateOnly) {
      const [y, m, d] = [Number(dateOnly[1]), Number(dateOnly[2]), Number(dateOnly[3])];
      if (!isRealDate(y, m, d)) return null;
      return { date: text, weekday: new Date(Date.UTC(y, m - 1, d)).getUTCDay(), minute: null, ms: null };
    }
    // طابع بساعة لازم يكون شكله طابع فعلاً، مش أي كلام Date.parse يفهمه،
    // وتاريخه وساعته حقيقيين: 31 فبراير ما يتلفش ليوم تاني بساعة مخترعة
    const stampMatch = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(text);
    if (!stampMatch) return null;
    const [sy, sm, sd, sh, smin, ssec] = [
      stampMatch[1], stampMatch[2], stampMatch[3], stampMatch[4], stampMatch[5], stampMatch[6] || '0'
    ].map(Number);
    if (!isRealDate(sy, sm, sd) || sh > 23 || smin > 59 || ssec > 59) return null;
    const ms = Date.parse(text);
    if (!Number.isFinite(ms)) return null;
    const parts = zonedParts(ms, timeZone);
    return parts ? { ...parts, ms } : null;
  }
  if (value instanceof Date || typeof value === 'number') {
    const ms = value instanceof Date ? value.getTime() : value;
    if (!Number.isFinite(ms)) return null;
    const parts = zonedParts(ms, timeZone);
    return parts ? { ...parts, ms } : null;
  }
  return null;
};

const addDays = (iso: string, n: number): string => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
};

export const analyzeReminderTiming = (params: {
  completions: CompletionStamp[] | null | undefined;
  /** أيام الراحة 0=الأحد .. 6=السبت، زي إعداد التذكير */
  restDays?: number[] | null;
  /** ساعة التذكير الحالية HH:MM للمقارنة */
  currentTime?: string | null;
  now?: Date | number;
  timeZone?: string;
}): ReminderTiming => {
  const timeZone = params.timeZone || 'Africa/Cairo';
  const nowMs =
    params.now instanceof Date ? params.now.getTime()
    : typeof params.now === 'number' && Number.isFinite(params.now) ? params.now
    : Date.now();
  const today = zonedParts(nowMs, timeZone)?.date || new Date(nowMs).toISOString().slice(0, 10);
  const cutoff = addDays(today, -(LOOKBACK_DAYS - 1));
  const restDays = new Set(
    (Array.isArray(params.restDays) ? params.restDays : []).filter(
      d => Number.isInteger(d) && d >= 0 && d <= 6
    )
  );
  const currentTime =
    typeof params.currentTime === 'string' && isValidReminderTime(params.currentTime)
      ? params.currentTime
      : null;

  const datedDates = new Set<string>();
  const minutesByDate = new Map<string, number[]>();
  const weekdayDates = new Map<number, Set<string>>();
  let restDayStamps = 0;

  for (const entry of Array.isArray(params.completions) ? params.completions : []) {
    if (!entry || typeof entry !== 'object') continue;
    const dated = parseStamp(entry.completedAt, timeZone);
    const timed = parseStamp(entry.completedAtTime, timeZone);
    // لحظة الجلسة الصالحة بساعة تكسب، ويومها بييجي من completedAt
    // التاريخي لو موجود؛ بايظة أو تاريخ بس = نرجع للمصدر القديم
    // لحظة بعيدة عن يومها المسجل بأكتر من يوم (فرق منطقة جهاز) أو لسه
    // ما حصلتش: ساعة بايظة، فاليوم يفضل بتاريخه من غير ساعة مخترعة
    const timedUsable =
      timed && timed.minute !== null && timed.ms !== null && timed.ms <= nowMs + 60_000 &&
      (!dated || dated.minute !== null ||
        Math.abs(Date.parse(`${timed.date}T00:00:00Z`) - Date.parse(`${dated.date}T00:00:00Z`)) <= 86_400_000)
        ? timed
        : null;
    let stamp =
      timedUsable
        ? dated && dated.minute === null
          ? { date: dated.date, weekday: dated.weekday, minute: timedUsable.minute, ms: timedUsable.ms }
          : timedUsable
        : dated ?? timedUsable;
    if (!stamp) continue;
    // طابع اختبار بساعة لسه ما حصلتش النهارده: اليوم يفضل، والساعة لا
    if (stamp.minute !== null && stamp.ms !== null && stamp.ms > nowMs + 60_000) {
      stamp = { ...stamp, minute: null };
    }
    // مستقبلي أو أقدم من فترة النظر: بره الحساب، مش دليل على عادة
    if (stamp.date > today || stamp.date < cutoff) continue;
    datedDates.add(stamp.date);
    if (!weekdayDates.has(stamp.weekday)) weekdayDates.set(stamp.weekday, new Set());
    weekdayDates.get(stamp.weekday)!.add(stamp.date);
    if (stamp.minute === null) continue;
    if (restDays.has(stamp.weekday)) {
      restDayStamps++;
      continue;
    }
    if (!minutesByDate.has(stamp.date)) minutesByDate.set(stamp.date, []);
    minutesByDate.get(stamp.date)!.push(stamp.minute);
  }

  // صوت واحد لكل يوم: وسيط إتمامات اليوم
  const dayMedians = [...minutesByDate.values()].map(median);
  const timedDays = dayMedians.length;

  let bestDay: number | null = null;
  let bestDayCount = 0;
  for (const [weekday, dates] of weekdayDates) {
    if (restDays.has(weekday)) continue;
    if (dates.size > bestDayCount) {
      bestDay = weekday;
      bestDayCount = dates.size;
    }
  }

  const base: ReminderTiming = {
    status: 'insufficient',
    timedDays,
    datedDays: datedDates.size,
    neededDays: Math.max(0, MIN_TIMED_DAYS - timedDays),
    restDayStamps,
    confidence: null,
    windowStart: null,
    windowEnd: null,
    windowDays: 0,
    windowShare: 0,
    suggestedTime: null,
    clamped: false,
    bestDay,
    bestDayCount,
    currentTime,
    diffMinutes: null,
    verdict: 'unknown'
  };
  if (timedDays < MIN_TIMED_DAYS) return base;

  // نافذة ساعتين بتتزحلق كل نص ساعة، والفايزة أكتر أيام جوّاها.
  // التعادل بيتحسم بالنافذة اللي مركزها أقرب لوسيط أيام الطالب نفسه،
  // فالاقتراح ما يتحركش لمجرد إن الإعداد الحالي اتغير.
  const overallMedian = median(dayMedians);
  let windowStart = 0;
  let windowDays = -1;
  for (let start = 0; start + WINDOW_MINUTES <= 1440; start += 30) {
    const inside = dayMedians.filter(m => m >= start && m < start + WINDOW_MINUTES).length;
    const closer =
      inside === windowDays &&
      Math.abs(start + WINDOW_MINUTES / 2 - overallMedian) <
        Math.abs(windowStart + WINDOW_MINUTES / 2 - overallMedian);
    if (inside > windowDays || closer) {
      windowStart = start;
      windowDays = inside;
    }
  }
  const windowShare = windowDays / timedDays;

  const rawSuggestion = windowStart - REMINDER_LEAD_MINUTES;
  const rounded = Math.round(rawSuggestion / 15) * 15;
  const suggestedMinute = Math.min(
    LATEST_SUGGESTION_MINUTES,
    Math.max(EARLIEST_SUGGESTION_MINUTES, rounded)
  );
  const suggestedTime = minuteToTime(suggestedMinute);

  const confidence: TimingConfidence =
    timedDays >= 14 && windowShare >= 0.6 ? 'high'
    : timedDays >= 10 && windowShare >= 0.4 ? 'medium'
    : 'low';

  const diffMinutes = currentTime ? suggestedMinute - timeToMinute(currentTime) : null;
  const verdict: ReminderTiming['verdict'] =
    diffMinutes === null ? 'unknown'
    : Math.abs(diffMinutes) <= 30 ? 'matches'
    : diffMinutes < 0 ? 'earlier'
    : 'later';

  return {
    ...base,
    status: 'ready',
    neededDays: 0,
    confidence,
    windowStart,
    windowEnd: windowStart + WINDOW_MINUTES,
    windowDays,
    windowShare,
    suggestedTime,
    clamped: suggestedMinute !== rounded,
    diffMinutes,
    verdict
  };
};

/** توقيع الاقتراح الحالي، عشان إخفاء الطالب له يفضل لحد ما الاقتراح يتغير */
export const timingSignature = (timing: ReminderTiming): string =>
  timing.status === 'ready' ? `ready:${timing.suggestedTime}` : 'insufficient';
