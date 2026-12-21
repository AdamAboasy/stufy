/**
 * إنذار مبكر: الطالب وقف ٣ أيام مذاكرة أو أكتر، أو متأخر عن خطته بشكل واضح.
 * =======================================================================
 * منطق نقي بيتختبر. المصادر الحقيقية بس:
 *  - إتمام الجلسات (`completedAt`، وللقديم تاريخ الجلسة — نفس قاعدة streak.ts)
 *  - نتائج اختبارات الدروس (`quizResults[].at`) كنشاط مذاكرة فعلي
 * فتح التطبيق لوحده (`lastActivity`) مش بيتحسب مذاكرة، فمش بيصفّر الإنذار.
 *
 * قاعدة العرض (قرار آدم ٢٠/١٢/٢٠٢٦): الإنذار بيروح لولي الأمر لو متابعة
 * ولي الأمر مشمولة في باقة الطالب، ولو مش مشمولة بيظهر للطالب نفسه.
 * مش بيروح للمدرس: المدرس بيراجع وبيضيف أسئلة بس ومش مربوط بالطلبة.
 * ومفيش أي رسالة بتتبعت من عندنا؛ أقصى حاجة نص واتساب جاهز ولي الأمر
 * يضغطه بنفسه (نفس نمط دعوة ولي الأمر).
 *
 * «أيام التوقف» بتتعد أيام مذاكرة بس: أيام الراحة (`daysOff`) ما بتتحسبش،
 * ولو أيام الراحة مش معروفة بنستنتج يوم المذاكرة من وجود جلسات مجدولة فيه.
 * النهارده بيتحسب لو يوم مذاكرة ولسه مفيش نشاط، عشان الإنذار يلحق بدري
 * في اليوم التالت مش بعد ما يخلص.
 */
import type { StudySession } from '../types/index.ts';
import { studyActivityDays } from './streak.ts';
import { weaknessAudience, type WeaknessAudience, type WeaknessPlanHolder } from './lessonWeakness.ts';

/** مين اللي يشوف الإنذار: ولي الأمر لو مشمول في الباقة، وإلا الطالب نفسه (نفس قاعدة نقاط الضعف) */
export type EarlyWarningAudience = WeaknessAudience;
export const earlyWarningAudience = (
  student: WeaknessPlanHolder | null | undefined,
  now: number = Date.now()
): EarlyWarningAudience => weaknessAudience(student, now);

/** التوقف بيبدأ يبقى إنذار من كام يوم مذاكرة من غير نشاط */
export const STOPPED_WARN_STUDY_DAYS = 3;
/** ومن كام يوم بيبقى الإنذار أشد */
export const STOPPED_HIGH_STUDY_DAYS = 7;
/** التأخر بيبقى إنذار لما الجلسات الفايتة توصل لكده… */
export const BEHIND_MIN_OVERDUE = 3;
/** …وتبقى النسبة دي على الأقل من اللي كان مفروض يخلص لحد امبارح */
export const BEHIND_MIN_PERCENT = 20;
/** تأخر شديد: جلسات فايتة كتير أو نص اللي فات ما خلصش */
export const BEHIND_HIGH_OVERDUE = 10;
export const BEHIND_HIGH_PERCENT = 50;

export type EarlyWarningStatus = 'ok' | 'stopped' | 'behind';
export type EarlyWarningSeverity = 'none' | 'warn' | 'high';

export interface EarlyWarningNextStep {
  sessionId: string;
  titleAr: string;
  title: string;
  durationMinutes: number;
  date: string;
  kind: 'today' | 'overdue' | 'upcoming';
}

export interface EarlyWarning {
  status: EarlyWarningStatus;
  severity: EarlyWarningSeverity;
  /** فيه خطة بجلسات صالحة أصلًا؟ من غيرها مفيش إنذار ولا كارت */
  hasPlan: boolean;
  /** الخطة كلها خلصت */
  planCompleted: boolean;
  isStopped: boolean;
  isBehind: boolean;
  /** أيام مذاكرة عدّت من آخر نشاط (شاملة النهارده لو يوم مذاكرة ولسه فاضي) */
  studyDaysSinceActivity: number;
  /** آخر يوم نشاط مذاكرة فعلي، أو null لو عمره ما بدأ */
  lastActiveDate: string | null;
  /** عمره ما سجّل أي نشاط مذاكرة لحد دلوقتي */
  neverStarted: boolean;
  /** جلسات تاريخها عدّى ولسه ما خلصتش */
  overdueSessions: number;
  /** جلسات كان مفروض تخلص قبل النهارده */
  dueSessions: number;
  /** نسبة الفايت من اللي كان مفروض يخلص (٠–١٠٠) */
  behindPercent: number;
  /** أصغر خطوة جاية: أصغر جلسة النهارده، وإلا أصغر متأجلة، وإلا أقرب جاية */
  nextStep: EarlyWarningNextStep | null;
}

