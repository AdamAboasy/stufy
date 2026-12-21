/**
 * عدّ تنازلي للامتحان + دخول شهر المراجعة الأخيرة
 * =================================================
 * الخطة نفسها بتتبني في `curriculumPlanner.ts` (دراسة، جولات مراجعة،
 * امتحان تجريبي)، والملف ده مش بيبني خطة تانية. هو بيجاوب بس:
 * فاضل كام يوم؟ إحنا في أنهي مرحلة؟ واللي فاضل محتاج إيقاع قد إيه
 * في يوم المذاكرة عشان يخلص قبل الامتحان؟
 *
 * - المراحل: مذاكرة عادية (أكتر من ٣٠ يوم)، شهر المراجعة الأخيرة
 *   (٨–٣٠ يوم)، أسبوع الامتحان (٠–٧ أيام، ويوم الامتحان نفسه جواه)،
 *   وعدّى (التاريخ فات). مفيش تاريخ صالح = `no-date` صريحة، مش صفر.
 * - «النهارده» بتتحسب بتوقيت القاهرة (`cairoTodayIso`)، وفرق الأيام
 *   حساب UTC على سلاسل YYYY-MM-DD، فتغيير التوقيت الصيفي في مصر
 *   ما يزوّدش يوم ولا ينقّصه.
 * - الإيقاع: الجلسات المفتوحة اللي تاريخها قبل الامتحان (المتأجلة
 *   داخلة) متقسمة على أيام المذاكرة اللي فاضلة بعد أيام الراحة.
 *   جلسة على يوم الامتحان أو بعده ما بتتحسبش في الإيقاع، وبتتقال
 *   لوحدها في `onOrAfterExam` بدل ما تتخبى.
 * - أولوية المواد موزونة بالدقايق اللي فاضلة فعلاً في الخطة،
 *   والمتأجل بياخد وزن زيادة. مفيش عندنا درجات مواد ولا صعوبة
 *   موثقة في بيانات المنهج، فمش بنخترع وزن درجات.
 *
 * Pure module — unit-tested with node --test.
 */
import type { StudySession } from '../types/index.ts';

/** شهر المراجعة الأخيرة بيبدأ من كام يوم قبل الامتحان */
export const FINAL_REVISION_DAYS = 30;
/** أسبوع الامتحان بيبدأ من كام يوم قبل الامتحان */
export const EXAM_WEEK_DAYS = 7;
/** المتأجل بيتحسب بوزن قد إيه زيادة في أولوية المادة */
export const OVERDUE_WEIGHT = 0.5;

const DAY_MS = 86_400_000;

/** تاريخ ISO صالح فعلاً (٢٠٢٦-٠٢-٣٠ مش صالح، مش بس شكله صح) */
export const isIsoDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
};

const addDays = (iso: string, n: number): string =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

const weekdayOf = (iso: string): number => new Date(`${iso}T00:00:00Z`).getUTCDay();

/**
 * النهارده بتوقيت القاهرة كسلسلة YYYY-MM-DD، مهما كان توقيت الجهاز.
 * طالب مسافر بره مصر لسه امتحانه وخطته على تاريخ مصر.
 */
// المنسّق بيتبني مرة واحدة: بناؤه لكل نتيجة اختبار كان بيخلي ملخص
// أسبوع على سجل ضخم ياخد ثواني (Intl غالي في البناء)
const cairoDayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

export const cairoTodayIso = (now: Date | number | string = new Date()): string => {
  // نص لازم يكون طابع ISO حقيقي: تاريخ مستحيل (31 فبراير) أو كلام حر
  // ما يتلفش ليوم تاني مخترع في حسابات الأسابيع والاختبارات
  if (typeof now === 'string') {
    const m = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.exec(now.trim());
    if (!m || !isIsoDate(m[1])) return '';
    if (m[2] !== undefined && (Number(m[2]) > 23 || Number(m[3]) > 59 || Number(m[4] || 0) > 59)) return '';
  }
  const d = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(d.getTime())) return '';
  const parts = cairoDayFormat.formatToParts(d);
  const get = (type: string) => parts.find(p => p.type === type)?.value || '';
  const iso = `${get('year')}-${get('month')}-${get('day')}`;
  return isIsoDate(iso) ? iso : '';
};

