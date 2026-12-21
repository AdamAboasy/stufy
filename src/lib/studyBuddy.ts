/**
 * رفيق المذاكرة (Study buddy): محاسبة بين صديقين من غير أي باك إند.
 * ==================================================================
 * مفيش حساب رفيق ولا شبكة اجتماعية ولا مزامنة ولا وصول لجهات اتصال:
 * - الطالب بيولّد نص تشيك-إن يومي من بيانات النهاردة الحقيقية وبيبعته
 *   بنفسه (رابط واتساب جاهز بالنص أو نسخ)، والتطبيق ما بيبعتش حاجة.
 * - اسم الرفيق وأيام تشيك-إن الرفيق بيتحفظوا على الجهاز ده بس
 *   (localStorage بمفتاح لكل طالب)، والطالب بيعلّم يدويًا لما رفيقه
 *   يرد عليه. مفيش حاجة بتتزامن مع حساب الرفيق لأنه مفيش حساب رفيق.
 * - سلسلة الرفيق بتعدّ اليوم بس لو الطالب خلّص جلسة فعلاً في اليوم ده
 *   وعلّم تشيك-إن رفيقه في نفس اليوم. يوم الراحة محايد: ما بيكسرش
 *   السلسلة لو فاضي، وبيتحسب لو الاتنين حصلت فيه فعلاً. النهارده
 *   اللي لسه ما كملش ما بيكسرش السلسلة، زي `streak.ts`.
 *
 * قاعدة ولي الأمر: نتيجة الاختبارات بتروح لولي الأمر لو تقاريره
 * مشمولة في باقة الطالب، وإلا للطالب نفسه (`lessonWeakness`). فلو
 * تقارير ولي الأمر في الباقة، نص التشيك-إن اللي بيروح لصديق بيعدّ
 * الاختبارات «اتعملت» بس، من غير صح ولا نسبة ولا أي كلام ضعف. ولو
 * مش مشمولة، الدرجة بتاعة الطالب نفسه ويقدر يشاركها لو اختار يبعت.
 * كلام الضعف ما بيظهرش في النص في أي حالة. المدرس مش طرف هنا:
 * مراجعة وإضافة أسئلة بس، وغير مرتبط بالطلبة.
 *
 * Pure module, unit-tested with node --test. No DOM, no Firebase.
 */
import type { QuizResult, StudySession } from '../types/index.ts';
import { cairoTodayIso, isIsoDate } from './examCountdown.ts';
import { quizAttemptKey } from './quizHistory.ts';
import { computeStreak, studyActivityDays } from './streak.ts';

/** سقف اسم الرفيق المحلي: اسم قصير للتحية، مش ملف شخصي */
export const STUDY_BUDDY_NAME_MAX = 40;
/** سقف أيام تشيك-إن الرفيق المحفوظة على الجهاز (الأحدث بيضل) */
export const STUDY_BUDDY_CHECKINS_MAX = 1000;

/**
 * حدث نافذة بيتبعت لما تعليم تشيك-إن الرفيق يتغيّر جوّه الكارت، عشان
 * شارة تاب الرفيق على شاشة النهاردة تتشال فورًا من غير ما الشاشة
 * تستورد مكتبة الرفيق الكسولة. التفاصيل: studentId وtoday وchecked.
 */
export const STUDY_BUDDY_CHECKIN_EVENT = 'ssp:study-buddy-checkin';

export interface StudyBuddyState {
  version: 1;
  /** اسم الرفيق زي ما الطالب كتبه، على الجهاز ده بس. فاضي = من غير اسم */
  buddyName: string;
  /** أيام تشيك-إن الرفيق اللي الطالب علّمها يدويًا، YYYY-MM-DD مرتبة */
  buddyCheckIns: string[];
}

export const emptyStudyBuddyState = (): StudyBuddyState => ({
  version: 1,
  buddyName: '',
  buddyCheckIns: []
});

