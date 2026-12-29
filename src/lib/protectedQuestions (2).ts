/**
 * المحتوى المحمي في بنك الأسئلة: الإجابة وحدها.
 * =====================================================
 * ليه الملف ده موجود؟
 *
 * بنك الأسئلة كان بينزل ساكن من `/data/questions/` — نص السؤال **والإجابة**
 * مع بعض، Anyone على النت يقدر ينزّل الملفات دي من غير تسجيل دخول. وده كان
 * بيعمل من APP مجاني (أو من غير APP) منluence كامل لأسئلة المنهج.
 *
 * الفصل بقى على مرحلتين:
 *   1) **النسخة الساكنة** (اللي بتتنزل من `/data/questions/`) فيها نص السؤال
 *      والخيارات بس — من غير الإجابة ولا ملاحظتها.
 *   2) **الإجابة** محفوظة في Firestore في مجموعة `protectedQuestions` اللي
 *      مفيش ولا عميل يقدر يقراها (قواعد الأمان: `allow read, write: if false`).
 *      السيرفر بس هو اللي بيقراها، وبعد ما يتأكد من هوية الطالب ومن
 *      استحقاقه للبنك ده بيرجّعها له.
 *
 * الحقول المحمية: `answer` (الإجابة)، `answerNote` (ملاحظة الإجابة)،
 * `explain` (شرح الإجابة). باقي حقول السؤال (النص، الخيارات، المصدر، الصفحة)
 * بتفضل في النسخة الساكنة — هي مش هي اللي بتفرّق بين طالب وماشي.
 *
 * الوحدة دي **نقية**: مفيش Firebase ولا DOM، عشان تتستخدم في الاختبارات وفي
 * السكربتات (بناء الفهرس) وفي السيرفر بنفس الشكل.
 */
import type { QuestionBank } from './questions.js';

/** الحقول اللي بتتشال من النسخة الساكنة وبتترجع من الـAPI */
export const PROTECTED_QUESTION_FIELDS = ['answer', 'answerNote', 'explain'] as const;

export type ProtectedQuestionField = (typeof PROTECTED_QUESTION_FIELDS)[number];

/** جزء الإجابة المحمي لسؤال واحد */
export interface ProtectedAnswer {
  answer?: string;
  answerNote?: string;
  explain?: string;
}

/** خريطة: معرّف السؤال → جزء الإجابة المحمي */
export type BankAnswers = Record<string, ProtectedAnswer>;

/** مسار الـAPI اللي بيرجّع إجابات بنك واحد (بعد التحقق من الهوية والاستحقاق) */
export const ANSWERS_API_PATH = '/api/question-answers';

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

/**
 * إجابات البنك: بتقرأ من بنك كامل (فيه إجابات) وبترجّع خريطة معرّف → إجابة.
 * بتستقبل أي حاجة (مش لازم بنك معروف) عشان تبقى آمنة مع البيانات الغريبة.
 */
export const extractBankAnswers = (bank: unknown): BankAnswers => {
  const out: BankAnswers = {};
  const questions = (bank as { questions?: unknown } | null)?.questions;
  if (!Array.isArray(questions)) return out;
  for (const question of questions) {
    if (!question || typeof question !== 'object') continue;
    const row = question as Record<string, unknown>;
    const id = typeof row.id === 'string' ? row.id : '';
    if (!id) continue;
    const entry: ProtectedAnswer = {};
    for (const field of PROTECTED_QUESTION_FIELDS) {
      const value = row[field];
      if (isNonEmptyString(value)) entry[field] = value;
    }
    if (Object.keys(entry).length > 0) out[id] = entry;
  }
  return out;
};

/** شيل الحقول المحمية من سؤال واحد (نسخة الطبقات العامة) */
export const stripProtectedFields = <T extends Record<string, unknown>>(question: T): T => {
  const out = { ...question };
  for (const field of PROTECTED_QUESTION_FIELDS) delete out[field];
  return out;
};

/**
 * شيل الحقول المحمية من بنك كامل. دي الدالة اللي بتضمن إن أي نسخة ساكنة
 * (في `public/` أو في `next-app/public/`) مفيهاش إجابات.
 */
export const stripBankAnswers = (bank: QuestionBank): QuestionBank => ({
  ...bank,
  questions: bank.questions.map(
    question => stripProtectedFields(question as unknown as Record<string, unknown>) as unknown as typeof question
  )
});

/** إجابات مسموحة بس: اللي معرّفاته في المجموعة المسموحة، والباقي بيتشال.
 *  السيرفر بيستخدمها عشان الباقة المحدودة ما تنزّلش مفتاح إجابات الدرس كله. */
export const onlyPooledAnswers = (answers: BankAnswers, allowed: Set<string> | null | undefined): BankAnswers => {
  if (!allowed || allowed.size === 0) return {};
  const out: BankAnswers = {};
  for (const [id, entry] of Object.entries(answers || {})) {
    if (allowed.has(id)) out[id] = entry;
  }
  return out;
};

/**
 * البنك كل أسئلته فيها إجابة؟
 * بيتسأل قبل طلب الإجابات من الـAPI: نسخة الحزمة الأوفلاين (وكاش المتصفح)
 * فيها الإجابات متخزّنة من قبل، فلو البنك اللي وصلنا فيه إجابات كاملة
 * مش محتاجين نطلبها تاني — وده اللي بيخلّي المذاكرة أوفلاين شغالة.
 */
export const bankHasAnswers = (bank: unknown): boolean => {
  const questions = (bank as { questions?: unknown } | null)?.questions;
  if (!Array.isArray(questions) || questions.length === 0) return false;
  return questions.every(question => isNonEmptyString((question as { answer?: unknown } | null)?.answer));
};

/**
 * ادمج إجابات البنك في أسئلته. الأسئلة اللي مالها سطر في الخريطة بتتفضل
 * زي ما هي (سؤال من غير إجابة في المصدر — مفيش حاجة نخترعها).
 */
export const mergeBankAnswers = (bank: QuestionBank, answers: BankAnswers | null | undefined): QuestionBank => {
  if (!answers || !bank || !Array.isArray(bank.questions)) return bank;
  const questions = bank.questions.map(question => {
    const entry = answers[question.id];
    if (!entry) return question;
    const merged = { ...question } as typeof question & { explain?: string };
    if (entry.answer !== undefined) merged.answer = entry.answer;
    if (entry.answerNote !== undefined) merged.answerNote = entry.answerNote;
    if (entry.explain !== undefined) merged.explain = entry.explain;
    return merged;
  });
  return { ...bank, questions };
};

/**
 * البنك فيها إجابة محمية؟ (فحص أمني للنسخ الساكنة)
 * أي `true` هنا = تسريب: النسخة الساكنة لازم تتنضّف قبل ما تتنشر.
 */
export const bankLeaksAnswers = (bank: unknown): boolean => {
  const questions = (bank as { questions?: unknown } | null)?.questions;
  if (!Array.isArray(questions)) return false;
  return questions.some(question => {
    if (!question || typeof question !== 'object') return false;
    const row = question as Record<string, unknown>;
    return PROTECTED_QUESTION_FIELDS.some(field => isNonEmptyString(row[field]));
  });
};
