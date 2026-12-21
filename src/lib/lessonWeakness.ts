/**
 * نقاط ضعف الدروس من نتائج اختبارات الطالب: منطق نقي بيتختبر.
 * ============================================================
 * المصدر الوحيد هو `student.quizResults` (نتيجة كل اختبار درس اتصحّح).
 * مفيش أي تقدير من عندنا: الدرس اللي ما اتعملوش اختبار مش بيظهر أصلًا،
 * والدرس «محتاج شغل» لما آخر اختبار ليه أقل من ٧٠٪.
 *
 * قاعدة العرض (قرار آدم ٢٠/١٢/٢٠٢٦): نتيجة الاختبار ونقاط الضعف بتروح
 * لولي الأمر بس لو باقته مشمولة في الباقة، ولو مش مشمولة بتظهر للطالب
 * نفسه. مش بتروح للمدرس، ومش بتتضاف لعرض الأدمن كميزة متابعة.
 */
import type { QuizResult, StudySession } from '../types/index.ts';
import { planLimits } from './plans.ts';

/** مين اللي يشوف نقاط ضعف الدروس: ولي الأمر لو مشمول في الباقة، وإلا الطالب نفسه */
export type WeaknessAudience = 'guardian' | 'student';

/** الحقول اللي `planLimits` بيقراها من ملف الطالب (نفس شكل PlanHolder هناك) */
export interface WeaknessPlanHolder {
  subscriptionPlan?: string;
  subscriptionExpiryDate?: string;
  activationHistory?: { isTrial?: boolean }[];
  trialStartedAt?: unknown;
}

export const weaknessAudience = (
  student: WeaknessPlanHolder | null | undefined,
  now: number = Date.now()
): WeaknessAudience => (student && planLimits(student, now).parentReports ? 'guardian' : 'student');

/** اختبار آخر الجلسة: ٥ أسئلة بس، عشان يقيس الفهم من غير ما يبقى امتحان كامل */
export const END_OF_SESSION_QUIZ_QUESTIONS = 5;

/** آخر نتيجة أقل من كده = الدرس محتاج شغل */
export const WEAK_THRESHOLD_PERCENT = 70;

export interface LessonWeakness {
  /** lessonId بنك الأسئلة */
  lessonId: string;
  /**
   * هوية درس المنهج لو أي محاولة جت من جلسة في الخطة
   * (`QuizResult.curriculumLessonId`) — دي اللي بتربط الضعف بجلساته
   * بالهوية بدل العنوان. غايبة = الربط بالعنوان بس.
   */
  curriculumLessonId?: string;
  lessonTitle: string;
  /** عدد المحاولات الصالحة المسجلة للدرس */
  attempts: number;
  /** نسبة آخر محاولة (٠–١٠٠، مقرّبة) */
  latestPercent: number;
  /** أحسن نسبة وصلها الطالب في الدرس */
  bestPercent: number;
  latestCorrect: number;
  latestTotal: number;
  /** آخر محاولة أقل من حد الضعف */
  isWeak: boolean;
  /** وقت آخر محاولة ISO كما اتسجل، أو '' لو التاريخ مش صالح */
  lastAttemptAt: string;
}

interface Attempt {
  percent: number;
  correct: number;
  total: number;
  at: string;
  /** قيمة رقمية للترتيب الزمني: التاريخ الغلط بيبقى -Infinity وبيخسر قدام أي تاريخ صالح */
  time: number;
  title: string;
  /** هوية درس المنهج لو المحاولة جت من جلسة، وإلا '' */
  curriculumLessonId: string;
  /** ترتيب الظهور في القايمة: بيحسم التعادل لصالح اللي اتسجل أخيرًا */
  index: number;
}

/**
 * بيحوّل نتيجة خام لمحاولة صالحة أو null. الإجمالي صفر/سالب/NaN مش محاولة،
 * والصح بيتحصر بين صفر والإجمالي عشان نسبة فوق ١٠٠ ما تطلعش من بيانات بايظة.
 */
const toAttempt = (result: QuizResult, index: number): Attempt | null => {
  if (!result || typeof result.lessonId !== 'string' || result.lessonId.trim() === '') return null;
  const total = Math.round(Number(result.total));
  const correctRaw = Number(result.correct);
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(correctRaw)) return null;
  const correct = Math.min(total, Math.max(0, Math.round(correctRaw)));
  const at = typeof result.at === 'string' ? result.at : '';
  const parsed = Date.parse(at);
  return {
    percent: Math.round((correct / total) * 100),
    correct,
    total,
    at: Number.isFinite(parsed) ? at : '',
    time: Number.isFinite(parsed) ? parsed : -Infinity,
    title: typeof result.lessonTitle === 'string' ? result.lessonTitle.trim() : '',
    curriculumLessonId:
      typeof result.curriculumLessonId === 'string' ? result.curriculumLessonId.trim() : '',
    index
  };
};

/**
 * بيجمّع النتائج لكل درس ويرتّب الأضعف الأول (حسب آخر محاولة، مش الأحسن:
 * الطالب اللي كان كويس ونزل محتاج يتشاف، واللي اتحسّن بيطلع من الضعف).
 * التعادل بيتحسم بالأحسن الأقل، فمحاولات أكتر، فالأحدث، فالاسم، عشان
 * الترتيب يبقى ثابت ومش بيتهز بين كل رندر.
 */
