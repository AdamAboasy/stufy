/**
 * خطة إنقاذ ٧ أيام: لما الطالب يتأخر/يقف أو الامتحان يقرب، بنرتّب
 * الأسبوع الجاي بالأولوية بدل ما الخطة تفضل ماشية بترتيبها العادي
 * والمتأجل والضعيف يتراكموا ورا.
 *
 * الأولوية (بالترتيب ده):
 *  1) متأجلة: جلسة تاريخها عدّى ولسه ما خلصتش (الأقدم الأول).
 *  2) ضعيفة: جلسة جاية لدرس آخر اختبار ليه أقل من ٧٠٪ (الأضعف الأول)،
 *     وبتتقرّب من معادها لو في حدود ٢١ يوم.
 *  3) مراجعة مستحقة: مراجعة متباعدة معادها في الأسبوع ده أو عدّى.
 *
 * قواعد ثابتة:
 * - معاينة بس: الدالة بترجع الخطة بعد الإنقاذ من غير ما تكتب حاجة؛
 *   التطبيق بيحصل بس لما الطالب يأكّد، والخطة الأصلية ما بتتمسحش.
 * - مفيش جلسة بتضيع ولا بتتكرر: اللي بيطلع من الأسبوع عشان يفضّي مكان
 *   للأولوية بيتنقل لأقرب يوم مذاكرة بعد الأسبوع فيه مكان، ولو ملقاش
 *   مكان قبل الامتحان بيفضل في مكانه وبيتحسب في `overflowDays` بصراحة.
 * - مفيش يوم راحة بيتحط عليه جلسة، ومفيش يوم بيعدّي سقف الوقت اليومي
 *   إلا في حالة الـoverflow اللي بنقولها للطالب.
 * - الامتحان التجريبي والجلسات اللي خلصت ثابتين في أماكنهم.
 * - الدرس الضعيف اللي مالوش جلسة جاية في الخطة ما بنخترعلوش جلسة؛
 *   بيظهر في `unmatchedWeak` والواجهة بتقوله بصراحة.
 *
 * ربط الدرس الضعيف بالجلسة (`sessionsForWeakLesson` في
 * lessonWeakness.ts): بالهوية الأول — جلسة الدرس ومراجعتها المتباعدة
 * شايلين `lessonId` المنهج، ونتيجة اختبار الجلسة شايلة نفس الهوية —
 * ولو مفيش جلسة بالهوية (خطة قديمة أو نتيجة من صفحة الأسئلة) بنقع
 * على مطابقة عنوان الدرس جوّه عنوان الجلسة زي ما كنا.
 *
 * Pure module — unit-tested with node --test.
 */
import type { GeneratedPlan, QuizResult, StudySession } from '../types/index.ts';
import { sessionsForWeakLesson, weakLessons, type LessonWeakness } from './lessonWeakness.ts';
import type { EarlyWarning } from './earlyWarning.ts';

/** طول نافذة الإنقاذ بالأيام (شاملة النهارده) */
export const RESCUE_WINDOW_DAYS = 7;
/** الامتحان «قريب» ويستاهل إنقاذ من كام يوم */
export const RESCUE_EXAM_SOON_DAYS = 21;
/** أبعد جلسة ضعيفة ممكن تتقرّب للأسبوع ده (عشان ترتيب المنهج ما يتكسرش) */
export const RESCUE_WEAK_PULL_DAYS = 21;

export type RescueReason = 'overdue' | 'weak' | 'review-due';
export type RescueTrigger = 'stopped' | 'behind' | 'overdue' | 'weak' | 'review-due' | 'exam-soon';

export interface RescueItem {
  sessionId: string;
  titleAr: string;
  title: string;
  minutes: number;
  /** تاريخ الجلسة قبل الإنقاذ */
  fromDate: string;
  /** تاريخها في خطة الإنقاذ (نفس fromDate لو ما اتحركتش) */
  toDate: string;
  reasons: RescueReason[];
  /** نسبة آخر اختبار للدرس الضعيف، لو السبب ضعف */
  weakPercent?: number;
}

