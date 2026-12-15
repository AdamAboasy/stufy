/**
 * بنك الأسئلة المولّدة من نص الدرس.
 *
 * القواعد اللي الكود ده بيحرسها:
 * - كل سؤال مولّد ومعاه `generated: true` ورقم صفحته في الكتاب.
 * - صيغ موضوعية بس (أكمل / اختر)، فالتصحيح آلي ومافيش مقال.
 * - الإجابة بتتقارن بعد تطبيع الحروف، فالطالب ما يتعاقبش على همزة أو تاء مربوطة.
 * - مفيش سؤال من غير إجابة، ومفيش إجابة من غير سؤال: البنك بيترفض لو ناقص.
 */

export type QuestionFormat = 'blank' | 'mcq';

export interface GeneratedQuestion {
  id: string;
  lessonId: string;
  format: QuestionFormat;
  prompt: string;
  options?: string[];
  answer: string;
  generated: true;
  sourcePage: number;
}

export interface LessonSummary {
  lessonId: string;
  title: string;
  count: number;
}

export interface QuestionBank {
  bookKey: string;
  generated: true;
  questions: GeneratedQuestion[];
  perLesson: LessonSummary[];
}

/** تطبيع للمقارنة بس: الهمزات والتاء المربوطة والتشكيل والمسافات */
export const normalizeAnswer = (value: string): string =>
  String(value ?? '')
    .replace(/[\u064B-\u0652\u0670\u06D6-\u06ED]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .trim();

/** السؤال ده بيتصحح لوحده ولا محتاج مراجعة بشر؟ */
export const isAutoMarkable = (q: GeneratedQuestion): boolean =>
  (q.format === 'blank' || q.format === 'mcq') && q.answer.trim().length > 0;

export interface Grade {
  correct: boolean;
  expected: string;
  given: string;
}

/** تصحيح سؤال واحد. الاختيار من متعدد لازم يطابق خيار موجود فعلاً. */
export const gradeAnswer = (q: GeneratedQuestion, given: string): Grade => {
  const expected = q.answer;
  if (q.format === 'mcq' && q.options && q.options.length > 0) {
    const picked = q.options.find(o => normalizeAnswer(o) === normalizeAnswer(given));
    return { correct: picked !== undefined && normalizeAnswer(picked) === normalizeAnswer(expected), expected, given };
  }
  return { correct: normalizeAnswer(given) === normalizeAnswer(expected), expected, given };
};

export interface QuizResult {
  total: number;
  correct: number;
  wrong: Array<{ question: GeneratedQuestion; given: string }>;
}

export const gradeQuiz = (questions: GeneratedQuestion[], answers: Record<string, string>): QuizResult => {
  let correct = 0;
  const wrong: QuizResult['wrong'] = [];
  for (const q of questions) {
    const given = answers[q.id] ?? '';
    if (gradeAnswer(q, given).correct) correct++;
    else wrong.push({ question: q, given });
  }
  return { total: questions.length, correct, wrong };
};

/** أسئلة درس واحد، بترتيب ثابت (مش عشوائي) عشان الشاشة ما تتغيّرش بين رسمة ورسمة */
export const questionsForLesson = (bank: QuestionBank, lessonId: string): GeneratedQuestion[] =>
  bank.questions.filter(q => q.lessonId === lessonId && isAutoMarkable(q));

/** الدروس اللي عندها أسئلة فعلاً */
export const lessonsWithQuestions = (bank: QuestionBank): LessonSummary[] =>
  bank.perLesson.filter(l => l.count > 0);

/** بنك ناقص (سؤال من غير إجابة، أو إجابة من غير سؤال) بيترفض قبل ما يوصل للطالب */
export const validateBank = (bank: QuestionBank): string[] => {
  const problems: string[] = [];
  if (!bank.generated) problems.push('bank is not marked as generated');
  for (const q of bank.questions) {
    if (!q.answer || !q.answer.trim()) problems.push(`question without an answer: ${q.id}`);
    if (!q.generated) problems.push(`question not marked as generated: ${q.id}`);
    if (q.format === 'mcq' && (!q.options || q.options.length < 2)) problems.push(`mcq without options: ${q.id}`);
    if (q.format === 'mcq' && q.options && !q.options.some(o => normalizeAnswer(o) === normalizeAnswer(q.answer)))
      problems.push(`mcq answer is not one of its options: ${q.id}`);
    if (!q.prompt.includes('______') && q.format === 'blank') problems.push(`blank without a gap: ${q.id}`);
  }
  return problems;
};
