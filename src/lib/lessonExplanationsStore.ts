/**
 * قراءة وكتابة شرح الدروس في Firestore (المنطق النقي في `lessonExplanations.ts`).
 *
 * المسار: `lessonExplanations/{المادة}/items/{bookKey~lessonId}`.
 * - الطالب: قراءة مستند واحد عند فتح الدرس، والقواعد ما بتسمحله إلا بالمتوافق عليه.
 * - المدرس: كتابة مسودة في مواده، ومدرس تاني (أو السوبر أدمن) يوافق أو يطلب تعديل.
 * كل كتابة في ترانساكشن بتقرا النسخة اللي المدرس شافها وبتزوّد `version` واحد.
 */
import { doc, getDoc, runTransaction } from 'firebase/firestore';
import { db } from './firebase';
import { subjectOfBook } from './subjects';
import {
  MAX_NOTE_CHARS,
  approveBlock,
  cleanSections,
  explanationDocKey,
  isVisibleToStudent,
  sameSections,
  sectionIssue,
  type ApproveBlock,
  type ExplanationIssue,
  type ExplanationLang,
  type ExplanationSection,
  type LessonExplanation
} from './lessonExplanations';

export const EXPLANATIONS_COLLECTION = 'lessonExplanations';

const ref = (bookKey: string, lessonId: string) =>
  doc(db, EXPLANATIONS_COLLECTION, subjectOfBook(bookKey), 'items', explanationDocKey(bookKey, lessonId));

/** للطالب: الشرح المتوافق عليه أو null. أي خطأ (أوفلاين، صلاحية) = مفيش شرح، مش خطأ للطالب */
export const fetchApprovedExplanation = async (
  bookKey: string,
  lessonId: string
): Promise<LessonExplanation | null> => {
  try {
    const snap = await getDoc(ref(bookKey, lessonId));
    if (!snap.exists()) return null;
    const data = snap.data() as LessonExplanation;
    return isVisibleToStudent(data, bookKey, lessonId) ? data : null;
  } catch {
    return null;
  }
};

/** للمدرس/الإدارة: الشرح بأي حالة. بيرمي الخطأ عشان الشاشة تعرضه */
export const fetchExplanationForReview = async (
  bookKey: string,
  lessonId: string
): Promise<LessonExplanation | null> => {
  const snap = await getDoc(ref(bookKey, lessonId));
  return snap.exists() ? (snap.data() as LessonExplanation) : null;
};

export interface Actor {
  uid: string;
  name: string;
  isSuperAdmin: boolean;
}

export type SaveResult =
  | { ok: true; explanation: LessonExplanation }
  | { ok: false; error: ExplanationIssue | 'conflict' | 'unchanged' | 'failed' };

/** حفظ مسودة: أي تعديل في المحتوى بيرجّع الحالة لـ draft ويسحب الموافقة */
export const saveExplanationDraft = async (input: {
  bookKey: string;
  lessonId: string;
  lang: ExplanationLang;
  sections: ExplanationSection[];
  /** النسخة اللي الشاشة شافتها (0 = مفيش شرح لسه). لو اتغيّرت بنفشل بـconflict */
  seenVersion: number;
  actor: Actor;
}): Promise<SaveResult> => {
  const sections = cleanSections(input.sections);
  const issue = sectionIssue(sections);
  if (issue) return { ok: false, error: issue };
  const target = ref(input.bookKey, input.lessonId);
  try {
    const saved = await runTransaction(db, async tx => {
      const snap = await tx.get(target);
      const previous = snap.exists() ? (snap.data() as LessonExplanation) : null;
      if ((previous?.version ?? 0) !== input.seenVersion) throw new Error('conflict');
      if (previous && previous.lang === input.lang && sameSections(previous.sections, sections)) {
        throw new Error('unchanged');
      }
      const next: LessonExplanation = {
        bookKey: input.bookKey,
        subject: subjectOfBook(input.bookKey),
        lessonId: input.lessonId,
        lang: input.lang,
        sections,
        status: 'draft',
        version: (previous?.version ?? 0) + 1,
        authorUid: input.actor.uid,
        authorName: input.actor.name,
        updatedAt: new Date().toISOString()
      };
      tx.set(target, next);
      return next;
    });
    return { ok: true, explanation: saved };
  } catch (error) {
    const message = (error as Error)?.message;
    if (message === 'conflict' || message === 'unchanged') return { ok: false, error: message };
    return { ok: false, error: 'failed' };
  }
};

export type ReviewResult =
  | { ok: true; explanation: LessonExplanation }
  | { ok: false; error: ApproveBlock | 'conflict' | 'not-draft' | 'failed' };

/** قرار المراجع: موافقة أو طلب تعديل (على مسودة بس، والمحتوى ما بيتغيرش) */
export const reviewExplanation = async (input: {
  bookKey: string;
  lessonId: string;
  decision: 'approved' | 'changes_requested';
  note?: string;
  seenVersion: number;
  actor: Actor;
}): Promise<ReviewResult> => {
  const target = ref(input.bookKey, input.lessonId);
  try {
    const saved = await runTransaction(db, async tx => {
      const snap = await tx.get(target);
      if (!snap.exists()) throw new Error('conflict');
      const previous = snap.data() as LessonExplanation;
      if (previous.version !== input.seenVersion) throw new Error('conflict');
      if (previous.status !== 'draft') throw new Error('not-draft');
      if (input.decision === 'approved') {
        const block = approveBlock(previous, input.actor.uid, input.actor.isSuperAdmin);
        if (block) throw new Error(block);
      }
      const note = (input.note ?? '').trim().slice(0, MAX_NOTE_CHARS);
      const now = new Date().toISOString();
      const next: LessonExplanation = {
        ...previous,
        status: input.decision,
        version: previous.version + 1,
        reviewedByUid: input.actor.uid,
        reviewedAt: now,
        updatedAt: now,
        ...(note ? { reviewNote: note } : {})
      };
      if (!note) delete next.reviewNote;
      tx.set(target, next);
      return next;
    });
    return { ok: true, explanation: saved };
  } catch (error) {
    const message = (error as Error)?.message;
    if (
      message === 'conflict' ||
      message === 'not-draft' ||
      message === 'bad-shape' ||
      message === 'own-edit' ||
      message === 'few-sections' ||
      message === 'words-low' ||
      message === 'words-high'
    ) {
      return { ok: false, error: message };
    }
    return { ok: false, error: 'failed' };
  }
};