export interface EarlyWarningInput {
  sessions: StudySession[] | null | undefined;
  /** النهارده YYYY-MM-DD محلي */
  today: string;
  /** أيام راحة الطالب 0=الأحد .. 6=السبت. undefined = مش معروفة، بنستنتج من الجدول */
  daysOff?: number[] | null;
  /** بداية الخطة YYYY-MM-DD لو معروفة (بتفرق مع اللي عمره ما بدأ) */
  planStartDate?: string | null;
  /** تواريخ نشاط مذاكرة إضافية (نتائج اختبارات الدروس مثلًا) ISO أو YYYY-MM-DD */
  activityDates?: (string | null | undefined)[] | null;
}

const DAY_MS = 86_400_000;

/** تاريخ ISO حقيقي مش بس شكله صح (٢٠٢٦-٠٢-٣٠ مش تاريخ) */
const isIsoDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
};

const addDays = (iso: string, n: number): string =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const weekdayOf = (iso: string): number => new Date(`${iso}T00:00:00Z`).getUTCDay();

const OK: EarlyWarning = {
  status: 'ok',
  severity: 'none',
  hasPlan: false,
  planCompleted: false,
  isStopped: false,
  isBehind: false,
  studyDaysSinceActivity: 0,
  lastActiveDate: null,
  neverStarted: false,
  overdueSessions: 0,
  dueSessions: 0,
  behindPercent: 0,
  nextStep: null
};

