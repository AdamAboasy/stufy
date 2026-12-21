/**
 * ملخص الأسبوع لولي الأمر: منطق نقي بيتختبر بـ node --test.
 * ============================================================
 * معاينة أسبوعية (السبت للجمعة، نفس أسبوع printableWeek وprogressCard)
 * من بيانات حقيقية بس: جلسات الأسبوع ودقايقها، السلسلة، اختبارات
 * الأسبوع ودقتها مقارنة بالأسبوع اللي فات، أضعف ٣ دروس، عدّادات
 * دفتر الأخطاء، حالة الإنذار المبكر، تركيز الأسبوع الجاي بالمواد،
 * وخطوة واحدة مقترحة بصياغة هادية من غير لوم ولا تأنيب.
 *
 * قاعدة الجمهور (قرار آدم ٢٠/١٢/٢٠٢٦، نفس lessonWeakness): الملخص
 * ده تقرير تفاصيل، فبيروح لولي الأمر بس لو تقارير ولي الأمر مشمولة
 * في باقة الطالب، ولو مش مشمولة بيروح للطالب نفسه بس. التركيبة
 * الغلط (طالب وباقة فيها ولي أمر، أو ولي أمر وباقة ما تشملوش) بترجع
 * شكل بيانات فاضي من غير أي رقم، فالواجهة ما تقدرش تسرّب حاجة حتى
 * لو اتركّبت في مكان غلط. المدرس مش طرف هنا: مراجعة وإضافة أسئلة
 * بس ومش مربوط بالطلبة.
 *
 * ملحوظة باقة موثّقة ومش متصلّحة هنا: `Elite VIP` في plans.ts عندها
 * `parentReports: true`، لكن وصفها القصير ما بيذكرش حساب ولي الأمر
 * واسمها المعروض «دحيح» زي `Pro` اللي تقارير ولي الأمر مش فيها.
 * الملخص بيقرا `parentReports` زي باقي التقارير، وتغيير الوصف أو
 * الحد قرار منتج لآدم مش قرار الشريحة دي.
 *
 * المشاركة بيد المستخدم دايمًا: النص اللي هنا بيتنسخ أو بيتنزّل أو
 * بيفتح واتساب من غير رقم، ومفيش أي إرسال تلقائي لأي حد.
 */
import type { MistakeEntry, QuizResult, StudySession } from '../types/index.ts';
import { computeEarlyWarning, earlyWarningMessage, type EarlyWarning } from './earlyWarning.ts';
import { cairoTodayIso, isIsoDate } from './examCountdown.ts';
import { weakLessons } from './lessonWeakness.ts';
import { sanitizeMistakes } from './mistakeNotebook.ts';
import { formatMinutes, subjectOf } from './parentReport.ts';
import { formatDayAr, formatDayArWithYear, weekStartOf } from './printableWeek.ts';
import { computeStreak } from './streak.ts';
import { quizAttemptKey } from './quizHistory.ts';

export type GuardianDigestAudience = 'student' | 'guardian';
export type GuardianDigestStatus = 'ready' | 'empty' | 'no-plan' | 'not-allowed';

export interface GuardianDigestInput {
  /** جلسات الخطة، أو null/undefined لو مفيش خطة أصلًا */
  sessions?: StudySession[] | null;
  quizResults?: QuizResult[] | null;
  mistakeNotebook?: MistakeEntry[] | null;
  /** النهارده YYYY-MM-DD زي ما الشاشة المضيفة بتحسبه */
  today: string;
  /** أيام الراحة الأسبوعية (0=الأحد .. 6=السبت) */
  daysOff?: number[] | null;
  /** بداية الخطة YYYY-MM-DD لو معروفة، لحساب الإنذار المبكر */
  planStartDate?: string | null;
  /** مين اللي بيقرا الملخص: الطالب نفسه ولا ولي أمره */
  audience: GuardianDigestAudience;
  /** تقارير ولي الأمر مشمولة في باقة الطالب؟ (parentReports) */
  guardianReportingInPlan: boolean;
  studentName?: string;
  stageLabel?: string;
}

