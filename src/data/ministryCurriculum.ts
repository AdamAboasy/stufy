/**
 * ربط فهارس كتب الوزارة (الترم الأول 2026/27) بمنهج التطبيق.
 * البيانات في ministry/term1-2026-27.ts (مولَّدة من ملف xlsx بالسكريبت scripts/build-ministry-curriculum.py).
 * Pure module — unit-tested with node --test.
 */
import type { AcademicPath } from '../types/index.ts';
import type { CurriculumChapter, CurriculumSubject } from './curriculum.ts';
import { estimateLessons } from './curriculum.ts';
import { MINISTRY_TERM1, type MinistryBookData } from './ministry/term1-2026-27.ts';

type Variant = 'ar' | 'en' | 'fr' | 'any';

/** مواد لغة تدريسها واحدة للكل (مش بتتفرّق بين عربي ولغات) */
const SHARED_LANGUAGE = new Set([
  'arabic', 'english', 'social', 'history', 'geography', 'psychology',
  'second-english', 'second-french', 'second-german', 'second-italian', 'second-spanish', 'second-chinese'
]);

const variantsFor = (ministryId: string, path: Partial<AcademicPath>): Variant[] => {
  if (SHARED_LANGUAGE.has(ministryId)) return ['any', 'ar', 'en'];
  return path.languageTrack === 'languages' ? ['en', 'fr', 'ar'] : ['ar', 'any'];
};

export const findMinistryBook = (
  system: 'g' | 'b',
  stageId: string,
  ministryId: string,
  path: Partial<AcademicPath>
): MinistryBookData | undefined => {
  for (const v of variantsFor(ministryId, path)) {
    const hit = MINISTRY_TERM1[`${system}|${stageId}|${ministryId}|${v}`];
    if (hit) return hit;
  }
  return undefined;
};

/** id المادة في التطبيق → id الكتاب في ملف الوزارة (حسب المرحلة والمسار) */
export const ministryIdFor = (
  stageId: string,
  subjectId: string,
  path: Partial<AcademicPath>
): string | null => {
  const bac = path.system === 'baccalaureate';
  if (path.system === 'azhar') return null;
  if (subjectId === 'math') {
    if (stageId === 'sec-2' && !bac) return path.generalStream === 'science' ? 'math-pure' : 'math-general';
    if (stageId === 'sec-3') return 'math-pure';
    return 'math';
  }
  const direct = new Set([
    'arabic', 'english', 'social', 'science', 'physics', 'chemistry', 'biology', 'history', 'geography',
    'psychology', 'statistics', 'programming', 'business-admin', 'accounting'
  ]);
  return direct.has(subjectId) ? subjectId : null;
};

const chapterFrom = (subjectId: string, stageId: string, c: MinistryBookData['chapters'][number], index: number): CurriculumChapter => {
  const lessonList = c.l.map(([title, page]) => ({ title, ...(page ? { page } : {}) }));
  const estimated = lessonList.length === 0;
  return {
    id: `${stageId}-${subjectId}-m${index + 1}`,
    titleAr: c.t,
    titleEn: c.t,
    lessons: estimated ? estimateLessons(subjectId, c.t) : lessonList.length,
    lessonsEstimated: estimated || undefined,
    lessonList: estimated ? undefined : lessonList
  };
};

export const subjectFromBook = (base: CurriculumSubject, stageId: string, book: MinistryBookData): CurriculumSubject => ({
  ...base,
  verified: true,
  chapters: book.chapters.map((c, i) => chapterFrom(base.id, stageId, c, i))
});

/** لو فيه كتاب للوزارة للمادة دي بنستبدل أبوابها بفهرس الكتاب الحقيقي */
export const applyMinistry = (
  subject: CurriculumSubject,
  stageId: string,
  path: Partial<AcademicPath>
): CurriculumSubject => {
  const id = ministryIdFor(stageId, subject.id, path);
  if (!id) return subject;
  const book = findMinistryBook(path.system === 'baccalaureate' ? 'b' : 'g', stageId, id, path)
    || (path.system === 'baccalaureate' ? findMinistryBook('g', stageId, id, path) : undefined);
  return book ? subjectFromBook(subject, stageId, book) : subject;
};

/** العلوم المتكاملة (أولى ثانوي): بتحل محل فيزياء/كيمياء/أحياء */
export const integratedScience = (stageId: string, path: Partial<AcademicPath>): CurriculumSubject | null => {
  const book = findMinistryBook('g', stageId, 'integrated-science', path);
  if (!book) return null;
  return subjectFromBook(
    { id: 'integrated-science', name: 'Integrated Science', nameAr: 'العلوم المتكاملة', minutesPerLesson: 45, chapters: [] },
    stageId,
    book
  );
};

/** كتاب اللغة التانية (لو الوزارة نشرته للمرحلة دي) */
export const secondLanguageBook = (
  stageId: string,
  code: string,
  path: Partial<AcademicPath>
): MinistryBookData | undefined =>
  (path.system === 'baccalaureate' ? MINISTRY_TERM1[`b|${stageId}|second-${code}|any`] : undefined) ||
  MINISTRY_TERM1[`g|${stageId}|second-${code}|any`];
