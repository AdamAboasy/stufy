/**
 * أسئلة اتشالت من المراجعة.
 *
 * الأسئلة نفسها بتتولّد في ملفات في الريبو، فالإدارة محتاجة مكان تحفظ فيه
 * «السؤال ده مششال». بنحفظ مستند لكل سؤال مشال في `question_hidden`،
 * والطالب مش بيشوفه بعد كده. الحذف بالجملة = كتابة مستندات الدرس مرة واحدة.
 *
 * المستند بيحمل `lessonId` و`format`: الاتنين بيكفّوا إن شاشة القايمة تحسب
 * عدّاد الدرس بدقة من غير ما تنزّل البنك. المستندات القديمة (قبل ٢٠٢٦-١٢-١٦)
 * مفيهاش `format`، ودول بيتحسبوا في `unknown` وبيتعاملوا في العدّاد.
 */
import { collection, deleteDoc, doc, onSnapshot, writeBatch } from 'firebase/firestore';
import { db } from './firebase.ts';
import { hiddenCountsFrom, type HiddenByLesson } from './questionIndex';
import type { GeneratedQuestion } from './questions';

export const HIDDEN_COLLECTION = 'question_hidden';

export const subscribeHidden = (
  onChange: (ids: Set<string>, byLesson: HiddenByLesson) => void
): (() => void) => {
  try {
    return onSnapshot(
      collection(db, HIDDEN_COLLECTION),
      snap => {
        const docs = snap.docs.map(entry => {
          const data = entry.data() as { lessonId?: unknown; format?: unknown };
          return { lessonId: data.lessonId, format: data.format };
        });
        onChange(new Set(snap.docs.map(entry => entry.id)), hiddenCountsFrom(docs));
      },
      () => onChange(new Set(), new Map())
    );
  } catch {
    onChange(new Set(), new Map());
    return () => undefined;
  }
};

/** حذف سؤال أو درس كامل: كل السؤال اللي في الدرس بيتشال في كتابة واحدة */
export const hideQuestions = async (questions: GeneratedQuestion[], bookKey: string): Promise<void> => {
  if (questions.length === 0) return;
  const batch = writeBatch(db);
  for (const q of questions) {
    batch.set(doc(db, HIDDEN_COLLECTION, q.id), {
      lessonId: q.lessonId,
      bookKey,
      format: q.format,
      hiddenAt: new Date().toISOString()
    });
  }
  await batch.commit();
};

export const unhideQuestion = async (id: string): Promise<void> => {
  await deleteDoc(doc(db, HIDDEN_COLLECTION, id));
};