export interface DigestQuizWeek {
  attempts: number;
  correct: number;
  total: number;
  /** null لو مفيش اختبارات صالحة في الأسبوع ده، مش صفر مخترع */
  percent: number | null;
}

export interface DigestWeakLesson {
  lessonTitle: string;
  latestPercent: number;
  attempts: number;
}

export interface DigestSubjectFocus {
  nameAr: string;
  nameEn: string;
  sessions: number;
  minutes: number;
}

export interface GuardianDigest {
  status: GuardianDigestStatus;
  audience: GuardianDigestAudience;
  guardianReportingInPlan: boolean;
  /** الملخص ده من حق الجمهور ده أصلًا؟ لو لأ، كل الأرقام فاضية */
  detailAllowed: boolean;
  hasPlan: boolean;
  studentName: string;
  stageLabel: string;
  /** سبت الأسبوع وجمعته، وفاضيين لو «النهارده» نفسه بايظ */
  weekStart: string;
  weekEnd: string;
  nextWeekStart: string;
  nextWeekEnd: string;
  /** جلسات مجدولة في الأسبوع ده، ومنها اللي خلص */
  weekTotal: number;
  weekDone: number;
  /** دقايق جلسات الأسبوع اللي خلصت (نفس أساس تقرير ولي الأمر) */
  minutesStudied: number;
  streakDays: number;
  /** اختبارات الأسبوع ده، والأسبوع اللي فات للمقارنة الصادقة */
  quiz: DigestQuizWeek;
  previousQuiz: DigestQuizWeek;
  /**
   * فرق الدقة بالنقط عن الأسبوع اللي فات، أو null لو أي أسبوع فيهم
   * مفيهوش اختبارات. مفيش مقارنة من غير بيانات في الطرفين.
   */
  quizTrendPoints: number | null;
  /** أضعف ٣ دروس بآخر محاولة، وفاضية لو مفيش درس ضعيف */
  weakLessons: DigestWeakLesson[];
  mistakes: {
    active: number;
    /** نشط ومعاده جه أو عدّى */
    due: number;
    /** اتقن إجمالًا في الدفتر */
    mastered: number;
    /** اتقن في الأسبوع ده بتوقيت القاهرة */
    masteredThisWeek: number;
  };
  /** حالة الإنذار المبكر، أو null لو الجمهور مالوش حق التفاصيل */
  earlyWarning: EarlyWarning | null;
  /** تركيز الأسبوع الجاي: جلسات لسه ما خلصتش متجمعة بالمواد */
  nextWeekFocus: DigestSubjectFocus[];
  nextWeekSessions: number;
  nextWeekMinutes: number;
  /** خطوة واحدة مقترحة، هادية ومن غير تأنيب */
  suggestedActionAr: string;
  suggestedActionEn: string;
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
// فاسم أو عنوان درس بايظ ما يزقّش سطر مزيف في نص المشاركة
const cleanText = (value: unknown, max = 80): string =>
  typeof value === 'string'
    ? [...value.replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069\u2028\u2029\uFEFF]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()].slice(0, max).join('')
    : '';

const EMPTY_QUIZ: DigestQuizWeek = { attempts: 0, correct: 0, total: 0, percent: null };

