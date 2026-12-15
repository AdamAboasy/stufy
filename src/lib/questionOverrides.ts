/**
 * أسئلة اتشالت من المراجعة.
 *
 * الأسئلة نفسها بتتولّد في ملفات في الريبو، فالإدارة محتاجة مكان تحفظ فيه
 * «السؤال ده مششال». بنحفظ مستند لكل سؤال مشال في `question_hidden`،
 * والطالب مش بيشوفه بعد كده. الحذف بالجملة = كتابة مستندات الدرس مرة واحدة.
 */
import { collection, deleteDoc, doc, onSnapshot, writeBatch } from 'firebase/firestore';
import { db } from './firebase.ts';

export const HIDDEN_COLLECTION = 'question_hidden';

export const subscribeHidden = (onChange: (ids: Set<string>) => void): (() => void) => {
  try {
    return onSnapshot(
      collection(db, HIDDEN_COLLECTION),
      snap => onChange(new Set(snap.docs.map(d => d.id))),
      () => onChange(new Set())
    );
  } catch {
    onChange(new Set());
    return () => undefined;
  }
};

/** حذف سؤال أو درس كامل: كل السؤال اللي في الدرس بيتشال في كتابة واحدة */
export const hideQuestions = async (ids: string[], meta: { lessonId: string; bookKey: string }): Promise<void> => {
  if (ids.length === 0) return;
  const batch = writeBatch(db);
  for (const id of ids) {
    batch.set(doc(db, HIDDEN_COLLECTION, id), {
      lessonId: meta.lessonId,
      bookKey: meta.bookKey,
      hiddenAt: new Date().toISOString()
    });
  }
  await batch.commit();
};

export const unhideQuestion = async (id: string): Promise<void> => {
  await deleteDoc(doc(db, HIDDEN_COLLECTION, id));
};