export const aggregateLessonWeakness = (
  results: QuizResult[] | null | undefined
): LessonWeakness[] => {
  const byLesson = new Map<string, Attempt[]>();
  (Array.isArray(results) ? results : []).forEach((result, index) => {
    const attempt = toAttempt(result, index);
    if (!attempt) return;
    const key = result.lessonId.trim();
    const list = byLesson.get(key) || [];
    list.push(attempt);
    byLesson.set(key, list);
  });

  const lessons: LessonWeakness[] = [];
  for (const [lessonId, attempts] of byLesson) {
    const latest = attempts.reduce((a, b) =>
      b.time > a.time || (b.time === a.time && b.index > a.index) ? b : a
    );
    const title =
      latest.title ||
      [...attempts].reverse().find(a => a.title)?.title ||
      lessonId;
    // هوية المنهج من أحدث محاولة شايلاها (محاولة صفحة الأسئلة بعدها
    // ما بتمسحهاش — الدرس هو الدرس)
    const curriculumLessonId =
      [...attempts]
        .sort((a, b) => b.time - a.time || b.index - a.index)
        .find(a => a.curriculumLessonId)?.curriculumLessonId || '';
    lessons.push({
      lessonId,
      ...(curriculumLessonId ? { curriculumLessonId } : {}),
      lessonTitle: title,
      attempts: attempts.length,
      latestPercent: latest.percent,
      // من غير spread: قايمة ضخمة كانت بتوقع بـMaximum call stack
      bestPercent: attempts.reduce((best, a) => Math.max(best, a.percent), 0),
      latestCorrect: latest.correct,
      latestTotal: latest.total,
      isWeak: latest.percent < WEAK_THRESHOLD_PERCENT,
      lastAttemptAt: latest.at
    });
  }

  return lessons.sort(
    (a, b) =>
      a.latestPercent - b.latestPercent ||
      a.bestPercent - b.bestPercent ||
      b.attempts - a.attempts ||
      Date.parse(b.lastAttemptAt || '') - Date.parse(a.lastAttemptAt || '') ||
      a.lessonTitle.localeCompare(b.lessonTitle)
  );
};

/** الدروس اللي محتاجة شغل بس، الأضعف الأول */
export const weakLessons = (results: QuizResult[] | null | undefined): LessonWeakness[] =>
  aggregateLessonWeakness(results).filter(lesson => lesson.isWeak);

/** تطبيع عنوان للمطابقة: مسافات وعلامات ترقيم وأرقام عربية/إنجليزية */
const normalizeLessonTitle = (value: string): string =>
  value
    .replace(/[٠-٩]/g, d => `${'٠١٢٣٤٥٦٧٨٩'.indexOf(d)}`)
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/[،,:؛()«»"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/** مطابقة بالعنوان: اسم الدرس جوه عنوان الجلسة أو بابها (الطريق القديم) */
// تطبيع عناوين الجلسة بيتحسب مرة واحدة لكل جلسة: خطة الإنقاذ بتطابق
// كل درس ضعيف ضد كل الجلسات، وإعادة التطبيع كل مرة كانت بتاخد ثانية
// على خطة كبيرة. WeakMap فالكاش بيموت مع الجلسة نفسها.
const haystackCache = new WeakMap<StudySession, string[]>();

const normalizedHaystacks = (session: StudySession): string[] => {
  let cached = haystackCache.get(session);
  if (!cached) {
    cached = [
      ...new Set(
        [session.titleAr, session.title, session.chapterTitleAr, session.chapterTitle]
          .map(hay => normalizeLessonTitle(typeof hay === 'string' ? hay : ''))
          .filter(Boolean)
      )
    ];
    haystackCache.set(session, cached);
  }
  return cached;
};

export const sessionMatchesLessonTitle = (session: StudySession, lessonTitle: string): boolean => {
  if (!session || typeof lessonTitle !== 'string') return false;
  const needle = normalizeLessonTitle(lessonTitle);
  if (needle.length < 3) return false;
  return normalizedHaystacks(session).some(hay => hay.includes(needle));
};

/**
 * جلسات درس ضعيف من قايمة جلسات: الهوية الأول، والعنوان بديل بس.
 *
 * - لو الدرس شايل هوية منهج وفيه جلسة بنفس الهوية، دول بس اللي
 *   بيرجعوا — حتى لو عنوان الجلسة مختلف، وحتى لو جلسة تانية بنفس
 *   العنوان بالظبط (درسين بنفس الاسم في بابين بيتميّزوا بالهوية).
 * - لو مفيش جلسة بالهوية (خطة قديمة من غير lessonId، أو نتيجة من
 *   صفحة الأسئلة، أو الخطة اتولّدت من جديد بمنهج مختلف)، بنقع على
 *   مطابقة العنوان زي ما كنا — الخطة القديمة بتفضل شغالة.
 */
export const sessionsForWeakLesson = (
  sessions: StudySession[],
  lesson: Pick<LessonWeakness, 'curriculumLessonId' | 'lessonTitle'>
): StudySession[] => {
  const list = (Array.isArray(sessions) ? sessions : []).filter(Boolean);
  if (!lesson || typeof lesson !== 'object') return [];
  if (lesson.curriculumLessonId) {
    const byId = list.filter(s => s.lessonId && s.lessonId === lesson.curriculumLessonId);
    if (byId.length > 0) return byId;
  }
  // الإبرة بتتطبّع مرة واحدة هنا مش مرة لكل جلسة
  if (typeof lesson.lessonTitle !== 'string') return [];
  const needle = normalizeLessonTitle(lesson.lessonTitle);
  if (needle.length < 3) return [];
  return list.filter(s => normalizedHaystacks(s).some(hay => hay.includes(needle)));
};