export interface RescueDay {
  date: string;
  isRestDay: boolean;
  /** جلسات الأولوية المحطوطة في اليوم ده */
  items: RescueItem[];
  /** إجمالي دقايق اليوم بعد الإنقاذ (شامل الثابت واللي فضل مكانه) */
  totalMinutes: number;
}

export interface RescueDisplaced {
  sessionId: string;
  titleAr: string;
  title: string;
  minutes: number;
  fromDate: string;
  toDate: string;
}

export interface RescuePreview {
  /** فيه سبب حقيقي للإنقاذ؟ (توقف/تأخر/متأجل/ضعيف/مراجعة مستحقة/امتحان قريب) */
  needed: boolean;
  triggers: RescueTrigger[];
  windowStart: string;
  /** آخر يوم في النافذة (قبل الامتحان دايمًا) */
  windowEnd: string;
  examDaysLeft: number | null;
  days: RescueDay[];
  /** جلسات أولوية دخلت الأسبوع (اتحركت أو فضلت في مكانها جواه) */
  placed: RescueItem[];
  /** جلسات أولوية ملقتش مكان في الأسبوع وفضلت في معادها الأصلي */
  notFitted: RescueItem[];
  /** جلسات عادية طلعت من الأسبوع عشان تفضّي مكان، وراحت فين */
  displaced: RescueDisplaced[];
  /** دروس ضعيفة مالها جلسة جاية تتقرّب — بنقولها ومش بنخترع جلسة */
  unmatchedWeak: LessonWeakness[];
  /** أيام عدّت سقف الوقت لأن جلسة ملقتش مكان تاني قبل الامتحان */
  overflowDays: string[];
  /** الخطة بعد تطبيق الإنقاذ (نفس الخطة الأصلية لو مفيش تغيير) */
  plan: GeneratedPlan;
  changed: boolean;
}

export interface RescueInput {
  plan: GeneratedPlan | null | undefined;
  today: string;
  /** أيام راحة الطالب 0=الأحد .. 6=السبت. undefined = بنستخدم أيام الخطة بس */
  daysOff?: number[] | null;
  quizResults?: QuizResult[] | null;
  /** إنذار مبكر محسوب بره (earlyWarning.ts) لو متاح */
  warning?: EarlyWarning | null;
}

const DAY_MS = 86_400_000;

const isIsoDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
};

const addDays = (iso: string, n: number): string =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const weekdayOf = (iso: string): number => new Date(`${iso}T00:00:00Z`).getUTCDay();
const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

const REASON_RANK: Record<RescueReason, number> = { overdue: 0, weak: 1, 'review-due': 2 };

/** دقايق صالحة للحساب: سالب/Infinity من بيانات بايظة ما تسممش سقف اليوم */
const cleanMinutes = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(24 * 60, Math.max(0, n)) : 0;
};

const idOf = (s: StudySession): string => (typeof s?.id === 'string' ? s.id : '');

interface Candidate {
  session: StudySession;
  reasons: RescueReason[];
  weakPercent?: number;
}

