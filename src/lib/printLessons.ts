/**
 * ورقة أسئلة لعدّة دروس (درس من القايمة، أو مادة كاملة) داخل حدود الباقة.
 * ====================================================================
 * بتستخدم نفس بناء الكويز: نفس البذرة (الطالب + اليوم + الدرس) ونفس القصّ،
 * فالدرس بيطلع بنفس الأسئلة اللي كان هيتعرض بيها النهاردة.
 *
 * الطباعة بتتحسب «أسئلة اتقدّمت» على حد اليوم زي فتح الكويز، فباقة الـ٦٠
 * سؤال في اليوم ما تقدرش تطبع مادة كاملة وتتخطى حدها. وفوق كده الورقة
 * الواحدة ليها سقف ثابت عشان الباقات المفتوحة ما تطلّعش ورقة بآلاف الصفحات.
 */
import type { QuestionBank } from './questions.ts';
import { capQuizSections, lessonQuizSections, orderQuizSections, sectionQuestionCount, type OnlySource } from './quizSections.ts';
import type { PrintSection } from './printableQuestions.ts';

/** أقصى عدد أسئلة في ورقة واحدة (حوالي ٣٠ صفحة) */
export const MAX_PRINT_QUESTIONS = 150;

export interface PrintLessonInput {
  lessonId: string;
  title: string;
}

export interface PrintLessonsOptions {
  isArabic: boolean;
  onlySource?: OnlySource;
  /** بذرة الطالب واليوم: `${studentId}|${today}` — الدرس بيتضاف عليها زي الكويز */
  seedBase: string;
  /** حد الباقة للدرس الواحد (Infinity = كله) */
  perLessonCap: number;
  /** الباقي من حد اليوم (Infinity = من غير حد) */
  dailyLeft: number;
  maxTotal?: number;
}

export interface PrintLessonsResult {
  sections: PrintSection[];
  /** إجمالي أسئلة الدروس دي قبل أي قصّ */
  lessonTotal: number;
  /** اللي دخل الورقة فعلاً — ده اللي بيتسجّل على حد اليوم */
  served: number;
}

export const buildPrintSections = (
  bank: QuestionBank,
  lessons: PrintLessonInput[],
  opts: PrintLessonsOptions
): PrintLessonsResult => {
  const maxTotal = Math.min(opts.maxTotal ?? MAX_PRINT_QUESTIONS, Number.isFinite(opts.dailyLeft) ? Math.max(0, opts.dailyLeft) : Infinity);
  let budget = maxTotal;
  let lessonTotal = 0;
  let served = 0;
  const sections: PrintSection[] = [];

  for (const lesson of lessons) {
    const raw = lessonQuizSections(bank, lesson.lessonId, opts.isArabic, opts.onlySource);
    lessonTotal += sectionQuestionCount(raw);
    if (budget <= 0) continue;
    // القصّ الأول (نفس مجموعة السيرفر) بعدين الترتيب ببذرة — عشان الورقة
    // المطبوعة تطابق الشاشة، والسؤال المطبوع تكون إجابته متاحة.
    const cap = Math.min(opts.perLessonCap, budget);
    const capped = capQuizSections(raw, cap);
    const ordered = orderQuizSections(capped, `${opts.seedBase}|${lesson.lessonId}`);
    const graded = ordered.flatMap(s => s.graded);
    const open = ordered.flatMap(s => s.open);
    const count = graded.length + open.length;
    if (count === 0) continue;
    budget -= count;
    served += count;
    sections.push({ title: lesson.title, graded, open });
  }
  return { sections, lessonTotal, served };
};
