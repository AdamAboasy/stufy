/**
 * خلط خيارات الاختيار من متعدد بترتيب ثابت مشتق من `id` السؤال.
 *
 * المشكلة اللي بيحلها: الإجابة الصح كانت في الخيار الأول في ٩٢٫٥٪ من الأسئلة،
 * فالطالب اللي بيدوس أول خيار بياخد ٩٢٪ من غير ما يقرأ.
 *
 * الترتيب deterministic: نفس السؤال بيدّي نفس الترتيب كل مرة (مهم عشان
 * الشكل يبقى ثابت للطالب ولسجلات المراجعة)، ومختلف بين سؤال وسؤال.
 */

/** الخيارات اللي لازم تفضل في الآخر */
const PINNED_LAST = /^(كل ما سبق|جميع ما سبق|كل مما سبق|لا شيء مما سبق|لا شىء مما سبق|لا شيء|لا شئ|none of the above|all of the above)$/i;

const isPinned = (option: string): boolean => PINNED_LAST.test(option.trim().replace(/[.،,]\s*$/, ''));

/** FNV-1a — مولد أرقام ثابت من نص */
const hash = (text: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
};

const mulberry32 = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/**
 * بيرجع الخيارات بترتيب مخلوط. أسئلة الخيارين (صح/خطأ) والـopen بتفضل زي ما هي.
 * «كل ما سبق / لا شيء مما سبق» بتفضل في الآخر.
 */
export const shuffledOptions = (id: string, options: string[]): string[] => {
  if (!Array.isArray(options) || options.length <= 2) return options;
  const pinned = options.filter(isPinned);
  const rest = options.filter(o => !isPinned(o));
  if (rest.length <= 1) return options;
  const rand = mulberry32(hash(id));
  const arr = [...rest];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return [...arr, ...pinned];
};

/** نسبة الإجابة الصح في الخيار الأول — مقياس الجودة */
export const firstOptionRate = (
  questions: { id: string; format?: string; options?: string[]; answer: string }[]
): { first: number; total: number } => {
  let first = 0;
  let total = 0;
  for (const q of questions) {
    if (q.format !== 'mcq' || !q.options || q.options.length < 3) continue;
    total += 1;
    if (q.options[0]?.trim() === q.answer?.trim()) first += 1;
  }
  return { first, total };
};