export const computeEarlyWarning = (input: EarlyWarningInput): EarlyWarning => {
  if (!input || typeof input !== 'object') return { ...OK };
  const { today } = input;
  if (!isIsoDate(today)) return { ...OK };

  const sessions = (Array.isArray(input.sessions) ? input.sessions : []).filter(s =>
    isIsoDate(s?.date)
  );
  if (sessions.length === 0) return { ...OK };

  const open = sessions.filter(s => !s.isCompleted);
  const planCompleted = open.length === 0;

  // نشاط المذاكرة الفعلي لحد النهارده (المستقبل بيتلغي: تاريخ غلط مش نشاط)
  const activity = studyActivityDays(sessions);
  for (const raw of Array.isArray(input.activityDates) ? input.activityDates : []) {
    if (typeof raw !== 'string' || !raw) continue;
    // نتيجة الاختبار بتتسجل ISO بـUTC: اليوم اللي يهم هو يوم الطالب المحلي،
    // فاختبار ١٢:٣٠ بعد نص الليل في القاهرة بيتحسب النهارده مش امبارح.
    let day = raw.slice(0, 10);
    if (raw.includes('T')) {
      const at = new Date(raw);
      if (!Number.isNaN(at.getTime())) {
        const m = `${at.getMonth() + 1}`.padStart(2, '0');
        const d = `${at.getDate()}`.padStart(2, '0');
        day = `${at.getFullYear()}-${m}-${d}`;
      }
    }
    if (isIsoDate(day)) activity.add(day);
  }
  const pastActivity = [...activity].filter(d => d <= today).sort();
  const lastActiveDate = pastActivity.length ? pastActivity[pastActivity.length - 1] : null;
  const neverStarted = lastActiveDate === null;

  // يوم المذاكرة: مش يوم راحة معروف، ولو الراحة مش معروفة يبقى يوم فيه جلسات
  const rest = Array.isArray(input.daysOff)
    ? new Set(input.daysOff.filter(d => Number.isInteger(d) && d >= 0 && d <= 6))
    : null;
  const scheduledDays = new Set(sessions.map(s => s.date));
  const isStudyDay = (iso: string): boolean =>
    rest ? !rest.has(weekdayOf(iso)) : scheduledDays.has(iso);

  // أيام المذاكرة من آخر نشاط لحد النهارده. اللي عمره ما بدأ بنعدّ من
  // بداية الخطة (أو أول جلسة) عشان «لسه ما بدأش من أسبوع» ما يعدّيش ساكت،
  // بس الطالب الجديد اللي خطته بدأت امبارح أو لسه هتبدأ مش بيتنذر.
  let studyDaysSinceActivity = 0;
  if (!planCompleted) {
    const firstSession = sessions.map(s => s.date).sort()[0];
    const start = isIsoDate(input.planStartDate) ? input.planStartDate : firstSession;
    const from = lastActiveDate ? addDays(lastActiveDate, 1) : start < firstSession ? start : firstSession;
    if (from <= today) {
      if (rest) {
        // حساب مباشر مش مسح يوم يوم: توقف سنين كان بيتحسب ٤٠٠ بس
        // والرسالة تقول رقم غلط، والمسح نفسه بطيء على تاريخ قديم
        const span =
          Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
        const studyPerWeek = 7 - rest.size;
        studyDaysSinceActivity = Math.floor(span / 7) * studyPerWeek;
        for (let i = Math.floor(span / 7) * 7; i < span; i++) {
          if (isStudyDay(addDays(from, i))) studyDaysSinceActivity += 1;
        }
      } else {
        // أيام المذاكرة مستنتجة من الجدول: عددها محكوم بعدد الجلسات
        for (const day of scheduledDays) {
          if (day >= from && day <= today) studyDaysSinceActivity += 1;
        }
      }
    }
  }

  const due = sessions.filter(s => s.date < today);
  const overdueSessions = due.filter(s => !s.isCompleted).length;
  const behindPercent = due.length ? Math.round((overdueSessions / due.length) * 100) : 0;

  const isStopped = !planCompleted && studyDaysSinceActivity >= STOPPED_WARN_STUDY_DAYS;
  const isBehind =
    !planCompleted &&
    overdueSessions >= BEHIND_MIN_OVERDUE &&
    behindPercent >= BEHIND_MIN_PERCENT;

  const severity: EarlyWarningSeverity =
    !isStopped && !isBehind
      ? 'none'
      : studyDaysSinceActivity >= STOPPED_HIGH_STUDY_DAYS ||
          overdueSessions >= BEHIND_HIGH_OVERDUE ||
          (isBehind && behindPercent >= BEHIND_HIGH_PERCENT)
        ? 'high'
        : 'warn';

  // دقايق بايظة (سالب/NaN) مش «أصغر خطوة»: بتتحسب صفر وبتخسر قدام الحقيقي
  const cleanMinutes = (value: unknown): number => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : Number.POSITIVE_INFINITY;
  };
  const idOf = (s: StudySession): string => (typeof s?.id === 'string' ? s.id : '');
  const smallest = (list: StudySession[]): StudySession | undefined =>
    [...list].sort(
      (a, b) =>
        cleanMinutes(a.durationMinutes) - cleanMinutes(b.durationMinutes) ||
        a.date.localeCompare(b.date) ||
        idOf(a).localeCompare(idOf(b))
    )[0];
  // الجاية: الأقرب تاريخًا الأول (وبعدين الأصغر)، مش أصغر جلسة في المستقبل كله
  const nearestUpcoming = [...open.filter(s => s.date > today)].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      cleanMinutes(a.durationMinutes) - cleanMinutes(b.durationMinutes) ||
      idOf(a).localeCompare(idOf(b))
  )[0];
  const stepSession =
    smallest(open.filter(s => s.date === today)) ||
    smallest(open.filter(s => s.date < today)) ||
    nearestUpcoming;
  const nextStep: EarlyWarningNextStep | null = stepSession
    ? {
        sessionId: stepSession.id,
        titleAr: stepSession.titleAr || stepSession.title || '',
        title: stepSession.title || stepSession.titleAr || '',
        durationMinutes: Number.isFinite(stepSession.durationMinutes)
          ? Math.min(24 * 60, Math.max(0, Math.round(stepSession.durationMinutes)))
          : 0,
        date: stepSession.date,
        kind: stepSession.date === today ? 'today' : stepSession.date < today ? 'overdue' : 'upcoming'
      }
    : null;

  return {
    status: isStopped ? 'stopped' : isBehind ? 'behind' : 'ok',
    severity,
    hasPlan: true,
    planCompleted,
    isStopped,
    isBehind,
    studyDaysSinceActivity,
    lastActiveDate,
    neverStarted,
    overdueSessions,
    dueSessions: due.length,
    behindPercent,
    nextStep
  };
};

/** «٣ أيام مذاكرة» / «يومين مذاكرة» بصيغة عربية سليمة */
const studyDaysLabel = (n: number, isArabic: boolean): string =>
  isArabic
    ? n === 1
      ? 'يوم مذاكرة واحد'
      : n === 2
        ? 'يومين مذاكرة'
        : n <= 10
          ? `${n} أيام مذاكرة`
          : `${n} يوم مذاكرة`
    : n === 1
      ? '1 study day'
      : `${n} study days`;

const sessionsLabel = (n: number, isArabic: boolean): string =>
  isArabic
    ? n === 1
      ? 'جلسة واحدة'
      : n === 2
        ? 'جلستين'
        : n <= 10
          ? `${n} جلسات`
          : `${n} جلسة`
    : n === 1
      ? '1 session'
      : `${n} sessions`;

/**
 * جملة الإنذار: هادية وصريحة بالأرقام، من غير تأنيب، وآخرها خطوة واحدة صغيرة.
 * لولي الأمر بصيغة الغائب، وللطالب بصيغة المخاطب. دي نفس الجملة اللي بتروح
 * في نص الواتساب الجاهز لو ولي الأمر اختار يبعتها بنفسه.
 */