/** اسم نضيف: سطر واحد، مسافات مطوية، وسقف معلن. البايظ بيبقى فاضي */
export const cleanBuddyName = (value: unknown): string => {
  if (typeof value !== 'string') return '';
  const cleaned = value
    .replace(/[\u0000-\u001f\u007f\u2028\u2029\u202A-\u202E\u2066-\u2069\uFEFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return [...cleaned].slice(0, STUDY_BUDDY_NAME_MAX).join('').trim();
};

const cleanCheckIns = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  const days = new Set<string>();
  for (const day of value) {
    if (isIsoDate(day)) days.add(day);
  }
  return [...days].sort().slice(-STUDY_BUDDY_CHECKINS_MAX);
};

/**
 * قراءة حالة الرفيق من التخزين المحلي. أي شكل بايظ (JSON مكسور،
 * مصفوفة، تواريخ مستحيلة، تكرار) بيرجع حالة نضيفة بدل ما يوقّع
 * الشاشة أو يخترع تشيك-إن ما حصلش.
 */
export const parseStudyBuddyState = (raw: unknown): StudyBuddyState => {
  let value: unknown = raw;
  if (typeof raw === 'string') {
    const text = raw.trim();
    if (!text) return emptyStudyBuddyState();
    try {
      value = JSON.parse(text);
    } catch {
      return emptyStudyBuddyState();
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return emptyStudyBuddyState();
  }
  const record = value as Record<string, unknown>;
  return {
    version: 1,
    buddyName: cleanBuddyName(record.buddyName),
    buddyCheckIns: cleanCheckIns(record.buddyCheckIns)
  };
};

export const serializeStudyBuddyState = (state: StudyBuddyState): string =>
  JSON.stringify(parseStudyBuddyState(state));

/**
 * مفتاح التخزين لكل طالب لوحده، عشان طلبة على نفس الجهاز ما يخلطوش
 * رفيق بعض. بيبدأ بـ`ssp_` زي باقي مفاتيح التطبيق فمسح البيانات
 * المحلي (`wipeService`) بيشيله. من غير id مفيش مفتاح أصلاً، بدل
 * مفتاح مشترك يخلط الطلبة.
 */
export const studyBuddyStorageKey = (studentId: string | null | undefined): string | null => {
  const id = typeof studentId === 'string' ? studentId.trim() : '';
  return id ? `ssp_study_buddy_v1:${encodeURIComponent(id)}` : null;
};

/** تشيك-إن الرفيق متعلّم في اليوم ده؟ بيقرا أي شكل خام بأمان */
export const isBuddyCheckedOn = (state: unknown, date: string): boolean =>
  isIsoDate(date) && parseStudyBuddyState(state).buddyCheckIns.includes(date);

export const withBuddyName = (state: StudyBuddyState, name: unknown): StudyBuddyState => ({
  ...parseStudyBuddyState(state),
  buddyName: cleanBuddyName(name)
});

/**
 * تعليم تشيك-إن الرفيق ليوم، أو شيله لو كان متعلّم (غلطة ضغطة).
 * تاريخ بايظ أو في المستقبل ما بيتسجلش: التشيك-إن بيحصل لما الرفيق
 * يرد فعلاً، مش بتوقع لبكرة.
 */
export const toggleBuddyCheckIn = (
  state: StudyBuddyState,
  date: string,
  today: string
): StudyBuddyState => {
  const clean = parseStudyBuddyState(state);
  if (!isIsoDate(date) || !isIsoDate(today) || date > today) return clean;
  const days = new Set(clean.buddyCheckIns);
  if (days.has(date)) days.delete(date);
  else days.add(date);
  return { ...clean, buddyCheckIns: [...days].sort().slice(-STUDY_BUDDY_CHECKINS_MAX) };
};

const DAY_MS = 86_400_000;
const addDays = (iso: string, n: number): string =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const weekdayOf = (iso: string): number => new Date(`${iso}T00:00:00Z`).getUTCDay();

const cleanDaysOff = (daysOff: number[] | null | undefined): Set<number> =>
  new Set(
    (Array.isArray(daysOff) ? daysOff : []).filter(
      d => Number.isInteger(d) && d >= 0 && d <= 6
    )
  );

const cleanSessions = (sessions: StudySession[] | null | undefined): StudySession[] => {
  // تكرار الـid (بيانات بايظة) ما يعدّش الجلسة مرتين، زي تحدي الأسبوع
  const seenIds = new Set<string>();
  return (Array.isArray(sessions) ? sessions : []).filter((s): s is StudySession => {
    if (!s || typeof s !== 'object') return false;
    if (typeof s.id === 'string' && s.id) {
      if (seenIds.has(s.id)) return false;
      seenIds.add(s.id);
    }
    return true;
  });
};

/** يوم إتمام الجلسة فعلياً، وللجلسات القديمة تاريخها المجدول */
const completionDay = (s: StudySession): string | null => {
  if (!s.isCompleted) return null;
  if (isIsoDate(s.completedAt)) return s.completedAt;
  return isIsoDate(s.date) ? s.date : null;
};

export interface BuddyStreakInfo {
  /** أيام متتالية اتحسبت للاتنين مع بعض (الراحة الفاضية محايدة) */
  current: number;
  /** الطالب خلّص جلسة النهارده فعلاً؟ */
  ownDoneToday: boolean;
  /** الطالب علّم تشيك-إن رفيقه النهارده؟ */
  buddyCheckedToday: boolean;
  /** الاتنين حصلوا النهارده فاليوم اتحسب؟ */
  bothToday: boolean;
  isRestToday: boolean;
  /** السلسلة عايشة والنهارده لسه ما كملش ومش يوم راحة */
  atRisk: boolean;
  /** آخر يوم اتحسب للاتنين، أو null لو لسه مفيش */
  lastBothDate: string | null;
  /** كل الأيام اللي اتحسبت للاتنين لحد النهارده */
  totalBothDays: number;
}

/**
 * سلسلة الرفيق: تقاطع إتمام الطالب الفعلي مع تشيك-إن الرفيق اليدوي.
 * بنمشي لورا من النهارده، والنهارده الناقص ما بيكسرش، ويوم الراحة
 * الناقص محايد، وأي يوم تاني ناقص بيوقف السلسلة. مفيش تجميد هنا:
 * اليوم بيتحسب للاتنين أو ما بيتحسبش.
 */
export const computeBuddyStreak = (
  sessions: StudySession[] | null | undefined,
  buddyCheckIns: string[] | null | undefined,
  today: string,
  daysOff: number[] | null | undefined = []
): BuddyStreakInfo => {
  const empty: BuddyStreakInfo = {
    current: 0,
    ownDoneToday: false,
    buddyCheckedToday: false,
    bothToday: false,
    isRestToday: false,
    atRisk: false,
    lastBothDate: null,
    totalBothDays: 0
  };
  if (!isIsoDate(today)) return empty;

  const rest = cleanDaysOff(daysOff);
  const ownDays = studyActivityDays(cleanSessions(sessions));
  const buddyDays = new Set(cleanCheckIns(buddyCheckIns));
  const both = new Set(
    [...ownDays].filter(day => day <= today && buddyDays.has(day))
  );
  const bothSorted = [...both].sort();
  const ownDoneToday = ownDays.has(today);
  const buddyCheckedToday = buddyDays.has(today);
  const bothToday = both.has(today);
  const isRestToday = rest.has(weekdayOf(today));

  let current = 0;
  if (bothSorted.length > 0) {
    const earliest = bothSorted[0];
    // سقف أمان ١٠ سنين زي سلسلة المذاكرة: أكتر من أي سلسلة مدرسية
    const floor = addDays(today, -3650);
    for (let day = today; day >= earliest && day >= floor; day = addDays(day, -1)) {
      if (both.has(day)) {
        current += 1;
        continue;
      }
      if (day === today) continue;
      if (rest.has(weekdayOf(day))) continue;
      break;
    }
  }

  return {
    current,
    ownDoneToday,
    buddyCheckedToday,
    bothToday,
    isRestToday,
    atRisk: current > 0 && !bothToday && !isRestToday,
    lastBothDate: bothSorted.length > 0 ? bothSorted[bothSorted.length - 1] : null,
    totalBothDays: bothSorted.length
  };
};

export type StudyBuddyStatus =
  | 'no-plan'
  | 'empty-day'
  | 'rest-day'
  | 'both-done'
  | 'waiting-buddy'
  | 'waiting-you'
  | 'waiting-both';

export interface StudyBuddyQuizScore {
  correct: number;
  total: number;
  percent: number;
}

export interface StudyBuddySummary {
  status: StudyBuddyStatus;
  /** النهارده اللي الملخص اتحسب عليه، وفاضي لو كان بايظ */
  today: string;
  hasPlan: boolean;
  /** فيه نص تشيك-إن حقيقي يتبعت؟ (خطة موجودة والنهارده صالح) */
  canShare: boolean;
  isRestToday: boolean;
  /** جلسات مجدولة النهارده، ومنها اللي خلص فعلاً لحد النهارده */
  scheduledToday: number;
  scheduledDoneToday: number;
  /** جلسات إتمامها الفعلي النهارده، بما فيها متأجل خلص النهارده */
  completedToday: number;
  /** من اللي خلص النهارده، اللي كان مجدول لأيام تانية */
  extraCompletedToday: number;
  /** دقايق جلسات الإتمام الفعلي النهارده */
  minutesToday: number;
  /** مواد حصل فيها إتمام النهارده، بسقف ٦ */
  subjectsToday: string[];
  /** اختبارات سريعة اتعملت النهارده، عدّ بس دايمًا */
  quizzesToday: number;
  /** الدرجة مسموح تظهر للطالب في نصه؟ (قاعدة ولي الأمر فوق) */
  scoresIncluded: boolean;
  /** درجة اختبارات النهارده، أو null لو ممنوعة أو مفيش اختبارات */
  quizScore: StudyBuddyQuizScore | null;
  ownDoneToday: boolean;
  buddyCheckedToday: boolean;
  bothToday: boolean;
  /** سلسلة الرفيق الحالية بالأيام */
  buddyStreak: number;
  buddyStreakAtRisk: boolean;
  lastBothDate: string | null;
  totalBothDays: number;
  /** سلسلة مذاكرة الطالب نفسه (`streak.ts`) */
  ownStreak: number;
}

export interface StudyBuddyInput {
  /** جلسات الخطة، أو null/undefined لو مفيش خطة أصلاً */
  sessions?: StudySession[] | null;
  quizResults?: Pick<QuizResult, 'lessonId' | 'correct' | 'total' | 'at' | 'attemptId'>[] | null;
  /** النهارده YYYY-MM-DD زي ما الشاشة المضيفة بتحسبه */
  today: string;
  /** أيام الراحة الأسبوعية (0=الأحد .. 6=السبت) */
  daysOff?: number[] | null;
  /** حالة الرفيق المحلية (الاسم وأيام التشيك-إن اليدوية) */
  state?: StudyBuddyState | null;
  /** تقارير ولي الأمر مشمولة في باقة الطالب؟ (parentReports) */
  guardianReportingInPlan?: boolean;
}

/** دقايق جلسة واحدة: البايظ صفر، والأطول من يوم كامل بيانات بايظة */
const cleanMinutes = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(24 * 60, Math.max(0, Math.round(n))) : 0;
};

// اسم مادة في نص مشاركة: سطر واحد بس، فبيانات بايظة ما تزقّش سطر مزيف
const cleanText = (value: unknown): string =>
  typeof value === 'string'
    ? value
        .split(/[\r\n\u2028\u2029]/)[0]
        .replace(/[\u0000-\u001f\u007f\u2028\u2029\u202A-\u202E\u2066-\u2069\uFEFF]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80)
    : '';

export const buildStudyBuddySummary = (input: StudyBuddyInput): StudyBuddySummary => {
  const today = isIsoDate(input?.today) ? input.today : '';
  const hasPlan = Array.isArray(input?.sessions);
  const sessions = cleanSessions(hasPlan ? input.sessions : null);
  const daysOff = Array.isArray(input?.daysOff) ? input.daysOff : [];
  const state = parseStudyBuddyState(input?.state ?? null);
  const scoresIncluded = !input?.guardianReportingInPlan;

  const scheduled = today ? sessions.filter(s => s.date === today) : [];
  // جلسة مجدولة النهارده وخلصت بدري بتتحسب مخلّصة، بس إتمام بتاريخ
  // مستقبلي بيانات بايظة وما بنقولش للرفيق إنه حصل
  const scheduledDone = scheduled.filter(
    s => s.isCompleted && !(isIsoDate(s.completedAt) && s.completedAt > today)
  );
  const completedTodaySessions = today
    ? sessions.filter(s => completionDay(s) === today)
    : [];
  const extraCompletedToday = completedTodaySessions.filter(s => s.date !== today).length;
  const minutesToday = completedTodaySessions.reduce(
    (sum, s) => sum + cleanMinutes(s.durationMinutes),
    0
  );

  const subjects: string[] = [];
  for (const s of completedTodaySessions) {
    const name = cleanText(s.subjectNameAr);
    if (name && !subjects.includes(name)) subjects.push(name);
  }

  // الاختبارات بتتعد «اتعملت» دايمًا. الدرجة بتتجمع بس لو مسموحة
  // للطالب نفسه، فلو تقارير ولي الأمر في باقته مفيش رقم درجة بيتحسب
  // أصلاً في الملخص اللي نص المشاركة بيتبني منه.
  let quizzesToday = 0;
  let scoreCorrect = 0;
  let scoreTotal = 0;
  let scoreValid = true;
  if (today) {
    const seenAttempts = new Set<string>();
    (Array.isArray(input?.quizResults) ? input.quizResults : []).forEach((q, index) => {
      if (!q || typeof q !== 'object') return;
      if (typeof q.lessonId !== 'string' || !q.lessonId.trim()) return;
      const total = Number(q.total);
      if (!Number.isFinite(total) || total <= 0) return;
      const day = typeof q.at === 'string' ? cairoTodayIso(q.at) : '';
      if (day !== today) return;
      const key = quizAttemptKey(q, index);
      if (!seenAttempts.has(key)) {
        seenAttempts.add(key);
        quizzesToday += 1;
      }
      if (scoresIncluded) {
        const correct = Number(q.correct);
        if (!Number.isFinite(correct)) {
          // درجة بايظة في محاولة منهم: العدّ يفضل، والنسبة ما تطلعش
          scoreValid = false;
          return;
        }
        const wholeTotal = Math.floor(total);
        scoreTotal += wholeTotal;
        scoreCorrect += Math.min(wholeTotal, Math.max(0, Math.floor(correct)));
      }
    });
  }
  const quizScore: StudyBuddyQuizScore | null =
    scoresIncluded && scoreValid && quizzesToday > 0 && scoreTotal > 0
      ? {
          correct: scoreCorrect,
          total: scoreTotal,
          percent: Math.round((scoreCorrect / scoreTotal) * 100)
        }
      : null;

  const streak = computeBuddyStreak(sessions, state.buddyCheckIns, today, daysOff);
  const ownStreak = today ? computeStreak(sessions, today, daysOff).current : 0;

  const status: StudyBuddyStatus = !hasPlan
    ? 'no-plan'
    : streak.bothToday
      ? 'both-done'
      : streak.isRestToday
        ? 'rest-day'
        : scheduled.length === 0 && completedTodaySessions.length === 0 && quizzesToday === 0 && !streak.buddyCheckedToday
          ? 'empty-day'
          : streak.ownDoneToday
            ? 'waiting-buddy'
            : streak.buddyCheckedToday
              ? 'waiting-you'
              : 'waiting-both';

  return {
    status,
    today,
    hasPlan,
    // يوم فاضي تمامًا (لا مجدول ولا إتمام ولا اختبار ولا تشيك-إن رفيق
    // ومش راحة) مفيهوش تشيك-إن يتبعت، فالواجهة ما تعرضش مشاركة
    canShare: hasPlan && Boolean(today) && status !== 'empty-day',
    isRestToday: streak.isRestToday,
    scheduledToday: scheduled.length,
    scheduledDoneToday: scheduledDone.length,
    completedToday: completedTodaySessions.length,
    extraCompletedToday,
    minutesToday,
    subjectsToday: subjects.slice(0, 6),
    quizzesToday,
    scoresIncluded,
    quizScore,
    ownDoneToday: streak.ownDoneToday,
    buddyCheckedToday: streak.buddyCheckedToday,
    bothToday: streak.bothToday,
    buddyStreak: streak.current,
    buddyStreakAtRisk: streak.atRisk,
    lastBothDate: streak.lastBothDate,
    totalBothDays: streak.totalBothDays,
    ownStreak
  };
};

const daysPhraseAr = (n: number): string =>
  n === 1 ? 'يوم واحد' : n === 2 ? 'يومين' : n <= 10 ? `${n} أيام` : `${n} يوم`;

const sessionsPhraseAr = (n: number): string =>
  n === 1 ? 'جلسة واحدة' : n === 2 ? 'جلستين' : n <= 10 ? `${n} جلسات` : `${n} جلسة`;

const quizzesPhraseAr = (n: number): string =>
  n === 1 ? 'اختبار سريع واحد' : n === 2 ? 'اختبارين سريعين' : `${n} اختبارات سريعة`;

const minutesPhraseAr = (minutes: number): string => {
  const total = Math.max(0, Math.round(minutes));
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  const hourText = hours === 1 ? 'ساعة' : hours === 2 ? 'ساعتين' : `${hours} ساعات`;
  const minuteText = rest === 1 ? 'دقيقة' : rest === 2 ? 'دقيقتين' : `${rest} دقيقة`;
  if (hours === 0) return minuteText;
  if (rest === 0) return hourText;
  return `${hourText} و${minuteText}`;
};

export interface StudyBuddyTextOptions {
  isArabic: boolean;
  /** اسم الرفيق المحلي للتحية، اختياري */
  buddyName?: string;
}

/**
 * نص التشيك-إن اليومي اللي الطالب بيبعته لرفيقه بنفسه.
 * كل رقم فيه من ملخص النهاردة الحقيقي، ولو لسه ما خلّصش بيقول كده
 * بصراحة بدل ما يجمّل. مفيش خطة = نص فاضي صريح، والواجهة ما
 * بتعرضش أزرار مشاركة في الحالة دي أصلاً.
 */
export const studyBuddyCheckInText = (
  summary: StudyBuddySummary,
  options: StudyBuddyTextOptions
): string => {
  const ar = Boolean(options?.isArabic);
  const buddyName = cleanBuddyName(options?.buddyName);
  if (!summary || summary.status === 'no-plan' || !summary.hasPlan || !summary.today) {
    return ar
      ? 'لسه مفيش خطة مذاكرة، فمفيش تشيك-إن يتبعت دلوقتي.'
      : 'No study plan yet, so there is no check-in to send.';
  }

  const lines: string[] = [
    ar
      ? buddyName
        ? `أهلاً يا ${buddyName}، ده تشيك-إن مذاكرتي النهاردة.`
        : 'أهلاً، ده تشيك-إن مذاكرتي النهاردة.'
      : buddyName
        ? `Hi ${buddyName}, here is my study check-in for today.`
        : 'Hi, here is my study check-in for today.'
  ];

  if (summary.scheduledToday > 0) {
    if (summary.scheduledDoneToday === summary.scheduledToday) {
      lines.push(
        ar
          ? `خلّصت كل جلسات النهاردة: ${summary.scheduledDoneToday} من ${summary.scheduledToday}.`
          : `I finished all of today's sessions: ${summary.scheduledDoneToday} of ${summary.scheduledToday}.`
      );
    } else if (summary.scheduledDoneToday > 0) {
      lines.push(
        ar
          ? `خلّصت ${summary.scheduledDoneToday} من ${summary.scheduledToday} جلسة مجدولة النهاردة.`
          : `I finished ${summary.scheduledDoneToday} of ${summary.scheduledToday} sessions scheduled today.`
      );
    } else {
      lines.push(
        ar
          ? `لسه ما خلّصتش جلسة النهاردة من ${summary.scheduledToday} مجدولة.`
          : `I have not finished a session yet today, out of ${summary.scheduledToday} scheduled.`
      );
    }
  } else if (summary.completedToday === 0 && summary.quizzesToday === 0) {
    lines.push(
      summary.isRestToday
        ? ar
          ? 'النهاردة يوم راحة في خطتي، فمش طالب من نفسي جلسات فيه.'
          : 'Today is a rest day in my plan, so I am not asking myself for sessions.'
        : ar
          ? 'مفيش جلسات مجدولة ليا النهاردة في الخطة.'
          : 'I have no sessions scheduled today in my plan.'
    );
  }

  if (summary.extraCompletedToday > 0) {
    lines.push(
      ar
        ? `وكمان خلّصت ${sessionsPhraseAr(summary.extraCompletedToday)} من أيام تانية النهاردة.`
        : `I also finished ${summary.extraCompletedToday} session${summary.extraCompletedToday === 1 ? '' : 's'} from other days today.`
    );
  }
  if (summary.minutesToday > 0) {
    lines.push(
      ar
        ? `وقت جلساتي اللي خلصت النهاردة: ${minutesPhraseAr(summary.minutesToday)}.`
        : `Time in sessions I finished today: ${summary.minutesToday} min.`
    );
  }
  if (summary.subjectsToday.length > 0) {
    const shown = summary.subjectsToday.slice(0, 4);
    const more = summary.subjectsToday.length - shown.length;
    lines.push(
      ar
        ? `المواد اللي خلّصت فيها النهاردة: ${shown.join('، ')}${more > 0 ? ` و${more} كمان` : ''}.`
        : `Subjects I finished work in today: ${shown.join(', ')}${more > 0 ? ` and ${more} more` : ''}.`
    );
  }
  if (summary.quizzesToday > 0) {
    const score = summary.quizScore;
    lines.push(
      ar
        ? score
          ? `عملت ${quizzesPhraseAr(summary.quizzesToday)} النهاردة: ${score.correct} صح من ${score.total} (${score.percent}٪).`
          : `عملت ${quizzesPhraseAr(summary.quizzesToday)} النهاردة.`
        : score
          ? `I took ${summary.quizzesToday} quick quiz${summary.quizzesToday === 1 ? '' : 'zes'} today: ${score.correct} correct of ${score.total} (${score.percent}%).`
          : `I took ${summary.quizzesToday} quick quiz${summary.quizzesToday === 1 ? '' : 'zes'} today.`
    );
  }

  if (summary.bothToday && summary.buddyStreak > 0) {
    lines.push(
      ar
        ? `يومنا اتحسب، وسلسلتنا مع بعض وصلت ${daysPhraseAr(summary.buddyStreak)}.`
        : `Our day counts, and our streak together is now ${summary.buddyStreak} day${summary.buddyStreak === 1 ? '' : 's'}.`
    );
    lines.push(
      ar
        ? 'كمّل كده، وبكرة نبعت لبعض تاني.'
        : 'Keep it up, and we check in again tomorrow.'
    );
  } else if (summary.ownDoneToday && !summary.buddyCheckedToday && !summary.isRestToday) {
    lines.push(
      ar
        ? 'ابعتلي تشيك-إنك النهاردة عشان يومنا يتحسب في سلسلتنا.'
        : 'Send me your check-in today so our day counts in our streak.'
    );
  } else if (summary.buddyCheckedToday && !summary.ownDoneToday && !summary.isRestToday) {
    lines.push(
      ar
        ? 'شفت تشيك-إنك، وفاضل أخلّص جلسة عشان يومنا يتحسب.'
        : 'I saw your check-in, and I still need to finish a session for our day to count.'
    );
  } else if (!summary.ownDoneToday && summary.scheduledToday > summary.scheduledDoneToday) {
    lines.push(
      ar
        ? 'ابعتلي تشيك-إنك وشجعني أكمّل النهاردة.'
        : 'Send me your check-in and push me to finish today.'
    );
  } else {
    lines.push(
      ar
        ? 'إنت عامل إيه النهاردة؟ ابعتلي تشيك-إنك.'
        : 'How is your day going? Send me your check-in.'
    );
  }

  return lines.join('\n');
};

/**
 * رابط واتساب جاهز بالنص، بنفس نمط `whatsappShareUrl` في
 * `parentAccount.ts`: من غير رقم، فالطالب هو اللي بيختار الرفيق
 * من جهات اتصاله بنفسه والتطبيق ما بيلمسهاش. فتح الرابط ما بيبعتش
 * حاجة لوحده، الإرسال ضغطة الطالب في واتساب.
 */
export const studyBuddyWhatsAppUrl = (text: string): string =>
  `https://wa.me/?text=${encodeURIComponent(typeof text === 'string' ? text : '')}`;
