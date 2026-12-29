/**
 * مخزن الإجابات المحمية (سيرفر).
 * =========================================
 * الإجابات مش في الملفات الساكنة — هي في Firestore في مجموعة
 * `protectedQuestions`، ومفيش ولا عميل يقدر يقراها (قواعد الأمان:
 * `allow read, write: if false`). السيرفر هو الوحيد اللي بيقراها، وبحساب
 * الخدمة اللي بيتجاوز القواعد.
 *
 * الشكل: لكل بنك مستند أو أكتر (لأن Firestore بيقبل ١ ميجا في المستند
 * بس، وأكبر بنك عندنا ≈ ٩٧٥ كيلوبايت). كل مستند = جزء من الخريطة
 * `{ questionId: { answer, answerNote?, explain? } }` متسلسل كـ JSON
 * (سلسلة نصية واحدة — أرخص من خريطة Firestore المتداخلة وأسرع في القراءة).
 *
 * المستند بيتقسم بـ`bankId` (لازم يبقى في الفهرس لو الاستعلام اتقفل بـwhere)
 * و`chunk` (ترتيب الأجزاء).
 */
import { decodeFsValue, runQueryFirestore } from './firestore.ts';
import type { BankAnswers, ProtectedAnswer } from '../../src/lib/protectedQuestions.ts';

/** مجموعة الإجابات المحمية — ممنوعة للعميل في `firestore.rules` */
export const PROTECTED_COLLECTION = 'protectedQuestions';

/** أقصى حجم لجزء واحد (بأمان تحت حد المستند ١ ميجا) */
export const MAX_CHUNK_BYTES = 400_000;

/**
 * تقسيم إجابات البنك لأجزاء: كل جزء سلسلة JSON أصغر من الحد.
 * الترتيب ثابت (ترتيب مفاتيح الخريطة) عشان إعادة البناء تكون متطابقة.
 */
export const chunkAnswers = (answers: BankAnswers, limit: number = MAX_CHUNK_BYTES): string[] => {
  const max = Math.max(1024, Math.floor(limit));
  const chunks: string[] = [];
  let current: Record<string, ProtectedAnswer> = {};
  let size = 2; // القوسين
  for (const [id, entry] of Object.entries(answers)) {
    const entrySize = JSON.stringify({ [id]: entry }).length + 1;
    const count = Object.keys(current).length;
    if (count > 0 && size + entrySize > max) {
      chunks.push(JSON.stringify(current));
      current = {};
      size = 2;
    }
    current[id] = entry;
    size += entrySize;
  }
  if (Object.keys(current).length > 0) chunks.push(JSON.stringify(current));
  return chunks;
};

/**
 * إجابات بنك واحد من المخزن. `null` = البنك مش متخزّن (سواء مش موجود أو
 * مفيش إجابات ليه). الأجزاء بتتجمع في خريطة واحدة.
 */
export const loadBankAnswers = async (bookKey: string): Promise<BankAnswers | null> => {
  const key = String(bookKey || '').trim();
  if (!key) return null;
  const rows = await runQueryFirestore(PROTECTED_COLLECTION, {
    where: { field: 'bankId', value: key },
    select: ['bankId', 'chunk', 'payload', 'questions']
  });
  if (!rows.length) return null;
  const out: BankAnswers = {};
  for (const row of rows) {
    const payload = decodeFsValue(row.fields?.payload);
    if (typeof payload !== 'string' || !payload) continue;
    try {
      const parsed = JSON.parse(payload) as BankAnswers;
      if (parsed && typeof parsed === 'object') Object.assign(out, parsed);
    } catch {
      // جزء تالف: بنكمل بالاقي (الباقي صح)، ونتخطاه
    }
  }
  return Object.keys(out).length > 0 ? out : null;
};
