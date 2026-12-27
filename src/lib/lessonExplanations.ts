/**
 * شرح الدرس المكتوب (الفجوة 2 من خطة التنفيذ، ديسمبر 2026).
 * =========================================================
 * شرح مكتوب لكل درس، بيظهر للطالب فوق أسئلة الدرس **بعد** ما مدرس يوافق عليه.
 *
 * المسار في Firestore: `lessonExplanations/{المادة}/items/{مفتاح}`
 * المادة جزء من المسار (زي `questionReviews`) عشان القواعد تعرف صلاحية المدرس
 * من المسار نفسه. المستند بيتحمّل عند فتح الدرس بس (قراءة واحدة)، فمفيش
 * أي نص شرح جوه الـbundle ولا في ملفات البنوك.
 *
 * دورة الحالة:
 *   draft ──(مراجع غير الكاتب)──▶ approved
 *   draft ──(مراجع)──────────────▶ changes_requested
 *   أي حالة ──(تعديل المحتوى)────▶ draft   (التعديل بيسحب الموافقة)
 *
 * الملف ده نقي (من غير Firebase) عشان يتختبر بـ `node --test`.
 */

export type ExplanationStatus = 'draft' | 'changes_requested' | 'approved';
export type ExplanationLang = 'ar' | 'en';

export interface ExplanationSection {
  heading: string;
  body: string;
}

export interface LessonExplanation {
  bookKey: string;
  subject: string;
  lessonId: string;
  lang: ExplanationLang;
  sections: ExplanationSection[];
  status: ExplanationStatus;
  /** رقم النسخة: كل كتابة = النسخة اللي قبلها + 1 */
  version: number;
  /** آخر من عدّل المحتوى (مش بالضرورة أول كاتب): هو اللي ما ينفعش يوافق */
  authorUid: string;
  authorName: string;
  reviewedByUid?: string;
  reviewedAt?: string;
  reviewNote?: string;
  updatedAt: string;
}

export const MAX_SECTIONS = 8;
export const MAX_HEADING_CHARS = 120;
export const MAX_BODY_CHARS = 2500;
export const MAX_NOTE_CHARS = 500;
/** نطاق الكلمات المطلوب للموافقة (الشرح المستهدف 600–900 كلمة) */
export const APPROVE_MIN_WORDS = 400;
export const APPROVE_MAX_WORDS = 1200;
export const APPROVE_MIN_SECTIONS = 2;

export type ExplanationIssue =
  | 'no-sections'
  | 'too-many-sections'
  | 'empty-heading'
  | 'empty-body'
  | 'heading-too-long'
  | 'body-too-long';

/** مفتاح المستند: معرّف البنك + معرّف الدرس، من غير `/` (ممنوعة في معرّفات المستندات) */
export const explanationDocKey = (bookKey: string, lessonId: string): string =>
  `${bookKey}~${lessonId}`.replace(/[/\s]+/g, '_');

export const countWords = (sections: readonly ExplanationSection[]): number =>
  sections.reduce((total, section) => {
    const text = `${section.heading} ${section.body}`.trim();
    return total + (text ? text.split(/\s+/u).length : 0);
  }, 0);

/** مشاكل الشكل اللي بتمنع الحفظ (مش مشاكل المحتوى) */
export const sectionIssue = (sections: readonly ExplanationSection[]): ExplanationIssue | null => {
  if (sections.length === 0) return 'no-sections';
  if (sections.length > MAX_SECTIONS) return 'too-many-sections';
  for (const section of sections) {
    const heading = section.heading.trim();
    const body = section.body.trim();
    if (!heading) return 'empty-heading';
    if (!body) return 'empty-body';
    if (heading.length > MAX_HEADING_CHARS) return 'heading-too-long';
    if (body.length > MAX_BODY_CHARS) return 'body-too-long';
  }
  return null;
};

