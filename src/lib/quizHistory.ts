/**
 * سجل نتائج اختبارات الدروس — منطق نقي بيتختبر.
 * =============================================
 * ملف الطالب مستند واحد بيتبعت كامل مع كل تعديل، فالسجل ده **محدود** عن قصد:
 * آخر ٢٠٠ نتيجة بس. التقارير بتقرا منه، واللي أقدم من كده بيتشال.
 */
import type { QuizResult } from '../types/index.ts';

export const MAX_QUIZ_RESULTS = 200;

const cleanCount = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
};

/** نص بسقف بالحروف: معرّف أو عنوان ضخم ما يكبّرش مستند الطالب */
const cleanText = (value: unknown, max: number): string =>
  typeof value === 'string' ? [...value.trim()].slice(0, max).join('') : '';

/**
 * نتيجة واحدة في شكل صالح للحفظ، أو null لو مفيش درس أصلًا.
 * النتائج القديمة البايظة (NaN أو undefined أو عنوان ضخم) بتتنضّف
 * هنا، فحفظ نتيجة جديدة ما يقعش بسبب نتيجة قديمة في المستند.
 */
const cleanEntry = (raw: unknown, fallbackAt: string): QuizResult | null => {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<QuizResult>;
  const lessonId = cleanText(r.lessonId, 200);
  if (!lessonId) return null;
  const total = cleanCount(r.total);
  const curriculumLessonId = cleanText(r.curriculumLessonId, 200);
  const attemptId = cleanText(r.attemptId, 80);
  return {
    lessonId,
    ...(curriculumLessonId ? { curriculumLessonId } : {}),
    lessonTitle: cleanText(r.lessonTitle, 300),
    correct: Math.min(total, cleanCount(r.correct)),
    total,
    at:
      typeof r.at === 'string' && !Number.isNaN(Date.parse(r.at)) ? r.at : fallbackAt,
    ...(r.source === 'lesson' || r.source === 'simulation' || r.source === 'placement'
      ? { source: r.source }
      : {}),
    ...(attemptId ? { attemptId } : {})
  };
};

/** بيضيف نتيجة ويحافظ على آخر MAX_QUIZ_RESULTS — القايمة مش بتكبر أبدًا */
export const appendQuizResult = (
  previous: QuizResult[] | null | undefined,
  result: Omit<QuizResult, 'at'> & { at?: string },
  now: Date = new Date()
): QuizResult[] => {
  const fallbackAt =
    now instanceof Date && !Number.isNaN(now.getTime())
      ? now.toISOString()
      : new Date().toISOString();
  // اللي فات بيتنضّف كله: نتيجة بايظة قديمة ما توقّعش حفظ النهاردة
  // تاريخ قديم بايظ يفضل فاضي (مش بيتحسب النهاردة)، مش بيتلبس تاريخ دلوقتي
  const list = (Array.isArray(previous) ? previous : [])
    .map(entry => cleanEntry(entry, ''))
    .filter((entry): entry is QuizResult => entry !== null);
  // نتيجة بايظة ما تتسجلش أصلاً: NaN/Infinity وundefined جوّه مصفوفة
  // Firestore بيوقعوا الحفظ كله، مش النتيجة دي بس
  const entry = cleanEntry(result, fallbackAt);
  if (!entry) return list.slice(-MAX_QUIZ_RESULTS);
  // نفس المحاولة ونفس الدرس اتسجلوا قبل كده (ضغطة مزدوجة أو إعادة
  // عرض): ما نكرّرش النتيجة فتتوزن مرتين في الضعف والإتقان، وعدّ
  // المحاولات لوحده مش كفاية لأنه بيعدّ بس مش بيوزن
  if (
    entry.attemptId &&
    list.some(r => r.attemptId === entry.attemptId && r.lessonId === entry.lessonId)
  ) {
    return list.slice(-MAX_QUIZ_RESULTS);
  }
  return [...list, entry].slice(-MAX_QUIZ_RESULTS);
};

/**
 * مفتاح عدّ المحاولات: نتائج المحاكاة/تحديد المستوى لكل درس شايلة
 * نفس `attemptId` فبتتعد محاولة واحدة، وكل نتيجة من غير هوية
 * (اختبار درس أو نتيجة قديمة) محاولة لوحدها بمكانها في القايمة.
 */
export const quizAttemptKey = (
  result: Pick<QuizResult, 'attemptId'> | null | undefined,
  index: number
): string => {
  const id = typeof result?.attemptId === 'string' ? result.attemptId.trim().slice(0, 80) : '';
  return id ? `attempt:${id}` : `entry:${index}`;
};

/** عدد المحاولات الحقيقية في قايمة نتائج (مش عدد نتائج الدروس) */
export const countQuizAttempts = (
  results: Pick<QuizResult, 'attemptId'>[] | null | undefined
): number => {
  const seen = new Set<string>();
  (Array.isArray(results) ? results : []).forEach((result, index) => {
    if (result && typeof result === 'object') seen.add(quizAttemptKey(result, index));
  });
  return seen.size;
};
