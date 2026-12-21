/**
 * كتابة وقراءة تعديلات المدرسين في Firestore.
 *
 * المسار: `questionReviews/{المادة}/books/{bookKey}/items/{questionId}`.
 * المادة جزء من المسار مش حقل، عشان قواعد الأمان تعرف صلاحية المدرس من
 * المسار نفسه، مش من قيمة ممكن المدرس يكتبها.
 *
 * كل كتابة بتتم في ترانساكشن: بتقرا النسخة اللي المدرس شافها، ولو اتغيّرت
 * بتفشل بـconflict، وبتكتب صف سجل التغيير في نفس العملية.
 */

import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  where
} from 'firebase/firestore';
import { db } from './firebase';
import { customQuestionFields, type ActorRole, type QuestionChange, type QuestionPatch, type QuestionReview, type ReviewStatus } from './reviewMerge';
import { subjectOfBook } from './subjects';
import type { GeneratedQuestion } from './questions';

export const REVIEWS_COLLECTION = 'questionReviews';
export const CHANGES_COLLECTION = 'questionChanges';

const itemsRef = (bookKey: string) =>
  collection(db, REVIEWS_COLLECTION, subjectOfBook(bookKey), 'books', bookKey, 'items');

const toReview = (id: string, data: Record<string, unknown>): QuestionReview => ({
  ...(data as unknown as QuestionReview),
  questionId: id
});

export const fetchBookReviews = async (bookKey: string): Promise<QuestionReview[]> => {
  const snap = await getDocs(itemsRef(bookKey));
  return snap.docs.map(entry => toReview(entry.id, entry.data()));
};

export const subscribeBookReviews = (
  bookKey: string,
  onChange: (reviews: QuestionReview[]) => void
): (() => void) => {
  try {
    return onSnapshot(
      itemsRef(bookKey),
      snap => onChange(snap.docs.map(entry => toReview(entry.id, entry.data()))),
      () => onChange([])
    );
  } catch {
    onChange([]);
    return () => undefined;
  }
};

export interface CommitInput {
  questionId: string;
  bookKey: string;
  lessonId: string;
  status: ReviewStatus;
  /** undefined = سيب التعديل اللي موجود، null = شيله، كائن = بدّله */
  patch?: QuestionPatch | null;
  note?: string;
  /** سؤال جديد كامل، لو ده سؤال المدرس ضافه */
  customQuestion?: GeneratedQuestion;
  teacherUid: string;
  teacherName: string;
  /** دور اللي بيكتب: مدرس ولا إدارة. بيتسجل في صف السجل */
  actorRole?: ActorRole;
  /** النسخة اللي المدرس شافها على الشاشة */
  expectedVersion: number;
}

export type CommitResult = { ok: true; version: number } | { ok: false; reason: 'conflict' | 'failed' };

class ConflictError extends Error {
  constructor() {
    super('version-conflict');
  }
}