/** فرق الأيام بإشارة: موجب = الامتحان جاي، صفر = النهارده، سالب = عدّى. null لو أي تاريخ بايظ */
export const daysToExam = (todayIso: string, examIso: string): number | null => {
  if (!isIsoDate(todayIso) || !isIsoDate(examIso)) return null;
  return Math.round(
    (Date.parse(`${examIso}T00:00:00Z`) - Date.parse(`${todayIso}T00:00:00Z`)) / DAY_MS
  );
};

export type ExamPhase = 'no-date' | 'normal' | 'final-revision' | 'exam-week' | 'done';

export const examPhase = (daysLeft: number | null): ExamPhase => {
  if (daysLeft === null || !Number.isFinite(daysLeft)) return 'no-date';
  if (daysLeft < 0) return 'done';
  if (daysLeft <= EXAM_WEEK_DAYS) return 'exam-week';
  if (daysLeft <= FINAL_REVISION_DAYS) return 'final-revision';
  return 'normal';
};

export interface ExamCandidate {
  date: string;
  /** اسم الامتحان/المادة لو معروف (امتحانات مواد متعددة مستقبلاً) */
  label?: string;
}

export interface NearestExam {
  date: string;
  label?: string;
  daysLeft: number;
  /** كام تاريخ بايظ اتجاهلنا وإحنا بندوّر */
  invalidCount: number;
}

/**
 * أقرب امتحان جاي (النهارده داخل). لو كل الامتحانات عدّت، بنرجع
 * أحدث واحد عدّى عشان المرحلة تبقى `done` برقم حقيقي، مش فاضية.
 * التواريخ البايظة بتتتجاهل وبتتعد، مش بتوقف الحساب.
 */
export const nearestExam = (
  exams: (string | ExamCandidate | null | undefined)[] | null | undefined,
  todayIso: string
): NearestExam | null => {
  if (!isIsoDate(todayIso) || !Array.isArray(exams)) return null;
  let invalidCount = 0;
  const valid: { date: string; label?: string; daysLeft: number }[] = [];
  for (const exam of exams) {
    const date = typeof exam === 'string' ? exam : exam?.date;
    if (!date) continue; // فاضي = مش متحدد أصلاً، مش بايظ
    if (!isIsoDate(date)) {
      invalidCount++;
      continue;
    }
    valid.push({
      date,
      label: typeof exam === 'object' && exam !== null ? exam.label : undefined,
      daysLeft: daysToExam(todayIso, date)!
    });
  }
  if (valid.length === 0) return null;
  const upcoming = valid.filter(e => e.daysLeft >= 0).sort((a, b) => a.daysLeft - b.daysLeft);
  const picked = upcoming[0] || valid.sort((a, b) => b.daysLeft - a.daysLeft)[0];
  return { ...picked, invalidCount };
};

export interface SubjectPriority {
  subjectId: string;
  subjectNameAr: string;
  remainingSessions: number;
  remainingMinutes: number;
  overdueSessions: number;
  overdueMinutes: number;
  /** الدقايق المتبقية + وزن زيادة للمتأجل: ده اللي بنرتب بيه */
  weightedMinutes: number;
  /** نصيب المادة من كل الدقايق المتبقية ٪ */
  sharePercent: number;
}

export type PaceStatus = 'no-date' | 'done' | 'no-days' | 'fits' | 'tight' | 'over';

export interface ExamCountdown {
  /** النهارده اللي اتحسب عليه (قاهرة لو ما اتبعتش) */
  today: string;
  examDate: string | null;
  examLabel?: string;
  /** بإشارة، وnull لو مفيش تاريخ صالح */
  daysLeft: number | null;
  phase: ExamPhase;
  /** أول يوم في شهر المراجعة الأخيرة (الامتحان ناقص ٣٠) */
  finalRevisionStartsOn: string | null;
  /** فاضل كام يوم على دخول شهر المراجعة (صفر لو دخلناه) */
  daysUntilFinalRevision: number | null;
  /** أيام مذاكرة فاضلة من النهارده لحد قبل الامتحان، بعد أيام الراحة */
  studyDaysLeft: number;
  /** أيام الراحة مش معروفة، فاتحسبت كل الأيام أيام مذاكرة */
  studyDaysAssumed: boolean;
  /** جلسات مفتوحة قبل الامتحان (المتأجلة داخلة) */
  remainingSessions: number;
  remainingMinutes: number;
  remainingByKind: Record<StudySession['kind'], { sessions: number; minutes: number }>;
  overdueSessions: number;
  overdueMinutes: number;
  /** جلسات مفتوحة على يوم الامتحان أو بعده: بره الإيقاع وبتتقال صراحة */
  onOrAfterExamSessions: number;
  onOrAfterExamMinutes: number;
  /** دروس ما دخلتش الجدول أصلاً من بناء الخطة */
  unscheduledLessons: number;
  /** دقايق/جلسات محتاجها كل يوم مذاكرة عشان اللي فاضل يخلص (null لو مفيش أيام) */
  neededMinutesPerStudyDay: number | null;
  neededSessionsPerStudyDay: number | null;
  /** وقت الطالب اليومي اللي في الخطة، لو معروف */
  dailyMinutes: number | null;
  pace: PaceStatus;
  /** أقرب امتحان تجريبي جاي في الخطة، لو فيه */
  nextMockDate: string | null;
  /** أولوية المواد بالوزن، الأتقل الأول */
  subjectPriorities: SubjectPriority[];
  /** تواريخ امتحان بايظة اتجاهلت */
  invalidExamDates: number;
}