const quizInRange = (
  results: QuizResult[],
  from: string,
  to: string
): DigestQuizWeek => {
  if (!from || !to) return { ...EMPTY_QUIZ };
  let attempts = 0;
  let correct = 0;
  let total = 0;
  const seenAttempts = new Set<string>();
  const seenAttemptLessons = new Set<string>();
  results.forEach((q, index) => {
    if (!q || typeof q !== 'object') return;
    // يوم الاختبار بتوقيت القاهرة، زي بطاقة التقدم ودفتر الأخطاء
    const day = typeof q.at === 'string' ? cairoTodayIso(q.at) : '';
    if (!day || day < from || day > to) return;
    const qTotal = Number(q.total);
    const qCorrect = Number(q.correct);
    if (!Number.isFinite(qTotal) || qTotal <= 0 || !Number.isFinite(qCorrect)) return;
    const cleanTotal = Math.floor(qTotal);
    // محاولة مختلطة واحدة نتائجها لكل درس: العدّ مرة والأسئلة كلها
    const key = quizAttemptKey(q, index);
    if (!seenAttempts.has(key)) {
      seenAttempts.add(key);
      attempts += 1;
    }
    // نفس الدرس في نفس المحاولة متكرر ما يزوّدش الصح والمجموع
    const lessonKey = typeof q.attemptId === 'string' && q.attemptId.trim()
      ? `${q.attemptId.trim().slice(0, 80)}|${typeof q.lessonId === 'string' ? q.lessonId.trim() : ''}`
      : `entry:${index}`;
    if (seenAttemptLessons.has(lessonKey)) return;
    seenAttemptLessons.add(lessonKey);
    total += cleanTotal;
    correct += Math.min(cleanTotal, Math.max(0, Math.floor(qCorrect)));
  });
  return {
    attempts,
    correct,
    total,
    percent: attempts > 0 && total > 0 ? Math.round((correct / total) * 100) : null
  };
};

interface SuggestedInput {
  audience: GuardianDigestAudience;
  warning: EarlyWarning | null;
  mistakesDue: number;
  weakTitle: string;
  weekDone: number;
  weekTotal: number;
  nextWeekSessions: number;
}

/** خطوة واحدة بس، بالأولوية: توقف، فأسئلة مستحقة، فدرس ضعيف، فتشجيع */
const suggestedAction = (input: SuggestedInput): { ar: string; en: string } => {
  const guardian = input.audience === 'guardian';
  if (input.warning && input.warning.status !== 'ok') {
    return guardian
      ? {
          ar: 'اسأله بهدوء إيه أصغر خطوة يقدر يبدأ بيها النهارده، وخلي الرجوع خفيف من غير ضغط ولا مقارنة بحد.',
          en: 'Ask calmly what the smallest step he can start with today is, and keep the return light, with no pressure or comparisons.'
        }
      : {
          ar: 'ابدأ بأصغر جلسة جاية النهارده، ومش لازم تعوّض كل اللي فات مرة واحدة.',
          en: 'Start with the smallest upcoming session today. You do not need to catch up on everything at once.'
        };
  }
  if (input.mistakesDue > 0) {
    return guardian
      ? {
          ar: 'شجّعه يعيد أسئلة دفتر الأخطاء المستحقة في وقت هادي، سؤال سؤال، ولاحظ تقدمه من غير ما تحاسبه على الغلط القديم.',
          en: 'Encourage him to retry the due mistake notebook questions at a calm time, one by one, and notice the progress without holding old mistakes against him.'
        }
      : {
          ar: 'عيد أسئلة دفتر الأخطاء المستحقة في وقت هادي، سؤال سؤال، وكل سؤال يتصلح بيقربك خطوة.',
          en: 'Retry the due mistake notebook questions at a calm time, one by one. Every fixed question is a step forward.'
        };
  }
  if (input.weakTitle) {
    return guardian
      ? {
          ar: `اسأله عن درس «${input.weakTitle}» وإيه الجزء اللي وقف معاه، وشجّعه يعيد اختباره بعد مراجعة قصيرة.`,
          en: `Ask him about the lesson "${input.weakTitle}" and which part was hard, and encourage a short review then a quiz retry.`
        }
      : {
          ar: `راجع درس «${input.weakTitle}» مراجعة قصيرة وبعدين عيد اختباره، وركّز على الجزء اللي وقف معاك.`,
          en: `Review the lesson "${input.weakTitle}" briefly, then retry its quiz, focusing on the part that was hard.`
        };
  }
  if (input.weekDone > 0) {
    return guardian
      ? {
          ar: 'قوله إنك شايف مجهوده الأسبوع ده، واسأله إيه الجلسة اللي حس إنها فرقت معاه أكتر.',
          en: 'Tell him you can see his effort this week, and ask which session felt most useful to him.'
        }
      : {
          ar: 'كمّل على نفس الإيقاع، واختار جلسة واحدة جاية تخلّصها النهارده.',
          en: 'Keep the same pace, and pick one upcoming session to finish today.'
        };
  }
  if (input.weekTotal > 0 || input.nextWeekSessions > 0) {
    return guardian
      ? {
          ar: 'اتفقوا سوا على معاد هادي لأول جلسة جاية، وخلوها بداية خفيفة من غير ما تبقى عبء.',
          en: 'Agree together on a calm time for the first upcoming session, and keep it a light start rather than a burden.'
        }
      : {
          ar: 'اختار معاد هادي لأول جلسة جاية وابدأ بيها، حتى لو كانت أقصر جلسة في خطتك.',
          en: 'Pick a calm time for the first upcoming session and start with it, even if it is the shortest one in your plan.'
        };
  }
  return guardian
    ? {
        ar: 'اسأله تحبوا تبنوا خطة المذاكرة سوا إمتى، وابدأوا بخطوة صغيرة تناسب يومه.',
        en: 'Ask when you can build the study plan together, and start with a small step that fits his day.'
      }
    : {
        ar: 'ابني خطة مذاكرة بسيطة وابدأ بأول جلسة، حتى لو قصيرة.',
        en: 'Build a simple study plan and start with the first session, even a short one.'
      };
};

