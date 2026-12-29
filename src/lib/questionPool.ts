/**
 * مجموعة أسئلة الدرس المسموحة للباقة — منطق نقي بيستخدمه العميل والسيرفر.
 * ======================================================================
 * ليه الملف ده لوحده؟
 *
 * القاعدة دي (`capBankQuestions`) كانت في `offlinePacks.ts`، والملف ده
 * بيستورد عميل الشبكة (`fetchBankAnswers`). السيرفر (`api/`) محتاج نفس
 * القاعدة بالحرف عشان يقصّ الإجابات، فمستحيل يستورد حزمة الأوفلاين كلها.
 * فالقاعدة اتنقلت هنا (نقية: `questions.ts` بس)، و`offlinePacks.ts` بيعيد
 * تصديرها زي ما هي — فالاستخدام القديم ما اتغيرش.
 */
import { isAutoMarkable, isOpenQuestion, isPrintedQuestion, type GeneratedQuestion, type QuestionBank } from './questions.js';

/**
 * بنك الدرس زي ما الطالب مسموح له بيه في باقته.
 *
 * الحزمة بتخزّن ملف البنك كامل من السيرفر (ملف ساكن، مفيش نسخة مقصوصة منه)،
 * فالطالب المجاني كان بياخد بنك الدرس كله على جهازه: ١٢٢ سؤال في درس بياخد
 * منه ١٠ في الشاشة. الدالة دي بتقصّ الأسئلة قبل ما تتخزن، بنفس ترتيب
 * `capSections` في الكويز: المطبوع المصحّح، المطبوع للمراجعة، بعدين المولّد.
 *
 * `perLessonCap` غير محدود = البنك زي ما هو (باقة بتفتح كل الأسئلة).
 */
export const capBankQuestions = (bank: QuestionBank, perLessonCap: number): QuestionBank => {
  if (!Number.isFinite(perLessonCap)) return bank;
  const cap = Math.max(0, Math.floor(perLessonCap));
  const rank = (q: GeneratedQuestion): number => {
    const printed = isPrintedQuestion(q);
    const open = isOpenQuestion(q);
    if (printed && !open && isAutoMarkable(q)) return 0;
    if (printed && open) return 1;
    if (!printed && !open && isAutoMarkable(q)) return 2;
    return 3;
  };
  const byLesson = new Map<string, GeneratedQuestion[]>();
  for (const q of bank.questions) {
    const list = byLesson.get(q.lessonId);
    if (list) list.push(q);
    else byLesson.set(q.lessonId, [q]);
  }
  const keptIds = new Set<string>();
  for (const list of byLesson.values()) {
    // الترتيب داخل الدرس ثابت: بنختار أول `cap` بالترتيب ده، وبعدين نرجّعهم
    // لترتيبهم الأصلي في البنك عشان الكويز ما يتلخبطش.
    const ordered = [...list].sort((a, b) => rank(a) - rank(b));
    for (const q of ordered.slice(0, cap)) keptIds.add(q.id);
  }
  const questions = bank.questions.filter(q => keptIds.has(q.id));
  const counts = new Map<string, number>();
  for (const q of questions) counts.set(q.lessonId, (counts.get(q.lessonId) ?? 0) + 1);
  return {
    ...bank,
    questions,
    perLesson: bank.perLesson.map(summary => ({ ...summary, count: counts.get(summary.lessonId) ?? 0 }))
  };
};