export const ISSUE_TEXT: Record<ExplanationIssue, { ar: string; en: string }> = {
  'no-sections': { ar: 'أضف قسم واحد على الأقل.', en: 'Add at least one section.' },
  'too-many-sections': { ar: `الحد الأقصى ${MAX_SECTIONS} أقسام.`, en: `At most ${MAX_SECTIONS} sections.` },
  'empty-heading': { ar: 'كل قسم لازم له عنوان.', en: 'Every section needs a heading.' },
  'empty-body': { ar: 'كل قسم لازم له نص.', en: 'Every section needs text.' },
  'heading-too-long': { ar: `العنوان أطول من ${MAX_HEADING_CHARS} حرف.`, en: `A heading is over ${MAX_HEADING_CHARS} characters.` },
  'body-too-long': { ar: `نص القسم أطول من ${MAX_BODY_CHARS} حرف.`, en: `A section is over ${MAX_BODY_CHARS} characters.` }
};

export type ApproveBlock = 'words-low' | 'words-high' | 'few-sections' | 'own-edit' | 'bad-shape';

/**
 * هل المراجع ده يقدر يوافق على الشرح ده؟ نفس شرط القواعد (مش الكاتب نفسه إلا
 * السوبر أدمن) + حدود الطول. بيرجّع سبب المنع أو null.
 */
export const approveBlock = (
  explanation: Pick<LessonExplanation, 'sections' | 'authorUid'>,
  reviewerUid: string,
  reviewerIsSuperAdmin: boolean
): ApproveBlock | null => {
  if (sectionIssue(explanation.sections)) return 'bad-shape';
  if (!reviewerIsSuperAdmin && explanation.authorUid === reviewerUid) return 'own-edit';
  if (explanation.sections.length < APPROVE_MIN_SECTIONS) return 'few-sections';
  const words = countWords(explanation.sections);
  if (words < APPROVE_MIN_WORDS) return 'words-low';
  if (words > APPROVE_MAX_WORDS) return 'words-high';
  return null;
};

export const APPROVE_BLOCK_TEXT: Record<ApproveBlock, { ar: string; en: string }> = {
  'bad-shape': { ar: 'الشرح فيه قسم ناقص.', en: 'A section is incomplete.' },
  'own-edit': { ar: 'مدرس تاني لازم يوافق على الشرح اللي كتبته.', en: 'Another teacher must approve what you wrote.' },
  'few-sections': { ar: `الشرح محتاج ${APPROVE_MIN_SECTIONS} أقسام على الأقل.`, en: `Needs at least ${APPROVE_MIN_SECTIONS} sections.` },
  'words-low': { ar: `الشرح أقصر من ${APPROVE_MIN_WORDS} كلمة.`, en: `Shorter than ${APPROVE_MIN_WORDS} words.` },
  'words-high': { ar: `الشرح أطول من ${APPROVE_MAX_WORDS} كلمة.`, en: `Longer than ${APPROVE_MAX_WORDS} words.` }
};

/** الطالب بيشوف الشرح لو متوافق عليه بس، وبالمعرّف اللي طلبه (دفاع زيادة فوق القواعد) */
export const isVisibleToStudent = (
  explanation: Pick<LessonExplanation, 'status' | 'bookKey' | 'lessonId'> | null | undefined,
  bookKey: string,
  lessonId: string
): boolean =>
  !!explanation &&
  explanation.status === 'approved' &&
  explanation.bookKey === bookKey &&
  explanation.lessonId === lessonId;

export const sameSections = (a: readonly ExplanationSection[], b: readonly ExplanationSection[]): boolean =>
  a.length === b.length && a.every((s, i) => s.heading === b[i].heading && s.body === b[i].body);

/**
 * الحالة بعد حفظ تعديل: أي تغيير في المحتوى بيرجّع الشرح لـ draft (بيسحب
 * الموافقة). لو المحتوى ما اتغيرش، الحالة زي ما هي.
 */
export const statusAfterEdit = (
  previous: Pick<LessonExplanation, 'status' | 'sections'> | null,
  nextSections: readonly ExplanationSection[]
): ExplanationStatus => {
  if (!previous) return 'draft';
  return sameSections(previous.sections, nextSections) ? previous.status : 'draft';
};

export const cleanSections = (sections: readonly ExplanationSection[]): ExplanationSection[] =>
  sections.map(s => ({ heading: s.heading.trim(), body: s.body.trim() }));