export const buildRescuePlan = (input: RescueInput): RescuePreview => {
  const today = input && typeof input === 'object' ? input.today : '';
  const empty = (plan: GeneratedPlan): RescuePreview => ({
    needed: false,
    triggers: [],
    windowStart: today,
    windowEnd: isIsoDate(today) ? addDays(today, RESCUE_WINDOW_DAYS - 1) : today,
    examDaysLeft: null,
    days: [],
    placed: [],
    notFitted: [],
    displaced: [],
    unmatchedWeak: [],
    overflowDays: [],
    plan,
    changed: false
  });

  const plan = input && typeof input === 'object' ? input.plan : null;
  if (!plan || !isIsoDate(today) || !Array.isArray(plan.sessions)) {
    return empty(plan as GeneratedPlan);
  }

  const sessions = plan.sessions.filter(s => s && isIsoDate(s.date));
  const examDate = isIsoDate(plan.examDate) ? plan.examDate : null;
  const examDaysLeft = examDate ? daysBetween(today, examDate) : null;
  const examSoon = examDaysLeft !== null && examDaysLeft >= 0 && examDaysLeft <= RESCUE_EXAM_SOON_DAYS;

  const windowEndRaw = addDays(today, RESCUE_WINDOW_DAYS - 1);
  const windowEnd = examDate && addDays(examDate, -1) < windowEndRaw ? addDays(examDate, -1) : windowEndRaw;

  const weak = weakLessons(input.quizResults);
  const open = sessions.filter(s => !s.isCompleted && s.kind !== 'mock');
  const pullHorizon = addDays(today, RESCUE_WEAK_PULL_DAYS);

  // تجميع أسباب الأولوية لكل جلسة — بالهوية مش بالـid: جلستين بنفس الـid
  // (بيانات بايظة) كل واحدة تتحسب وتتحرك لوحدها، مش واحدة بسعر الاتنين
  const bySession = new Map<StudySession, Candidate>();
  const addCandidate = (session: StudySession, reason: RescueReason, weakPercent?: number) => {
    const existing = bySession.get(session);
    if (existing) {
      if (!existing.reasons.includes(reason)) existing.reasons.push(reason);
      if (weakPercent !== undefined) {
        existing.weakPercent = Math.min(existing.weakPercent ?? weakPercent, weakPercent);
      }
    } else {
      bySession.set(session, { session, reasons: [reason], weakPercent });
    }
  };

  for (const s of open) {
    if (s.date < today) addCandidate(s, s.spacedReviewOf ? 'review-due' : 'overdue');
    else if (s.spacedReviewOf && s.date <= windowEnd) addCandidate(s, 'review-due');
  }

  const matchedWeakIds = new Set<string>();
  const pullWindow = open.filter(s => s.date <= pullHorizon && (!examDate || s.date < examDate));
  for (const lesson of weak) {
    const matches = sessionsForWeakLesson(pullWindow, lesson).sort(
      (a, b) => a.date.localeCompare(b.date) || idOf(a).localeCompare(idOf(b))
    );
    // المتأجلة من نفس الدرس بتتوسم ضعيفة كمان، وأقرب جلسة جاية بتتقرّب
    const targets = [
      ...matches.filter(s => s.date < today),
      ...matches.filter(s => s.date >= today).slice(0, 1)
    ];
    if (targets.length > 0) {
      matchedWeakIds.add(lesson.lessonId);
      for (const match of targets) addCandidate(match, 'weak', lesson.latestPercent);
    }
  }
  const unmatchedWeak = weak.filter(l => !matchedWeakIds.has(l.lessonId));

  const triggers: RescueTrigger[] = [];
  if (input.warning?.isStopped) triggers.push('stopped');
  if (input.warning?.isBehind) triggers.push('behind');
  const candidates = [...bySession.values()];
  if (candidates.some(c => c.reasons.includes('overdue'))) triggers.push('overdue');
  if (candidates.some(c => c.reasons.includes('weak'))) triggers.push('weak');
  if (candidates.some(c => c.reasons.includes('review-due'))) triggers.push('review-due');
  if (examSoon) triggers.push('exam-soon');

  const needed = triggers.length > 0 && windowEnd >= today;
  if (!needed || candidates.length === 0) {
    // امتحان قريب من غير أي جلسة أولوية: مفيش حاجة نرتّبها، بنقول كده
    return { ...empty(plan), needed: false, triggers, windowEnd, examDaysLeft, unmatchedWeak };
  }

  candidates.sort((a, b) => {
    const rankA = Math.min(...a.reasons.map(r => REASON_RANK[r]));
    const rankB = Math.min(...b.reasons.map(r => REASON_RANK[r]));
    if (rankA !== rankB) return rankA - rankB;
    if (rankA === REASON_RANK.weak) {
      const byPercent = (a.weakPercent ?? 100) - (b.weakPercent ?? 100);
      if (byPercent !== 0) return byPercent;
    }
    return a.session.date.localeCompare(b.session.date) || idOf(a.session).localeCompare(idOf(b.session));
  });

  // أيام المذاكرة في النافذة
  const rest = Array.isArray(input.daysOff)
    ? new Set(input.daysOff.filter(d => Number.isInteger(d) && d >= 0 && d <= 6))
    : null;
  const planDates = new Set(sessions.map(s => s.date));
  const isStudyDay = (iso: string): boolean =>
    rest ? !rest.has(weekdayOf(iso)) : planDates.has(iso);

  const windowDays: string[] = [];
  for (let d = today; d <= windowEnd; d = addDays(d, 1)) windowDays.push(d);
  const studyWindowDays = windowDays.filter(isStudyDay);

  const cap = Math.max(30, Number.isFinite(Number(plan.dailyMinutes)) ? Number(plan.dailyMinutes) : 0);
  const candidateSet = new Set(candidates.map(c => c.session));

  // الحمل الثابت: اللي خلص والامتحان التجريبي، في أي يوم
  const fixedLoad = new Map<string, number>();
  for (const s of sessions) {
    if (s.isCompleted || s.kind === 'mock') {
      fixedLoad.set(s.date, (fixedLoad.get(s.date) || 0) + cleanMinutes(s.durationMinutes));
    }
  }
  const used = new Map<string, number>(fixedLoad);
  const fits = (date: string, minutes: number): boolean => {
    const load = used.get(date) || 0;
    // جلسة أطول من سقف اليوم بتتحط لوحدها في يوم فاضي (زي reschedule)
    return load + minutes <= cap || load === 0;
  };
  const book = (date: string, minutes: number) => used.set(date, (used.get(date) || 0) + minutes);

  const newDate = new Map<StudySession, string>();
  const placed: RescueItem[] = [];
  const notFitted: RescueItem[] = [];
  const overflowDays: string[] = [];
  const toItem = (c: Candidate, toDate: string): RescueItem => ({
    sessionId: c.session.id,
    titleAr: c.session.titleAr || c.session.title,
    title: c.session.title || c.session.titleAr,
    minutes: cleanMinutes(c.session.durationMinutes),
    fromDate: c.session.date,
    toDate,
    reasons: [...c.reasons].sort((a, b) => REASON_RANK[a] - REASON_RANK[b]),
    ...(c.weakPercent !== undefined ? { weakPercent: c.weakPercent } : {})
  });

  for (const c of candidates) {
    const minutes = cleanMinutes(c.session.durationMinutes);
    const day = studyWindowDays.find(d => fits(d, minutes));
    if (!day) {
      notFitted.push(toItem(c, c.session.date));
      // بتفضل في مكانها وبتاكل من سقف يومها لو جوّه النافذة
      if (c.session.date >= today && c.session.date <= windowEnd) {
        book(c.session.date, minutes);
        if ((used.get(c.session.date) || 0) > cap && !overflowDays.includes(c.session.date)) {
          overflowDays.push(c.session.date);
        }
      }
      continue;
    }
    book(day, minutes);
    newDate.set(c.session, day);
    placed.push(toItem(c, day));
  }

  // جلسات الأسبوع العادية: اللي يلاقي مكان يفضل، واللي لأ بيتنقل بعد الأسبوع
  const incumbents = open
    .filter(s => !candidateSet.has(s) && s.date >= today && s.date <= windowEnd)
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (Number.isFinite(a.dayIndex) ? a.dayIndex : 0) - (Number.isFinite(b.dayIndex) ? b.dayIndex : 0) ||
        idOf(a).localeCompare(idOf(b))
    );

  // حمل الأيام بعد الأسبوع (جلسات مش بتتحرك) عشان الترحيل يحترم السقف
  const incumbentSet = new Set(incumbents);
  for (const s of open) {
    if (candidateSet.has(s) || incumbentSet.has(s)) continue;
    if (s.date > windowEnd) book(s.date, cleanMinutes(s.durationMinutes));
  }

  const displaced: RescueDisplaced[] = [];
  // سقف البحث عن يوم بديل: تاريخ امتحان بعيد جدًا وكل الأيام راحة/مليانة
  // كان بيخلي البحث يمسح آلاف السنين لكل جلسة ويجمّد شاشة النهاردة.
  const lastDay = [examDate || addDays(windowEnd, 365), addDays(windowEnd, 730)].sort()[0];
  for (const s of incumbents) {
    const minutes = cleanMinutes(s.durationMinutes);
    if (fits(s.date, minutes) && isStudyDay(s.date)) {
      book(s.date, minutes);
      continue;
    }
    // أقرب يوم مذاكرة بعد الأسبوع فيه مكان وقبل الامتحان
    let target: string | null = null;
    for (let d = addDays(windowEnd, 1); d < lastDay; d = addDays(d, 1)) {
      if (!isStudyDay(d)) continue;
      if (fits(d, minutes)) {
        target = d;
        break;
      }
    }
    if (target) {
      book(target, minutes);
      newDate.set(s, target);
      displaced.push({
        sessionId: s.id,
        titleAr: s.titleAr || s.title,
        title: s.title || s.titleAr,
        minutes,
        fromDate: s.date,
        toDate: target
      });
    } else {
      // ملقتش مكان: بتفضل في يومها وبنقول إن اليوم ده فوق السقف
      book(s.date, minutes);
      if (!overflowDays.includes(s.date)) overflowDays.push(s.date);
    }
  }

  const dayIndexOf = (date: string, fallback: number): number => {
    if (!isIsoDate(plan.startDate)) return fallback;
    const diff = daysBetween(plan.startDate, date);
    return diff >= 0 ? diff : fallback;
  };

  let changed = false;
  const nextSessions = plan.sessions.map(s => {
    const date = s ? newDate.get(s) : undefined;
    if (!date || date === s.date) return s;
    changed = true;
    return { ...s, date, dayIndex: dayIndexOf(date, s.dayIndex) };
  });
  nextSessions.sort(
    (a, b) =>
      String(a?.date || '').localeCompare(String(b?.date || '')) ||
      (Number.isFinite(a?.dayIndex) ? a.dayIndex : 0) - (Number.isFinite(b?.dayIndex) ? b.dayIndex : 0) ||
      idOf(a).localeCompare(idOf(b))
  );

  const days: RescueDay[] = windowDays.map(date => ({
    date,
    isRestDay: !isStudyDay(date),
    items: placed.filter(i => i.toDate === date),
    totalMinutes: used.get(date) || 0
  }));

  return {
    needed: true,
    triggers,
    windowStart: today,
    windowEnd,
    examDaysLeft,
    days,
    placed,
    notFitted,
    displaced,
    unmatchedWeak,
    overflowDays,
    plan: changed ? { ...plan, sessions: nextSessions } : plan,
    changed
  };
};

