/**
 * طابور مراجعة المدرس: ترتيب الدروس بالأولوية، عدّادات دقيقة، بحث وفلترة،
 * وتحقق من سؤال جديد أو معدَّل قبل ما يتحفظ.
 *
 * المدرس هنا بيراجع وبيضيف أسئلة بس، مفيش أي بيانات طلبة في الملف ده.
 * كل اللي فيه منطق خالص من غير Firebase ولا React، عشان يتختبر لوحده.
 *
 * قاعدة العدّ واحدة مع `reviewProgress`: السؤال «اتأكد» لو `approved` أو
 * `edited`. المشكلة (`flagged`) وطلب الحذف (`delete_requested`) مش تأكيد،
 * هما «محتاج رجوع». والسؤال اللي المدرس ضافه (`custom`) مش بيتحسب من
 * إجمالي البنك، بيتحسب لوحده عشان العدّاد ما يعديش فوق إجمالي الدرس.
 */
import type { LessonView } from './questionIndex';
import { literalAnswerKey, normalizeAnswer, type QuestionFormat } from './questions';
import { isConfirmedStatus } from './reviewProgress';
import type { ReviewStatus } from './reviewMerge';

/**
 * تطبيع نص للبحث وكشف التكرار: بيشيل التشكيل والتطويل، وبيوحّد الهمزات
 * والتاء المربوطة والألف المقصورة والأرقام العربية، عشان «الإجابة» تلاقي
 * «الاجابه» و«درس ٣» يلاقي «درس 3».
 */
