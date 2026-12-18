/**
 * سجل نتائج اختبارات الدروس — منطق نقي بيتختبر.
 * =============================================
 * ملف الطالب مستند واحد بيتبعت كامل مع كل تعديل، فالسجل ده **محدود** عن قصد:
 * آخر ٢٠٠ نتيجة بس. التقارير بتقرا منه، واللي أقدم من كده بيتشال.
 */
import type { QuizResult } from '../types/index.ts';

export const MAX_QUIZ_RESULTS = 200;

/** بيضيف نتيجة ويحافظ على آخر MAX_QUIZ_RESULTS — القايمة مش بتكبر أبدًا */
export const appendQuizResult = (
  previous: QuizResult[] | null | undefined,
  result: Omit<QuizResult, 'at'> & { at?: string },
  now: Date = new Date()
): QuizResult[] => {
  const list = Array.isArray(previous) ? previous : [];
  const entry: QuizResult = {
    lessonId: result.lessonId,
    lessonTitle: result.lessonTitle,
    correct: Math.max(0, Math.round(result.correct)),
    total: Math.max(0, Math.round(result.total)),
    at: result.at || now.toISOString()
  };
  return [...list, entry].slice(-MAX_QUIZ_RESULTS);
};