export const commitReview = async (input: CommitInput): Promise<CommitResult> => {
  const subject = subjectOfBook(input.bookKey);
  const reviewRef = doc(db, REVIEWS_COLLECTION, subject, 'books', input.bookKey, 'items', input.questionId);
  const changeRef = doc(collection(db, CHANGES_COLLECTION));
  const now = new Date().toISOString();

  try {
    const version = await runTransaction(db, async transaction => {
      const snap = await transaction.get(reviewRef);
      const currentVersion = snap.exists() ? Number(snap.data().version ?? 0) : 0;
      if (currentVersion !== input.expectedVersion) throw new ConflictError();

      const existingPatch = snap.exists() ? ((snap.data().patch as QuestionPatch | undefined) ?? null) : null;
      const nextPatch = input.patch === undefined ? existingPatch : input.patch;

      const data: Record<string, unknown> = {
        questionId: input.questionId,
        bookKey: input.bookKey,
        subject,
        lessonId: input.lessonId,
        status: input.status,
        version: currentVersion + 1,
        teacherUid: input.teacherUid,
        teacherName: input.teacherName,
        reviewedAt: now,
        updatedAt: now
      };
      if (nextPatch) data.patch = nextPatch;
      if (input.note) data.note = input.note;
      if (input.customQuestion) {
        data.custom = true;
        data.question = input.customQuestion;
      } else if (snap.exists()) {
        // قرار على سؤال مدرس ضافه من غير ما اللي بيكتب يبعت السؤال نفسه:
        // بنحافظ على اللي في المستند بدل ما نمسحه
        Object.assign(data, customQuestionFields(snap.data()));
      }

      transaction.set(reviewRef, data);
      transaction.set(changeRef, {
        questionId: input.questionId,
        bookKey: input.bookKey,
        subject,
        lessonId: input.lessonId,
        // الإضافة بتيجي بحالة edited أصلًا، فالحالة هي الفعل دايمًا:
        // تأكيد سؤال مضاف ما يتسجلش تعديل
        action: input.status,
        before: existingPatch,
        after: nextPatch,
        teacherUid: input.teacherUid,
        teacherName: input.teacherName,
        actorRole: input.actorRole ?? 'TEACHER',
        at: now
      });
      return currentVersion + 1;
    });
    return { ok: true, version };
  } catch (error) {
    if (error instanceof ConflictError) return { ok: false, reason: 'conflict' };
    return { ok: false, reason: 'failed' };
  }
};

/**
 * رجوع الإدارة عن تعديل: بيرجّع الحالة اللي كانت قبل التغيير، وبيكتب صف
 * جديد في السجل بعلامة reverted. مفيش مسح للسجل، عشان ما يضيعش الأثر.
 */
export const revertChange = async (
  change: QuestionChange,
  adminUid: string,
  adminName: string,
  adminRole: ActorRole = 'SUPER_ADMIN'
): Promise<CommitResult> => {
  const reviewRef = doc(db, REVIEWS_COLLECTION, change.subject, 'books', change.bookKey, 'items', change.questionId);
  const changeRef = doc(collection(db, CHANGES_COLLECTION));
  const now = new Date().toISOString();
  try {
    await runTransaction(db, async transaction => {
      const snap = await transaction.get(reviewRef);
      const currentVersion = snap.exists() ? Number(snap.data().version ?? 0) : 0;
      const restored = change.before ?? null;
      const data: Record<string, unknown> = {
        questionId: change.questionId,
        bookKey: change.bookKey,
        subject: change.subject,
        lessonId: change.lessonId,
        status: restored ? 'edited' : 'approved',
        version: currentVersion + 1,
        teacherUid: adminUid,
        teacherName: adminName,
        reviewedAt: now,
        updatedAt: now
      };
      if (restored) data.patch = restored;
      // التراجع بيرجّع التعديل، مش بيمسح سؤال المدرس المضاف نفسه
      if (snap.exists()) Object.assign(data, customQuestionFields(snap.data()));
      transaction.set(reviewRef, data);
      transaction.set(changeRef, {
        questionId: change.questionId,
        bookKey: change.bookKey,
        subject: change.subject,
        lessonId: change.lessonId,
        action: 'reverted',
        before: snap.exists() ? ((snap.data().patch as QuestionPatch | undefined) ?? null) : null,
        after: restored,
        teacherUid: adminUid,
        teacherName: adminName,
        actorRole: adminRole,
        at: now
      });
    });
    return { ok: true, version: 0 };
  } catch {
    return { ok: false, reason: 'failed' };
  }
};

/** سجل التغييرات من وقت معيّن، الأحدث الأول. شاشة الإدارة بتقرا منه */
export const fetchChangesSince = async (sinceIso: string, max = 300): Promise<QuestionChange[]> => {
  const snap = await getDocs(
    query(collection(db, CHANGES_COLLECTION), where('at', '>=', sinceIso), orderBy('at', 'desc'), limit(max))
  );
  return snap.docs.map(entry => ({ ...(entry.data() as QuestionChange), id: entry.id }));
};
