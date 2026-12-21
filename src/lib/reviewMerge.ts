/**
 * تعديلات المدرسين فوق بنك الأسئلة.
 *
 * البنوك ملفات ساكنة في الريبو، فمفيش كتابة فوقها من التطبيق. اللي المدرس
 * بيعمله بيتحفظ في Firestore كطبقة فوق البنك: تعديل على سؤال موجود، أو سؤال
 * جديد ضافه. الطالب بيقرا البنك وبعدين بيطبّق الطبقة دي عليه، في مكان واحد.
 *
 * الملف ده منطق خالص من غير Firebase، عشان الاختبارات تشتغل من غير شبكة.
 */

import type { GeneratedQuestion, QuestionBank } from './questions';

/** حالة السؤال عند المدرس. كلها بتنشر على الطلبة على طول، ما عدا طلب الحذف. */
export type ReviewStatus = 'approved' | 'edited' | 'flagged' | 'delete_requested';

/** الحقول اللي المدرس بيغيّرها. اللي مش موجود فيها بيفضل زي ما هو في البنك. */
export interface QuestionPatch {
  prompt?: string;
  options?: string[];
  answer?: string;
  answerNote?: string;
}

export interface QuestionReview {
  questionId: string;
  bookKey: string;
  subject: string;
  lessonId: string;
  status: ReviewStatus;
  /** بيزيد مع كل كتابة. صفر = السؤال ده مااتفتحش قبل كده */
  version: number;
  patch?: QuestionPatch;
  note?: string;
  /** سؤال جديد كتبه المدرس، مش موجود في البنك */
  custom?: boolean;
  /** السؤال الكامل للسؤال الجديد */
  question?: GeneratedQuestion;
  teacherUid: string;
  teacherName: string;
  reviewedAt: string;
  updatedAt: string;
}

/** مين اللي عمل التعديل: مدرس، سوبر أدمن، أو أدمن عادي. */
export type ActorRole = 'TEACHER' | 'SUPER_ADMIN' | 'STUDENT_ADMIN';

/** صف في سجل التغييرات: قبل وبعد ومين وامتى. ده اللي بيدعم الرجوع. */
export interface QuestionChange {
  id: string;
  questionId: string;
  bookKey: string;
  subject: string;
  lessonId: string;
  action: ReviewStatus | 'reverted';
  before: QuestionPatch | null;
  after: QuestionPatch | null;
  teacherUid: string;
  teacherName: string;
  /** دور اللي عمل التعديل، عشان «اللي اتغير» تفرّق المدرس عن الإدارة */
  actorRole?: ActorRole;
  at: string;
}

export const REVIEW_STATUSES: ReviewStatus[] = ['approved', 'edited', 'flagged', 'delete_requested'];

/** تطبيق التعديل على سؤال: الحقول اللي في التعديل بس هي اللي بتتغيّر */
export const applyPatch = (question: GeneratedQuestion, patch?: QuestionPatch | null): GeneratedQuestion => {
  if (!patch) return question;
  const next: GeneratedQuestion = { ...question };
  if (typeof patch.prompt === 'string' && patch.prompt.trim().length > 0) next.prompt = patch.prompt;
  if (Array.isArray(patch.options) && patch.options.length > 0) next.options = patch.options.slice();
  if (typeof patch.answer === 'string' && patch.answer.trim().length > 0) next.answer = patch.answer;
  if (typeof patch.answerNote === 'string') next.answerNote = patch.answerNote;
  return next;
};

/**
 * البنك بعد ما المدرسين شافوه: التعديلات بتتطبّق على أسئلة البنك، والأسئلة
 * الجديدة بتتضاف في آخر الدرس. طلب الحذف مش بيخفي السؤال، لأن الحذف قرار
 * الإدارة بس.
 */
export const applyReviews = (bank: QuestionBank, reviews: QuestionReview[]): QuestionBank => {
  if (reviews.length === 0) return bank;
  const byId = new Map<string, QuestionReview>();
  for (const review of reviews) byId.set(review.questionId, review);

  const questions = bank.questions.map(question => {
    const review = byId.get(question.id);
    if (!review || review.custom) return question;
    return applyPatch(question, review.patch);
  });

  const added = reviews
    .filter(review => review.custom && review.question)
    .map(review => review.question as GeneratedQuestion);

  if (added.length === 0) return { ...bank, questions };
  return { ...bank, questions: [...questions, ...added] };
};

/** عدادات شاشة المدرس: اتأكد، اتعدّل، فيه مشكلة، طلب حذف، جديد */
export interface ReviewSummary {
  approved: number;
  edited: number;
  flagged: number;
  deleteRequested: number;
  custom: number;
}

export const reviewSummary = (reviews: QuestionReview[]): ReviewSummary => {
  const summary: ReviewSummary = { approved: 0, edited: 0, flagged: 0, deleteRequested: 0, custom: 0 };
  for (const review of reviews) {
    if (review.custom) summary.custom += 1;
    if (review.status === 'approved') summary.approved += 1;
    else if (review.status === 'edited') summary.edited += 1;
    else if (review.status === 'flagged') summary.flagged += 1;
    else if (review.status === 'delete_requested') summary.deleteRequested += 1;
  }
  return summary;
};

/** التعديل اللي بيتحفظ في السجل: الحقول اللي اتغيّرت بس، عشان الرجوع يرجّعها */
export const patchFromQuestion = (original: GeneratedQuestion, edited: GeneratedQuestion): QuestionPatch => {
  const patch: QuestionPatch = {};
  if (edited.prompt !== original.prompt) patch.prompt = edited.prompt;
  const optionsChanged =
    (edited.options?.length ?? 0) !== (original.options?.length ?? 0) ||
    (edited.options ?? []).some((option, index) => option !== (original.options ?? [])[index]);
  if (optionsChanged) patch.options = (edited.options ?? []).slice();
  if (edited.answer !== original.answer) patch.answer = edited.answer;
  if ((edited.answerNote ?? '') !== (original.answerNote ?? '')) patch.answerNote = edited.answerNote ?? '';
  return patch;
};

export const hasPatch = (patch?: QuestionPatch | null): boolean =>
  !!patch && Object.keys(patch).length > 0;

/**
 * حقول السؤال اللي المدرس ضافه، عشان أي كتابة فوق مستنده (قرار جديد أو
 * تراجع إدارة) تحافظ عليه: الكتابة بتبدّل المستند كله، فمن غير الحقول دي
 * علامة custom والسؤال نفسه بيتمسحوا والسؤال بيختفي من الدرس في صمت.
 * مستند مش custom (أو custom من غير سؤال) بيرجع فاضي، من غير مفاتيح
 * undefined.
 */
export const customQuestionFields = (
  existing: { custom?: unknown; question?: GeneratedQuestion } | null | undefined
): { custom: true; question: GeneratedQuestion } | Record<string, never> =>
  existing?.custom && existing.question
    ? { custom: true, question: existing.question }
    : {};
