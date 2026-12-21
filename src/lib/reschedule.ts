/**
 * إعادة تخطيط الجلسات المتأجلة: بدل ما الخطة «تبوظ» لما الطالب يفوّت يوم،
 * بننقل الجلسات الناقصة اللي تاريخها عدّى لأيام الدراسة الجاية (قبل الامتحان)
 * من غير ما نحمّل أي يوم فوق وقته اليومي.
 *
 * مرحلتين:
 * 1) بنحط المتأجل في المساحة الفاضية في أيام الخطة الأصلية، والجلسات
 *    الجاية بتفضل في أماكنها. ده بيكفي لما الفائت يوم أو اتنين.
 * 2) لو المساحة الفاضية مش كافية، بنعيد ترتيب اللي فاضل كله من النهارده:
 *    المتأجل الأول بترتيبه الأصلي، والجلسات الجاية بتتزحزح لقدام على
 *    أيام المذاكرة (من غير أيام الراحة) لحد الامتحان. مفيش جلسة بتتقدّم
 *    عن معادها الأصلي، ومفيش درس بيختفي: اللي ملوش مكان بيتحسب في
 *    `unplaced` وبيفضل ظاهر في مكانه عشان الطالب يشوفه ويزوّد وقته.
 *
 * الامتحان التجريبي ثابت في يومه، والجلسات اللي خلصت ما بتتحركش.
 */
import type { GeneratedPlan, StudySession } from '../types/index.ts';

export interface RescheduleResult {
  plan: GeneratedPlan;
  /** جلسات تاريخها اتغيّر (متأجل اتنقل + جلسات جاية اتزحزحت) */
  moved: number;
  /** جلسات ملقيناش لها مكان قبل الامتحان (لازم نقولها للطالب بصراحة) */
  unplaced: number;
}

export interface RescheduleOptions {
  /** أيام راحة الطالب 0=الأحد .. 6=السبت. لو مش معروفة بنستخدم أيام الخطة الأصلية بس */
  daysOff?: number[];
}

const DAY_MS = 24 * 3600 * 1000;

// حساب بـUTC على سلاسل YYYY-MM-DD: الحساب المحلي بـ24 ساعة بيرجع نفس
// اليوم في يوم انتهاء التوقيت الصيفي في مصر، وحلقة الأيام ما بتخلصش.
const addDays = (iso: string, days: number): string =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

const isIsoDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
};

/** دقايق جلسة صالحة للحساب: NaN/سالب/Infinity من بيانات بايظة ما تسممش السقف */
const cleanMinutes = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(24 * 60, Math.max(0, n)) : 0;
};

const dailyCap = (plan: GeneratedPlan): number => {
  const n = Number(plan.dailyMinutes);
  return Math.max(30, Number.isFinite(n) ? n : 0);
};

const examBoundary = (plan: GeneratedPlan): string =>
  isIsoDate(plan.examDate) ? plan.examDate : '9999-12-31';

export const overdueSessions = (plan: GeneratedPlan | null | undefined, today: string): StudySession[] =>
  plan && Array.isArray(plan.sessions) && isIsoDate(today)
    ? plan.sessions.filter(s => s && !s.isCompleted && isIsoDate(s.date) && s.date < today)
    : [];

const sortKey = (s: StudySession): [string, number, string] => [
  typeof s?.date === 'string' ? s.date : '',
  Number.isFinite(s?.dayIndex) ? s.dayIndex : 0,
  typeof s?.id === 'string' ? s.id : ''
];

const sortSessions = (sessions: StudySession[]): StudySession[] =>
  [...sessions].sort((a, b) => {
    const [ad, ai, aid] = sortKey(a);
    const [bd, bi, bid] = sortKey(b);
    return ad.localeCompare(bd) || ai - bi || aid.localeCompare(bid);
  });