/**
 * تراجع الإنقاذ: بيرجّع تواريخ الجلسات لما كانت قبل التطبيق، بس بيحافظ
 * على أي شغل حصل بعده (إتمام جلسة، رابط مصدر، مكان إنجاز، مراجعات
 * متباعدة اتجدولت) بدل ما يستبدل الخطة كلها بنسخة قديمة ويمسحه.
 */
export const undoRescuePlan = (current: GeneratedPlan, before: GeneratedPlan): GeneratedPlan => {
  // المطابقة بالـid وترتيب الظهور: جلستين بنفس الـid كل واحدة ترجع لتاريخها
  const queues = new Map<string, StudySession[]>();
  for (const s of Array.isArray(before?.sessions) ? before.sessions : []) {
    if (!s) continue;
    const list = queues.get(idOf(s)) || [];
    list.push(s);
    queues.set(idOf(s), list);
  }
  const sessions = (Array.isArray(current?.sessions) ? current.sessions : []).map(s => {
    const old = s ? queues.get(idOf(s))?.shift() : undefined;
    if (!old || old.date === s.date) return s;
    return { ...s, date: old.date, dayIndex: old.dayIndex };
  });
  sessions.sort(
    (a, b) =>
      String(a?.date || '').localeCompare(String(b?.date || '')) ||
      (Number.isFinite(a?.dayIndex) ? a.dayIndex : 0) - (Number.isFinite(b?.dayIndex) ? b.dayIndex : 0) ||
      idOf(a).localeCompare(idOf(b))
  );
  return { ...current, sessions };
};