export const normalizeSearchText = (value: string): string =>
  String(value ?? '')
    .toLowerCase()
    .replace(/[ً-ٰٟۖ-ۭ]/g, '')
    .replace(/ـ/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');

/** صف مراجعة زي ما بييجي من Firestore، بالحقول اللي الطابور محتاجها بس */
export interface QueueReviewInput {
  questionId?: string;
  lessonId: string;
  status: string;
  custom?: boolean;
}

export type LessonQueueState = 'attention' | 'untouched' | 'in-progress' | 'done' | 'empty';

export interface LessonQueueItem {
  lesson: LessonView;
  /** مكان الدرس في ترتيب الكتاب، عشان الترتيب يفضل ثابت جوّه كل مجموعة */
  bookIndex: number;
  /** أسئلة الدرس في البنك */
  total: number;
  /** اللي اتأكدوا (approved أو edited) من أسئلة البنك، ما بيعديش الإجمالي */
  confirmed: number;
  /** أسئلة متعلم عليها مشكلة ومستنية رجوع */
  flagged: number;
  /** أسئلة مطلوب حذفها ومستنية قرار الإدارة */
  deleteRequested: number;
  /** أسئلة المدرس ضافها للدرس، برّه إجمالي البنك */
  customAdded: number;
  /** اللي لسه ما اتأكدش من أسئلة البنك */
  remaining: number;
  /** 0..100 */
  percent: number;
  state: LessonQueueState;
}

const STATE_RANK: Record<LessonQueueState, number> = {
  // اللي فيه مشكلة أو طلب حذف يرجع له الأول، بعدين اللي ما اتفتحش خالص،
  // بعدين اللي بدأ ومكملش، واللي خلص ينزل تحت، والفاضي آخر حاجة.
  attention: 0,
  untouched: 1,
  'in-progress': 2,
  done: 3,
  empty: 4
};

/**
 * دروس الكتاب مرتبة بالأولوية. المراجعات بتتفلتر على دروس الكتاب ده بس،
 * ولو نفس السؤال جه مرتين (اشتراك حي + قراءة أولى مثلًا) آخر صف بيكسب
 * عشان العدّاد ما يضاعفش.
 */
export const buildLessonQueue = (
  lessons: LessonView[],
  reviews: QueueReviewInput[]
): LessonQueueItem[] => {
  const known = new Set(lessons.map(lesson => lesson.lessonId));
  const byQuestion = new Map<string, QueueReviewInput>();
  const anonymous: QueueReviewInput[] = [];
  for (const review of reviews) {
    if (!known.has(review.lessonId)) continue;
    if (review.questionId) byQuestion.set(review.questionId, review);
    else anonymous.push(review);
  }

  const counts = new Map<string, { confirmed: number; flagged: number; deleteRequested: number; customAdded: number }>();
  for (const review of [...byQuestion.values(), ...anonymous]) {
    const row = counts.get(review.lessonId) ?? { confirmed: 0, flagged: 0, deleteRequested: 0, customAdded: 0 };
    if (review.custom) row.customAdded += 1;
    else if (isConfirmedStatus(review.status)) row.confirmed += 1;
    else if (review.status === 'flagged') row.flagged += 1;
    else if (review.status === 'delete_requested') row.deleteRequested += 1;
    counts.set(review.lessonId, row);
  }

  const items = lessons.map((lesson, bookIndex): LessonQueueItem => {
    const row = counts.get(lesson.lessonId) ?? { confirmed: 0, flagged: 0, deleteRequested: 0, customAdded: 0 };
    const confirmed = Math.min(lesson.total, row.confirmed);
    const remaining = lesson.total - confirmed;
    const state: LessonQueueState =
      lesson.total === 0
        ? 'empty'
        : row.flagged + row.deleteRequested > 0
          ? 'attention'
          : remaining === 0
            ? 'done'
            : confirmed === 0
              ? 'untouched'
              : 'in-progress';
    return {
      lesson,
      bookIndex,
      total: lesson.total,
      confirmed,
      flagged: row.flagged,
      deleteRequested: row.deleteRequested,
      customAdded: row.customAdded,
      remaining,
      percent: lesson.total ? Math.round((confirmed / lesson.total) * 100) : 0,
      state
    };
  });

  return items.sort(
    (a, b) => STATE_RANK[a.state] - STATE_RANK[b.state] || a.bookIndex - b.bookIndex
  );
};

export interface QueueSummary {
  total: number;
  confirmed: number;
  remaining: number;
  percent: number;
  lessonsTotal: number;
  lessonsDone: number;
  lessonsAttention: number;
  flagged: number;
  deleteRequested: number;
  customAdded: number;
}

/** ملخص الكتاب كله من صفوف الطابور، من غير قراءة تانية */
export const summarizeQueue = (items: LessonQueueItem[]): QueueSummary => {
  const total = items.reduce((sum, item) => sum + item.total, 0);
  const confirmed = items.reduce((sum, item) => sum + item.confirmed, 0);
  return {
    total,
    confirmed,
    remaining: total - confirmed,
    percent: total ? Math.round((confirmed / total) * 100) : 0,
    lessonsTotal: items.filter(item => item.total > 0).length,
    lessonsDone: items.filter(item => item.state === 'done').length,
    lessonsAttention: items.filter(item => item.state === 'attention').length,
    flagged: items.reduce((sum, item) => sum + item.flagged, 0),
    deleteRequested: items.reduce((sum, item) => sum + item.deleteRequested, 0),
    customAdded: items.reduce((sum, item) => sum + item.customAdded, 0)
  };
};

export type LessonQueueFilter = 'all' | 'remaining' | 'attention' | 'done';

export const filterLessonQueue = (
  items: LessonQueueItem[],
  filter: LessonQueueFilter,
  query: string
): LessonQueueItem[] => {
  const term = normalizeSearchText(query);
  return items.filter(item => {
    if (filter === 'remaining' && !(item.remaining > 0)) return false;
    if (filter === 'attention' && item.state !== 'attention') return false;
    if (filter === 'done' && item.state !== 'done') return false;
    if (term && !normalizeSearchText(item.lesson.title).includes(term)) return false;
    return true;
  });
};

/** ترتيب الكتاب الأصلي من صفوف الطابور، لما المدرس يفضّل يمشي بالترتيب */
export const inBookOrder = (items: LessonQueueItem[]): LessonQueueItem[] =>
  [...items].sort((a, b) => a.bookIndex - b.bookIndex);

/* ------------------------------------------------------------------ */
/* شاشة الدرس: عدّادات وفلترة على مستوى السؤال                        */
/* ------------------------------------------------------------------ */

export type QuestionQueueFilter = 'all' | 'unreviewed' | 'confirmed' | 'flagged' | 'delete_requested';

export interface QuestionQueueSummary {
  total: number;
  confirmed: number;
  unreviewed: number;
  flagged: number;
  deleteRequested: number;
  percent: number;
}

/** عدّادات الدرس من حالات أسئلته الظاهرة بس، بنفس قاعدة «اتأكد» */
export const summarizeQuestions = (statuses: (ReviewStatus | undefined)[]): QuestionQueueSummary => {
  const summary: QuestionQueueSummary = {
    total: statuses.length,
    confirmed: 0,
    unreviewed: 0,
    flagged: 0,
    deleteRequested: 0,
    percent: 0
  };
  for (const status of statuses) {
    if (!status) summary.unreviewed += 1;
    else if (isConfirmedStatus(status)) summary.confirmed += 1;
    else if (status === 'flagged') summary.flagged += 1;
    else if (status === 'delete_requested') summary.deleteRequested += 1;
  }
  summary.percent = summary.total ? Math.round((summary.confirmed / summary.total) * 100) : 0;
  return summary;
};

export const matchesQuestionFilter = (
  status: ReviewStatus | undefined,
  filter: QuestionQueueFilter
): boolean => {
  if (filter === 'all') return true;
  if (filter === 'unreviewed') return !status;
  if (filter === 'confirmed') return !!status && isConfirmedStatus(status);
  return status === filter;
};

/** بحث جوّه الدرس في نص السؤال والإجابة، بالتطبيع العربي نفسه */
export const questionMatchesSearch = (
  question: { prompt: string; answer: string },
  query: string
): boolean => {
  const term = normalizeSearchText(query);
  if (!term) return true;
  return (
    normalizeSearchText(question.prompt).includes(term) ||
    normalizeSearchText(question.answer).includes(term)
  );
};

/* ------------------------------------------------------------------ */
/* التحقق من سؤال جديد أو معدَّل                                        */
/* ------------------------------------------------------------------ */

export type QuestionDraftError =
  | 'prompt-short'
  | 'answer-empty'
  | 'options-few'
  | 'options-duplicate'
  | 'answer-not-in-options'
  | 'duplicate-prompt';

export interface QuestionDraft {
  format: QuestionFormat;
  prompt: string;
  options?: string[];
  answer: string;
}

export interface QuestionDraftCheck {
  /** أخطاء بتمنع الحفظ */
  errors: QuestionDraftError[];
  /** سؤال شبه موجود أصلًا: تنبيه بس، الحفظ مسموح */
  similarToId: string | null;
}

const tokenSet = (value: string): Set<string> =>
  new Set(normalizeSearchText(value).split(' ').filter(Boolean));

/** تشابه كلمات النصين 0..1، للتنبيه عن سؤال قريب من موجود */
const promptSimilarity = (a: string, b: string): number => {
  const left = tokenSet(a);
  const right = tokenSet(b);
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const token of left) if (right.has(token)) shared += 1;
  return shared / Math.max(left.size, right.size);
};