const dayIndexOf = (plan: GeneratedPlan, date: string): number => {
  if (isIsoDate(plan.startDate)) {
    const diff = Math.round(
      (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${plan.startDate}T00:00:00Z`)) / DAY_MS
    );
    if (Number.isFinite(diff) && diff >= 0) return diff;
  }
  const match = plan.sessions.find(s => s && s.date === date);
  return match && Number.isFinite(match.dayIndex) ? match.dayIndex : 0;
};

/** المرحلة الأولى: المتأجل في المساحة الفاضية، والباقي ثابت */
const fitIntoFreeSpace = (
  plan: GeneratedPlan,
  today: string,
  overdue: StudySession[]
): RescheduleResult => {
  const cap = dailyCap(plan);
  // التقسيم بالهوية مش بالـid: جلسة جاية شايلة نفس id المتأجلة (بيانات
  // بايظة) كانت بتختفي من الخطة خالص
  const overdueSet = new Set(overdue);
  const stay = plan.sessions.filter(s => !overdueSet.has(s));

  const lastDay = examBoundary(plan);
  const days = Array.from(new Set(plan.sessions.map(s => s?.date).filter(isIsoDate)))
    .filter(d => d >= today && d < lastDay)
    .sort();
  const used = new Map<string, number>();
  for (const s of stay) {
    if (s && isIsoDate(s.date)) used.set(s.date, (used.get(s.date) || 0) + cleanMinutes(s.durationMinutes));
  }

  const placed: StudySession[] = [];
  let unplaced = 0;
  for (const s of overdue) {
    const minutes = cleanMinutes(s.durationMinutes);
    const day = days.find(d => (used.get(d) || 0) + minutes <= cap);
    if (!day) {
      unplaced += 1;
      placed.push(s); // تفضل في مكانها (متأجلة) بدل ما تختفي
      continue;
    }
    used.set(day, (used.get(day) || 0) + minutes);
    placed.push({ ...s, date: day, dayIndex: dayIndexOf(plan, day) });
  }

  return {
    plan: { ...plan, sessions: sortSessions([...stay, ...placed]) },
    moved: overdue.length - unplaced,
    unplaced
  };
};

/**
 * المرحلة التانية: إعادة ترتيب اللي فاضل من النهارده بترتيبه الأصلي.
 * المتأجل بياخد الأولوية، والجلسات الجاية بتتزحزح لقدام عند اللزوم.
 */
const repackRemaining = (
  plan: GeneratedPlan,
  today: string,
  options: RescheduleOptions
): RescheduleResult | null => {
  const cap = dailyCap(plan);
  const lastDay = examBoundary(plan);

  let days: string[];
  if (Array.isArray(options.daysOff)) {
    days = [];
    // سقف توليد الأيام: تاريخ امتحان بعيد جدًا (أو غايب = 9999) كان بيولّد
    // ملايين الأيام ويجمّد الشاشة. ١٠٠٠٠ يوم أكتر من أي خطة مدرسية بكتير،
    // واللي ما يلاقيش مكان جوّاهم بيتحسب unplaced بصراحة زي ما هو.
    const generationEnd = [lastDay, addDays(today, 10_000)].sort()[0];
    for (let date = today; date < generationEnd; date = addDays(date, 1)) {
      const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
      if (!options.daysOff.includes(weekday)) days.push(date);
    }
  } else {
    days = Array.from(new Set(plan.sessions.map(s => s?.date).filter(isIsoDate)))
      .filter(d => d >= today && d < lastDay)
      .sort();
  }
  if (days.length === 0) return null;

  const queue = sortSessions(
    plan.sessions.filter(
      s => s && !s.isCompleted && s.kind !== 'mock' && isIsoDate(s.date) && s.date < lastDay
    )
  );
  const queueSet = new Set(queue);
  const stay = plan.sessions.filter(s => !queueSet.has(s));

  // اللي خلص والامتحان التجريبي ثابتين وبياكلوا من سقف يومهم
  const used = new Map<string, number>();
  for (const s of stay) {
    if (s && isIsoDate(s.date) && s.date >= today && s.date < lastDay) {
      used.set(s.date, (used.get(s.date) || 0) + cleanMinutes(s.durationMinutes));
    }
  }

  const placed: StudySession[] = [];
  let unplaced = 0;
  let moved = 0;
  let cursor = 0; // ترتيب الدروس بيتحفظ: مفيش جلسة بتتحط قبل اللي قبلها
  for (const s of queue) {
    const minutes = cleanMinutes(s.durationMinutes);
    const earliest = s.date > today ? s.date : today;
    let dayIdx = cursor;
    while (dayIdx < days.length && days[dayIdx] < earliest) dayIdx++;
    let chosen = -1;
    for (let i = dayIdx; i < days.length; i++) {
      const dayUsed = used.get(days[i]) || 0;
      // جلسة أطول من سقف اليوم بتتحط لوحدها في يوم فاضي (زي ما المخطط بيعمل)
      if (dayUsed + minutes <= cap || dayUsed === 0) {
        chosen = i;
        break;
      }
    }
    if (chosen === -1) {
      unplaced += 1;
      placed.push(s); // بتفضل ظاهرة في مكانها بدل ما تختفي
      continue;
    }
    cursor = chosen;
    const day = days[chosen];
    used.set(day, (used.get(day) || 0) + minutes);
    if (day !== s.date) moved += 1;
    placed.push(day === s.date ? s : { ...s, date: day, dayIndex: dayIndexOf(plan, day) });
  }

  return { plan: { ...plan, sessions: sortSessions([...stay, ...placed]) }, moved, unplaced };
};

export const rescheduleOverdue = (
  plan: GeneratedPlan,
  today: string,
  options: RescheduleOptions = {}
): RescheduleResult => {
  // خطة/تاريخ بايظ: نرجّع الخطة زي ما هي بدل ما نقع أو نخترع تواريخ
  if (!plan || !Array.isArray(plan.sessions) || !isIsoDate(today)) {
    return { plan, moved: 0, unplaced: 0 };
  }
  const opts = options && typeof options === 'object' ? options : {};
  const overdue = sortSessions(overdueSessions(plan, today));
  if (overdue.length === 0) return { plan, moved: 0, unplaced: 0 };

  const fitted = fitIntoFreeSpace(plan, today, overdue);
  if (fitted.unplaced === 0) return fitted;

  const repacked = repackRemaining(plan, today, opts);
  // إعادة الترتيب بتتقدّم بس لو حطّت جلسات أكتر (أو نفس العدد مع أولوية
  // للمتأجل) — غير كده بنحتفظ بنتيجة المساحة الفاضية
  return repacked && repacked.unplaced <= fitted.unplaced ? repacked : fitted;
};
