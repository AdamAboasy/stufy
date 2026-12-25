/**
 * فهرس البنوك: القراءة من المانيفست بدل ما البنك نفسه يتحمّل.
 *
 * البنوك ٣٩ ميجا، فمش بتوصل للتطبيق غير لما الطالب يفتح درس. اللي بيوصل
 * دايمًا هو المانيفست (٢٦٠ كيلو): لكل كتاب دروسه ونطاق صفحات كل درس وأعداد
 * أسئلته. الطبقة دي بتحوّل صفوف المانيفست لدروس جاهزة للعرض، وبتحسب العدّاد
 * الظاهر للطالب بعد استبعاد الأسئلة اللي الإدارة شالتها.
 */

/** صف درس في المانيفست: [slug, title, printedPage, pageTo, graded, reviewed, printed, authored] */
export type LessonRow = [string, string, number, number, number, number, number, number];

export interface BankMeta {
  bookKey: string;
  file: string;
  /** حجم ملف البنك بالبايت وقت بناء المانيفست، لحزمة الأوفلاين. غايب في مانيفست قديم */
  bytes?: number;
  /** كل أسئلة البنك */
  questions: number;
  /** عدد مشاكل validateBank وقت بناء المانيفست */
  problems: number;
  sourceNoteAr?: string;
  sourceNoteEn?: string;
  /** اسم الكتاب اللي البنك ده متجمّع منه (بنوك الكتب الخارجية) */
  sourceBook?: string;
  lessons: LessonRow[];
}

export interface Manifest {
  version: number;
  banks: BankMeta[];
}

/** درس جاهز للعرض: lessonId رجع كامل والأعداد بأسماء */
export interface LessonView {
  lessonId: string;
  title: string;
  /** 0 يعني مفيش نطاق صفحات معروف للدرس */
  printedPage: number;
  pageTo: number;
  /** بيتصحح آليًا */
  graded: number;
  /** مقالي إجابته نموذجية */
  reviewed: number;
  /** منقول من الكتاب */
  printed: number;
  /** مولّد أو OCR */
  authored: number;
  total: number;
}

/** بنوك مرحلة واحدة (sec-1، prep-2…) زي ما كان الفلتر قبل كده بالظبط */
export const metasForStage = (manifest: Manifest, stageId?: string): BankMeta[] =>
  stageId ? manifest.banks.filter(meta => meta.bookKey.split('|')[1] === stageId) : manifest.banks;

export const metaFor = (manifest: Manifest, bookKey: string): BankMeta | null =>
  manifest.banks.find(meta => meta.bookKey === bookKey) ?? null;

export const lessonViews = (meta: BankMeta): LessonView[] =>
  meta.lessons.map(([slug, title, printedPage, pageTo, graded, reviewed, printed, authored]) => ({
    lessonId: `${meta.bookKey}|${slug}`,
    title,
    printedPage,
    pageTo,
    graded,
    reviewed,
    printed,
    authored,
    total: graded + reviewed
  }));

/**
 * الأسئلة المشالة لكل درس.
 *
 * `graded` و`reviewed` من المستندات اللي معاها نوع السؤال، و`unknown` من
 * المستندات القديمة اللي اتشالت قبل ما نخزّن النوع (شوف questionOverrides).
 */
export interface LessonHidden {
  graded: number;
  reviewed: number;
  unknown: number;
}

export type HiddenByLesson = Map<string, LessonHidden>;

export const hiddenCountsFrom = (docs: { lessonId?: unknown; format?: unknown }[]): HiddenByLesson => {
  const out: HiddenByLesson = new Map();
  for (const doc of docs) {
    if (typeof doc.lessonId !== 'string' || !doc.lessonId) continue;
    const row = out.get(doc.lessonId) ?? { graded: 0, reviewed: 0, unknown: 0 };
    if (doc.format === 'open') row.reviewed += 1;
    else if (doc.format === 'blank' || doc.format === 'mcq') row.graded += 1;
    else row.unknown += 1;
    out.set(doc.lessonId, row);
  }
  return out;
};

export interface LessonCountsView {
  graded: number;
  reviewed: number;
  total: number;
}

/**
 * عدّاد الدرس الظاهر للطالب.
 *
 * الإجمالي دقيق في كل الحالات. التقسيم بين مصحح/مراجعة دقيق للأسئلة اللي
 * اتشالت بعد ما بقينا نخزّن نوعها؛ القديمة اللي نوعها مش معروف بتتحسب مصححة
 * (الغالب)، فالتقسيم ممكن يفرق بس في الحالة دي، والإجمالي لا.
 */
export const visibleCounts = (lesson: LessonView, hidden?: HiddenByLesson): LessonCountsView => {
  const gone = hidden?.get(lesson.lessonId);
  if (!gone) return { graded: lesson.graded, reviewed: lesson.reviewed, total: lesson.total };
  const removed = gone.graded + gone.reviewed + gone.unknown;
  const total = Math.max(0, lesson.total - removed);
  let graded = Math.max(0, lesson.graded - gone.graded - gone.unknown);
  const reviewed = Math.max(0, lesson.reviewed - gone.reviewed);
  if (graded + reviewed > total) graded = Math.max(0, total - reviewed);
  return { graded, reviewed, total: graded + reviewed };
};

/** الدروس اللي عندها أسئلة ظاهرة، بترتيب الكتاب */
export const lessonsWithQuestions = (meta: BankMeta, hidden?: HiddenByLesson): LessonView[] =>
  lessonViews(meta).filter(lesson => visibleCounts(lesson, hidden).total > 0);

/**
 * الدرس اللي بيغطي أكبر جزء من نطاق صفحات الجلسة.
 * نفس قاعدة `lessonForPages` في lib/questions، بس على المانيفست.
 */
export const lessonForPagesIn = (
  meta: BankMeta,
  pageFrom: number,
  pageTo: number
): LessonView | null => {
  const from = Math.min(pageFrom, pageTo);
  const to = Math.max(pageFrom, pageTo);
  let best: { lesson: LessonView; overlap: number } | null = null;
  for (const lesson of lessonViews(meta)) {
    if (!lesson.printedPage || !lesson.pageTo) continue;
    const overlap = Math.min(to, lesson.pageTo) - Math.max(from, lesson.printedPage) + 1;
    if (overlap <= 0) continue;
    if (!best || overlap > best.overlap) best = { lesson, overlap };
  }
  return best ? best.lesson : null;
};