/**
 * نفس قواعد `validateBank` اللي البنك بيعدي عليها، بس قبل الحفظ وعلى
 * سؤال واحد: نص وإجابة موجودين، والاختيار من متعدد له اختيارين مختلفين
 * على الأقل وإجابته واحدة منهم بالحرف (التصحيح الآلي بيقارن بالإجابة،
 * فإجابة برّه الاختيارات معناها سؤال مستحيل يتصحح صح).
 * ونفس نص سؤال موجود في الدرس بيتمنع، والقريب منه بيتنبّه عليه بس.
 */
export const checkQuestionDraft = (
  draft: QuestionDraft,
  existing: { id: string; prompt: string }[],
  excludeId?: string
): QuestionDraftCheck => {
  const errors: QuestionDraftError[] = [];
  const prompt = draft.prompt.trim();
  const answer = draft.answer.trim();
  if (prompt.length < 5) errors.push('prompt-short');
  if (!answer) errors.push('answer-empty');

  if (draft.format === 'mcq') {
    const options = (draft.options ?? []).map(option => option.trim()).filter(Boolean);
    if (options.length < 2) {
      errors.push('options-few');
    } else {
      const normalized = options.map(option => normalizeAnswer(option));
      // التكرار بيتقاس بمفتاح بيحافظ على الرموز، زي شاشة المراجعة بالظبط:
      // `T1 > T2` و`T1 < T2` اختيارين مختلفين مش مكررين.
      const literal = options.map(option => literalAnswerKey(option));
      if (new Set(literal).size !== literal.length) errors.push('options-duplicate');
      if (answer && !normalized.includes(normalizeAnswer(answer))) {
        errors.push('answer-not-in-options');
      }
    }
  }

  let similarToId: string | null = null;
  if (prompt.length >= 5) {
    const normalizedPrompt = normalizeSearchText(prompt);
    let bestSimilarity = 0;
    for (const other of existing) {
      if (other.id === excludeId) continue;
      if (normalizeSearchText(other.prompt) === normalizedPrompt) {
        errors.push('duplicate-prompt');
        similarToId = null;
        break;
      }
      const similarity = promptSimilarity(prompt, other.prompt);
      if (similarity > bestSimilarity) {
        bestSimilarity = similarity;
        similarToId = similarity >= 0.85 ? other.id : null;
      }
    }
  }

  return { errors, similarToId };
};