export const buildGuardianDigest = (input: GuardianDigestInput): GuardianDigest => {
  const audience: GuardianDigestAudience = input?.audience === 'guardian' ? 'guardian' : 'student';
  const guardianInPlan = Boolean(input?.guardianReportingInPlan);
  // التفاصيل لولي الأمر لو مشمول في الباقة، وإلا للطالب نفسه.
  const detailAllowed = guardianInPlan ? audience === 'guardian' : audience === 'student';

  const base: GuardianDigest = {
    status: 'empty',
    audience,
    guardianReportingInPlan: guardianInPlan,
    detailAllowed,
    hasPlan: Array.isArray(input?.sessions),
    studentName: cleanText(input?.studentName),
    stageLabel: cleanText(input?.stageLabel),
    weekStart: '',
    weekEnd: '',
    nextWeekStart: '',
    nextWeekEnd: '',
    weekTotal: 0,
    weekDone: 0,
    minutesStudied: 0,
    streakDays: 0,
    quiz: { ...EMPTY_QUIZ },
    previousQuiz: { ...EMPTY_QUIZ },
    quizTrendPoints: null,
    weakLessons: [],
    mistakes: { active: 0, due: 0, mastered: 0, masteredThisWeek: 0 },
    earlyWarning: null,
    nextWeekFocus: [],
    nextWeekSessions: 0,
    nextWeekMinutes: 0,
    suggestedActionAr: '',
    suggestedActionEn: ''
  };

  // الجمهور الغلط بياخد شكل فاضي خالص: مفيش رقم واحد يطلع منه
  if (!detailAllowed) return { ...base, status: 'not-allowed', hasPlan: false, studentName: '', stageLabel: '' };

  const today = isIsoDate(input?.today) ? input.today : '';
  if (!today) return base;
  const weekStart = weekStartOf(today);
  const weekEnd = addDays(weekStart, 6);
  const nextWeekStart = addDays(weekStart, 7);
  const nextWeekEnd = addDays(weekStart, 13);

  // تكرار الـid (بيانات بايظة) ما يعدّش الجلسة مرتين، زي الأسبوع المطبوع
  const seenIds = new Set<string>();
  const sessions = (Array.isArray(input?.sessions) ? input.sessions : []).filter(
    (s): s is StudySession => {
      if (!s || typeof s !== 'object' || !isIsoDate(s.date)) return false;
      if (typeof s.id === 'string' && s.id) {
        if (seenIds.has(s.id)) return false;
        seenIds.add(s.id);
      }
      return true;
    }
  );
  const daysOff = Array.isArray(input?.daysOff) ? input.daysOff : [];
  const quizResults = (Array.isArray(input?.quizResults) ? input.quizResults : []).filter(
    (q): q is QuizResult => Boolean(q) && typeof q === 'object'
  );

  const weekSessions = sessions.filter(s => s.date >= weekStart && s.date <= weekEnd);
  const weekDoneSessions = weekSessions.filter(s => Boolean(s.isCompleted));
  const minutesStudied = weekDoneSessions.reduce(
    (sum, s) => sum + cleanMinutes(s.durationMinutes),
    0
  );
  const streakDays = computeStreak(sessions, today, daysOff).current;

  const quiz = quizInRange(quizResults, weekStart, weekEnd);
  const previousQuiz = quizInRange(quizResults, addDays(weekStart, -7), addDays(weekStart, -1));
  const quizTrendPoints =
    quiz.percent !== null && previousQuiz.percent !== null
      ? quiz.percent - previousQuiz.percent
      : null;

  const weak = weakLessons(quizResults)
    .slice(0, 3)
    .map(lesson => ({
      lessonTitle: cleanText(lesson.lessonTitle, 120),
      latestPercent: lesson.latestPercent,
      attempts: lesson.attempts
    }))
    .filter(lesson => lesson.lessonTitle);

  const notebook = sanitizeMistakes(input?.mistakeNotebook);
  const mistakes = {
    active: notebook.filter(e => !e.masteredAt).length,
    due: notebook.filter(e => !e.masteredAt && e.dueOn && e.dueOn <= today).length,
    mastered: notebook.filter(e => Boolean(e.masteredAt)).length,
    masteredThisWeek: notebook.filter(e => {
      if (!e.masteredAt) return false;
      const day = cairoTodayIso(e.masteredAt);
      return Boolean(day) && day >= weekStart && day <= weekEnd;
    }).length
  };

  const earlyWarning = computeEarlyWarning({
    sessions,
    today,
    daysOff,
    planStartDate: input?.planStartDate,
    activityDates: quizResults.map(q => q.at)
  });

  const nextOpen = sessions.filter(
    s => s.date >= nextWeekStart && s.date <= nextWeekEnd && !s.isCompleted
  );
  const focusBySubject = new Map<string, DigestSubjectFocus>();
  for (const s of nextOpen) {
    const nameAr = cleanText(s.subjectNameAr) || subjectOf(s, true).name;
    const nameEn = subjectOf(s, false).name;
    const key = s.subjectId || `name:${nameAr}`;
    const row = focusBySubject.get(key) || { nameAr, nameEn, sessions: 0, minutes: 0 };
    row.sessions += 1;
    row.minutes += cleanMinutes(s.durationMinutes);
    focusBySubject.set(key, row);
  }
  const nextWeekFocus = [...focusBySubject.values()]
    .sort((a, b) => b.sessions - a.sessions || b.minutes - a.minutes || a.nameAr.localeCompare(b.nameAr))
    .slice(0, 4);
  const nextWeekMinutes = nextOpen.reduce((sum, s) => sum + cleanMinutes(s.durationMinutes), 0);

  const hasData =
    weekSessions.length > 0 ||
    nextOpen.length > 0 ||
    quiz.attempts > 0 ||
    previousQuiz.attempts > 0 ||
    weak.length > 0 ||
    notebook.length > 0 ||
    streakDays > 0 ||
    // طالب واقف ومتأجل من أسابيع فاتت: الملخص لازم يظهر بالإنذار
    // حتى لو الأسبوع ده نفسه فاضي، وإلا أهم حالة بتتخبى
    earlyWarning.status !== 'ok' ||
    earlyWarning.overdueSessions > 0;
  const status: GuardianDigestStatus = hasData ? 'ready' : base.hasPlan ? 'empty' : 'no-plan';

  const action =
    status === 'ready'
      ? suggestedAction({
          audience,
          warning: earlyWarning,
          mistakesDue: mistakes.due,
          weakTitle: weak[0]?.lessonTitle || '',
          weekDone: weekDoneSessions.length,
          weekTotal: weekSessions.length,
          nextWeekSessions: nextOpen.length
        })
      : { ar: '', en: '' };

  return {
    ...base,
    status,
    weekStart,
    weekEnd,
    nextWeekStart,
    nextWeekEnd,
    weekTotal: weekSessions.length,
    weekDone: weekDoneSessions.length,
    minutesStudied,
    streakDays,
    quiz,
    previousQuiz,
    quizTrendPoints,
    weakLessons: weak,
    mistakes,
    earlyWarning,
    nextWeekFocus,
    nextWeekSessions: nextOpen.length,
    nextWeekMinutes,
    suggestedActionAr: action.ar,
    suggestedActionEn: action.en
  };
};

