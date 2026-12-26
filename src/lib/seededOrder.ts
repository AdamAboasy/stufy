/**
 * ترتيب ثابت من بذرة: نفس البذرة ونفس المدخل بيدوا نفس الترتيب دايمًا.
 *
 * الأسئلة كانت بتتعرض بترتيب البنك، فطالب المجاني كان بيشوف نفس العشرة في نفس
 * الدرس كل مرة يفتحه، للأبد. البذرة هنا بتخلي الترتيب يتغيّر باليوم (أو بزرار
 * «بدّل الأسئلة») ويثبت في نفس اليوم: التحديث وإعادة الفتح ما بيبدّلوش الأسئلة
 * وسط المحاولة، وكل يوم بيجي بترتيب جديد.
 */
const hashRank = (seed: string, key: string): number => {
  const text = `${seed}|${key}`;
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

export const seededRank = (seed: string, key: string): number => hashRank(seed, key);

/** نسخة مرتبة ببذرة، من غير ما نلمس المصفوفة الأصلية. التعادل بيحسمه المفتاح نفسه */
export const seededSort = <T>(items: T[], seed: string, keyOf: (item: T) => string): T[] => {
  const list = Array.isArray(items) ? [...items] : [];
  return list.sort((a, b) => {
    const left = keyOf(a);
    const right = keyOf(b);
    return hashRank(seed, left) - hashRank(seed, right) || left.localeCompare(right);
  });
};