export const earlyWarningMessage = (
  warning: EarlyWarning,
  audience: EarlyWarningAudience,
  isArabic: boolean,
  studentName = ''
): string => {
  if (!warning || typeof warning !== 'object') return '';
  if (warning.status === 'ok') {
    if (warning.planCompleted) {
      return isArabic
        ? 'الخطة خلصت كلها. مفيش جلسات فاضلة.'
        : 'The plan is fully done. No sessions left.';
    }
    return audience === 'guardian'
      ? isArabic
        ? 'المذاكرة ماشية على الخطة، ومفيش توقف يستاهل ملاحظة دلوقتي.'
        : 'Study is on plan, with no stop worth flagging right now.'
      : isArabic
        ? 'إنت ماشي على خطتك. كمّل بهدوء.'
        : 'You are on plan. Keep a calm pace.';
  }

  const name = typeof studentName === 'string' ? studentName.trim() : '';
  const step = warning.nextStep;
  const stepTitle = step ? (isArabic ? step.titleAr : step.title) : '';
  const stepText = step
    ? isArabic
      ? `أصغر خطوة جاية: جلسة «${stepTitle}»${step.durationMinutes ? ` (${step.durationMinutes} دقيقة)` : ''}${step.kind === 'upcoming' ? ` يوم ${step.date}` : ' النهارده'}.`
      : `Smallest next step: "${stepTitle}"${step.durationMinutes ? ` (${step.durationMinutes} min)` : ''}${step.kind === 'upcoming' ? ` on ${step.date}` : ' today'}.`
    : '';

  const facts: string[] = [];
  if (warning.isStopped) {
    facts.push(
      warning.neverStarted
        ? isArabic
          ? `لسه ما بدأش أول جلسة، وعدّى ${studyDaysLabel(warning.studyDaysSinceActivity, true)} من بداية الخطة`
          : `has not started the first session yet, ${studyDaysLabel(warning.studyDaysSinceActivity, false)} into the plan`
        : isArabic
          ? `آخر مذاكرة متسجلة من ${studyDaysLabel(warning.studyDaysSinceActivity, true)}`
          : `last recorded study was ${studyDaysLabel(warning.studyDaysSinceActivity, false)} ago`
    );
  }
  if (warning.isBehind) {
    facts.push(
      isArabic
        ? `وفيه ${sessionsLabel(warning.overdueSessions, true)} فايتة من غير ما تخلص (${warning.behindPercent}٪ من اللي كان مفروض يخلص)`
        : `${sessionsLabel(warning.overdueSessions, false)} overdue (${warning.behindPercent}% of what should be done)`
    );
  }

  if (audience === 'guardian') {
    const who = name || (isArabic ? 'الطالب' : 'The student');
    return isArabic
      ? `ملاحظة هادية عن ${who}: ${facts.join('، ')}. ده بيحصل، والمهم الرجوع يبقى بخطوة صغيرة مش بضغط. ${stepText} الجلسات المتأجلة بتتوزع على الأيام الجاية في الخطة.`
      : `A calm note about ${who}: ${facts.join(', ')}. This happens; what matters is coming back with one small step, not pressure. ${stepText} Postponed sessions are spread over the coming days in the plan.`;
  }

  // للطالب نفسه: نفس الأرقام بصيغة المخاطب، من غير لوم
  const selfFacts: string[] = [];
  if (warning.isStopped) {
    selfFacts.push(
      warning.neverStarted
        ? isArabic
          ? `لسه ما بدأتش أول جلسة، وعدّى ${studyDaysLabel(warning.studyDaysSinceActivity, true)} من بداية خطتك`
          : `you have not started your first session yet, ${studyDaysLabel(warning.studyDaysSinceActivity, false)} into your plan`
        : isArabic
          ? `آخر مذاكرة سجلتها من ${studyDaysLabel(warning.studyDaysSinceActivity, true)}`
          : `your last recorded study was ${studyDaysLabel(warning.studyDaysSinceActivity, false)} ago`
    );
  }
  if (warning.isBehind) {
    selfFacts.push(
      isArabic
        ? `وفيه ${sessionsLabel(warning.overdueSessions, true)} فايتة (${warning.behindPercent}٪ من اللي كان مفروض يخلص)`
        : `${sessionsLabel(warning.overdueSessions, false)} overdue (${warning.behindPercent}% of what should be done)`
    );
  }
  return isArabic
    ? `وقفنا شوية، وده عادي: ${selfFacts.join('، ')}. مش لازم تعوّض كله مرة واحدة. ${stepText} والمتأجل بيترتب على الأيام الجاية.`
    : `A pause is normal: ${selfFacts.join(', ')}. You do not need to catch up all at once. ${stepText} The rest is spread over the coming days.`;
};