/** «من ٢٠ ديسمبر لـ٢٦ ديسمبر» وبالسنة لو الأسبوع بيعدّي حدود سنة */
const weekRangeAr = (digest: GuardianDigest): string => {
  if (!digest.weekStart || !digest.weekEnd) return '';
  const fmt =
    digest.weekStart.slice(0, 4) !== digest.weekEnd.slice(0, 4)
      ? formatDayArWithYear
      : formatDayAr;
  return `من ${fmt(digest.weekStart)} لـ${fmt(digest.weekEnd)}`;
};

const daysPhraseAr = (n: number): string =>
  n === 1 ? 'يوم واحد' : n === 2 ? 'يومين' : n <= 10 ? `${n} أيام` : `${n} يوم`;

const sessionsPhraseAr = (n: number): string =>
  n === 1 ? 'جلسة واحدة' : n === 2 ? 'جلستين' : n <= 10 ? `${n} جلسات` : `${n} جلسة`;

/**
 * نص الملخص الجاهز للمشاركة: نفس أرقام المعاينة بالحرف، ومن غير أي
 * رقم مش في شكل البيانات. الجمهور الغلط نصه عام ومن غير بيانات.
 */
export const guardianDigestShareText = (digest: GuardianDigest, isArabic: boolean): string => {
  const head = isArabic ? 'ملخص الأسبوع' : 'Weekly digest';
  if (!digest || digest.status === 'not-allowed' || !digest.detailAllowed) {
    return [
      head,
      isArabic
        ? 'الملخص ده مش متاح للعرض ده.'
        : 'This digest is not available in this view.'
    ].join('\n');
  }
  const who = [cleanText(digest.studentName), cleanText(digest.stageLabel)].filter(Boolean).join(' · ');
  if (digest.status !== 'ready') {
    const body =
      digest.status === 'no-plan'
        ? isArabic
          ? 'لسه مفيش خطة مذاكرة، فمفيش ملخص أسبوعي دلوقتي.'
          : 'No study plan yet, so there is no weekly digest right now.'
        : isArabic
          ? 'لسه مفيش نشاط متسجل الأسبوع ده، فمفيش ملخص يتشارك دلوقتي.'
          : 'No recorded activity this week yet, so there is no digest to share right now.';
    return [head, who, body].filter(Boolean).join('\n');
  }

  const range = isArabic
    ? weekRangeAr(digest)
    : digest.weekStart
      ? `${digest.weekStart} to ${digest.weekEnd}`
      : '';
  const lines: string[] = [`${head}${range ? ` (${range})` : ''}`];
  if (who) lines.push(who);

  if (digest.weekTotal > 0) {
    lines.push(
      isArabic
        ? `جلسات الأسبوع: خلص ${digest.weekDone} من ${digest.weekTotal} · وقت المذاكرة ${formatMinutes(digest.minutesStudied, true)}`
        : `Sessions this week: ${digest.weekDone} of ${digest.weekTotal} done · study time ${formatMinutes(digest.minutesStudied, false)}`
    );
  } else {
    lines.push(
      isArabic
        ? 'جلسات الأسبوع: مفيش جلسات مجدولة الأسبوع ده في الخطة.'
        : 'Sessions this week: none scheduled in the plan this week.'
    );
  }
  if (digest.streakDays > 0) {
    lines.push(
      isArabic
        ? `سلسلة المذاكرة: ${daysPhraseAr(digest.streakDays)}`
        : `Study streak: ${digest.streakDays} day${digest.streakDays === 1 ? '' : 's'}`
    );
  }

  if (digest.quiz.percent !== null) {
    const trend =
      digest.quizTrendPoints === null
        ? isArabic
          ? 'مفيش اختبارات الأسبوع اللي فات، فمفيش مقارنة.'
          : 'No quizzes last week, so there is no comparison.'
        : digest.quizTrendPoints > 0
          ? isArabic
            ? `أعلى من الأسبوع اللي فات بـ${digest.quizTrendPoints} نقطة (${digest.previousQuiz.percent}٪).`
            : `${digest.quizTrendPoints} points higher than last week (${digest.previousQuiz.percent}%).`
          : digest.quizTrendPoints < 0
            ? isArabic
              ? `أقل من الأسبوع اللي فات بـ${Math.abs(digest.quizTrendPoints)} نقطة (${digest.previousQuiz.percent}٪).`
              : `${Math.abs(digest.quizTrendPoints)} points lower than last week (${digest.previousQuiz.percent}%).`
            : isArabic
              ? `نفس مستوى الأسبوع اللي فات (${digest.previousQuiz.percent}٪).`
              : `The same level as last week (${digest.previousQuiz.percent}%).`;
    lines.push(
      isArabic
        ? `اختبارات الأسبوع: ${digest.quiz.attempts} اختبار · ${digest.quiz.correct} صح من ${digest.quiz.total} (${digest.quiz.percent}٪). ${trend}`
        : `Quizzes this week: ${digest.quiz.attempts} quizzes · ${digest.quiz.correct} correct of ${digest.quiz.total} (${digest.quiz.percent}%). ${trend}`
    );
  } else {
    lines.push(
      isArabic
        ? 'اختبارات الأسبوع: مفيش اختبارات دروس متسجلة الأسبوع ده.'
        : 'Quizzes this week: no lesson quizzes recorded this week.'
    );
  }

  if (digest.weakLessons.length > 0) {
    const list = digest.weakLessons
      .map(lesson => `${lesson.lessonTitle} (${lesson.latestPercent}${isArabic ? '٪' : '%'})`)
      .join(isArabic ? '، ' : ', ');
    lines.push(
      isArabic ? `دروس محتاجة شغل: ${list}` : `Lessons that need work: ${list}`
    );
  }

  lines.push(
    isArabic
      ? `دفتر الأخطاء: ${digest.mistakes.due} سؤال مستحق إعادة · ${digest.mistakes.mastered} سؤال اتقن${digest.mistakes.masteredThisWeek > 0 ? `، منهم ${digest.mistakes.masteredThisWeek} الأسبوع ده` : ''}.`
      : `Mistake notebook: ${digest.mistakes.due} questions due for retry · ${digest.mistakes.mastered} mastered${digest.mistakes.masteredThisWeek > 0 ? `, ${digest.mistakes.masteredThisWeek} of them this week` : ''}.`
  );

  if (digest.earlyWarning) {
    lines.push(
      earlyWarningMessage(digest.earlyWarning, digest.audience, isArabic, digest.studentName)
    );
  }

  if (digest.nextWeekSessions > 0) {
    const focus = digest.nextWeekFocus
      .map(row =>
        isArabic
          ? `${row.nameAr} ${sessionsPhraseAr(row.sessions)}`
          : `${row.nameEn} ${row.sessions} session${row.sessions === 1 ? '' : 's'}`
      )
      .join(isArabic ? '، ' : ', ');
    lines.push(
      isArabic
        ? `تركيز الأسبوع الجاي: ${focus} · الإجمالي ${sessionsPhraseAr(digest.nextWeekSessions)} (${formatMinutes(digest.nextWeekMinutes, true)}).`
        : `Next week focus: ${focus} · ${digest.nextWeekSessions} sessions in total (${formatMinutes(digest.nextWeekMinutes, false)}).`
    );
  } else {
    lines.push(
      isArabic
        ? 'تركيز الأسبوع الجاي: مفيش جلسات مجدولة الأسبوع الجاي في الخطة.'
        : 'Next week focus: no sessions scheduled next week in the plan.'
    );
  }

  const action = isArabic ? digest.suggestedActionAr : digest.suggestedActionEn;
  if (action) {
    lines.push(isArabic ? `خطوة مقترحة: ${action}` : `Suggested step: ${action}`);
  }
  lines.push(isArabic ? 'مخطط الدراسة الذكي SSP' : 'Smart Study Planner SSP');
  return lines.join('\n');
};