export interface ExamCountdownInput {
  /** امتحان واحد أو كذا امتحان (مواد): بناخد الأقرب الجاي */
  exams?: (string | ExamCandidate | null | undefined)[] | null;
  examDate?: string | null;
  /** النهارده YYYY-MM-DD؛ لو ما اتبعتش أو بايظ بنحسبه بتوقيت القاهرة */
  today?: string;
  now?: Date | number | string;
  sessions?: StudySession[] | null;
  /** أيام الراحة 0=الأحد .. 6=السبت. undefined = مش معروفة */
  daysOff?: number[] | null;
  dailyMinutes?: number | null;
  unscheduledLessons?: number | null;
}

const cleanMinutes = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.min(24 * 60, Math.round(n)) : 0;
};

export const buildExamCountdown = (input: ExamCountdownInput = {}): ExamCountdown => {
  if (!input || typeof input !== 'object') input = {};
  const today = isIsoDate(input.today) ? input.today : cairoTodayIso(input.now ?? new Date());
  const candidates = input.exams ?? (input.examDate !== undefined ? [input.examDate] : []);
  const nearest = today ? nearestExam(candidates, today) : null;
  const examDate = nearest?.date ?? null;
  const daysLeft = nearest?.daysLeft ?? null;
  const phase = examPhase(daysLeft);

  const sessions = (Array.isArray(input.sessions) ? input.sessions : []).filter(
    s => s && isIsoDate(s.date) && !s.isCompleted
  );
  // من غير تاريخ امتحان، «اللي فاضل» هو كل المفتوح: الرقم مفيد حتى
  // لو الإيقاع مش هيتحسب، ومش بنخترع تاريخ عشان نحسبه.
  const beforeExam = examDate ? sessions.filter(s => s.date < examDate) : sessions;
  const onOrAfterExam = examDate ? sessions.filter(s => s.date >= examDate) : [];
  const overdue = today ? beforeExam.filter(s => s.date < today) : [];

  const remainingByKind: ExamCountdown['remainingByKind'] = {
    study: { sessions: 0, minutes: 0 },
    revision: { sessions: 0, minutes: 0 },
    mock: { sessions: 0, minutes: 0 }
  };
  for (const s of beforeExam) {
    const bucket = remainingByKind[s.kind] || remainingByKind.study;
    bucket.sessions++;
    bucket.minutes += cleanMinutes(s.durationMinutes);
  }
  const remainingMinutes = beforeExam.reduce((sum, s) => sum + cleanMinutes(s.durationMinutes), 0);
  const overdueMinutes = overdue.reduce((sum, s) => sum + cleanMinutes(s.durationMinutes), 0);

  // أيام المذاكرة: من النهارده لحد اليوم اللي قبل الامتحان، من غير الراحة.
  // يوم الامتحان نفسه مش يوم مذاكرة في الحساب.
  const daysOffKnown = Array.isArray(input.daysOff);
  const daysOff = daysOffKnown
    ? [...new Set(input.daysOff!.filter(d => Number.isInteger(d) && d >= 0 && d <= 6))]
    : [];
  let studyDaysLeft = 0;
  if (examDate && today && daysLeft !== null && daysLeft > 0) {
    // حساب مباشر مش مسح يوم يوم: تاريخ امتحان بعيد جدًا (غلطة سنة مثلًا)
    // كان بيخلي الحلقة تمسح آلاف السنين وتجمّد شاشة النهاردة ثواني.
    const studyPerWeek = 7 - daysOff.length;
    const fullWeeks = Math.floor(daysLeft / 7);
    studyDaysLeft = fullWeeks * studyPerWeek;
    for (let offset = fullWeeks * 7; offset < daysLeft; offset++) {
      if (!daysOff.includes(weekdayOf(addDays(today, offset)))) studyDaysLeft++;
    }
  }

  const neededMinutesPerStudyDay =
    studyDaysLeft > 0 ? Math.ceil(remainingMinutes / studyDaysLeft) : null;
  const neededSessionsPerStudyDay =
    studyDaysLeft > 0
      ? Math.round((beforeExam.length / studyDaysLeft) * 100) / 100
      : null;
  const dailyMinutes = cleanMinutes(input.dailyMinutes) || null;

  let pace: PaceStatus;
  if (!examDate) pace = 'no-date';
  else if (phase === 'done' || beforeExam.length === 0) pace = 'done';
  else if (studyDaysLeft === 0) pace = 'no-days';
  else if (dailyMinutes === null || neededMinutesPerStudyDay === null) pace = 'fits';
  else if (neededMinutesPerStudyDay <= dailyMinutes) pace = 'fits';
  else if (neededMinutesPerStudyDay <= Math.ceil(dailyMinutes * 1.15)) pace = 'tight';
  else pace = 'over';

  const bySubject = new Map<string, SubjectPriority>();
  for (const s of beforeExam) {
    if (s.kind === 'mock') continue; // التجريبي الشامل مالوش مادة واحدة
    const subjectId =
      (typeof s.subjectId === 'string' && s.subjectId) ||
      (typeof s.subjectNameAr === 'string' && s.subjectNameAr) ||
      'unknown';
    const cur =
      bySubject.get(subjectId) ||
      {
        subjectId,
        subjectNameAr:
          (typeof s.subjectNameAr === 'string' && s.subjectNameAr) ||
          (typeof s.subjectId === 'string' && s.subjectId) ||
          '',
        remainingSessions: 0,
        remainingMinutes: 0,
        overdueSessions: 0,
        overdueMinutes: 0,
        weightedMinutes: 0,
        sharePercent: 0
      };
    const minutes = cleanMinutes(s.durationMinutes);
    cur.remainingSessions++;
    cur.remainingMinutes += minutes;
    if (today && s.date < today) {
      cur.overdueSessions++;
      cur.overdueMinutes += minutes;
    }
    bySubject.set(subjectId, cur);
  }
  const subjectPriorities = [...bySubject.values()]
    .map(p => ({
      ...p,
      weightedMinutes: Math.round(p.remainingMinutes + p.overdueMinutes * OVERDUE_WEIGHT),
      sharePercent:
        remainingMinutes > 0 ? Math.round((p.remainingMinutes / remainingMinutes) * 100) : 0
    }))
    .sort(
      (a, b) =>
        b.weightedMinutes - a.weightedMinutes ||
        b.remainingSessions - a.remainingSessions ||
        a.subjectNameAr.localeCompare(b.subjectNameAr, 'ar')
    );

  const nextMockDate =
    sessions
      .filter(s => s.kind === 'mock' && (!today || s.date >= today) && (!examDate || s.date < examDate))
      .map(s => s.date)
      .sort()[0] ?? null;

  return {
    today,
    examDate,
    examLabel: nearest?.label,
    daysLeft,
    phase,
    finalRevisionStartsOn: examDate ? addDays(examDate, -FINAL_REVISION_DAYS) : null,
    daysUntilFinalRevision:
      daysLeft === null ? null : Math.max(0, daysLeft - FINAL_REVISION_DAYS),
    studyDaysLeft,
    studyDaysAssumed: !daysOffKnown,
    remainingSessions: beforeExam.length,
    remainingMinutes,
    remainingByKind,
    overdueSessions: overdue.length,
    overdueMinutes,
    onOrAfterExamSessions: onOrAfterExam.length,
    onOrAfterExamMinutes: onOrAfterExam.reduce(
      (sum, s) => sum + cleanMinutes(s.durationMinutes),
      0
    ),
    unscheduledLessons: Number.isFinite(Number(input.unscheduledLessons))
      ? Math.max(0, Math.floor(Number(input.unscheduledLessons)))
      : 0,
    neededMinutesPerStudyDay,
    neededSessionsPerStudyDay,
    dailyMinutes,
    pace,
    nextMockDate,
    subjectPriorities,
    invalidExamDates: nearest?.invalidCount ?? 0
  };
};
