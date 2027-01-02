/**
 * build-non-lessons — يبني قايمة الدروس المسجّلة «مش درس» للتطبيق
 * ================================================================
 * المصدر الوحيد للحقيقة هو `src/data/ministry/overrides.json` (مفتاح
 * `nonLessonLessons`): خط إنتاج المنهج بيسجّل فيه الصفحات اللي مش دروس —
 * فهرس، صفحة أهداف، جدول متابعة، نموذج إجابة، فاصل وحدة، مراجع.
 *
 * الملف ده بيحوّل السجل لملف صغير التطبيق بيقراه وقت البناء، بدل ما يستورد
 * `overrides.json` كله (٢١٦ كيلو) عشان تلات قوايم. الملف المولَّد
 * `src/data/ministry/nonLessons.ts` بيتحقق منه `tests/nonLessons.test.ts`
 * ويفشل لو خرج عن السجل.
 *
 * التشغيل: node scripts/build-non-lessons.mjs
 *         node scripts/build-non-lessons.mjs --check   (يفشل لو الملف مش مطابق)
 */
import { readFileSync, writeFileSync } from 'node:fs';

const OVERRIDES = 'src/data/ministry/overrides.json';
const OUT = 'src/data/ministry/nonLessons.ts';
const HEADER = `/**
 * دروس مسجّلة «مش درس» — **مولَّد، ماتعدّلوش يدوي**.
 * ==================================================
 * المصدر: \`src/data/ministry/overrides.json\` → \`nonLessonLessons\`.
 * التوليد: \`node scripts/build-non-lessons.mjs\`، والفحص في \`tests/nonLessons.test.ts\`.
 *
 * اللي بيدخل هنا صفحات مش محتوى دراسي: فهرس الكتاب، صفحة أهداف/نواتج، جدول
 * متابعة الطالب، نموذج إجابة، فاصل وحدة، قائمة مراجع. الصفوف نفسها بتفضل في
 * بيانات المنهج والبنوك وعداداتها — القايمة دي للعرض والتخطيط بس.
 */
`;

/** شكل السجل اللي التطبيق بيقراه */
const build = (overrides) => {
  const rows = new Map();
  const titles = new Map();
  const ids = [];
  for (const entry of overrides.nonLessonLessons || []) {
    const book = String(entry.book || '');
    const lessonId = String(entry.lessonId || '');
    if (!book || !lessonId.startsWith(`${book}|`)) continue;
    ids.push(lessonId);
    const slug = lessonId.slice(book.length + 1);
    if (/^\d+$/.test(slug)) {
      if (!rows.has(book)) rows.set(book, new Set());
      rows.get(book).add(Number(slug));
    }
    const title = String(entry.title || '').trim();
    if (title) {
      if (!titles.has(book)) titles.set(book, new Set());
      titles.get(book).add(title);
    }
  }
  const books = [...new Set([...rows.keys(), ...titles.keys()])].sort();
  return {
    ids: [...new Set(ids)].sort(),
    books: books.map(book => ({
      book,
      rows: [...(rows.get(book) || new Set())].sort((a, b) => a - b),
      titles: [...(titles.get(book) || new Set())]
    }))
  };
};

/** تطبيع عنوان لسطر مانيفست: المسافات والأقواس اللي فيها أرقام صفحات مش جزء من الاسم */
export const titleKeySource = `/**
 * مفتاح مقارنة عناوين الصفوف: مسافات موحّدة، وبدون قوس فيه أرقام صفحات
 * («الفهرس الإجمالي (ص 3–52)» = «الفهرس الإجمالي»). القوس اللي مفيهوش أرقام
 * بيفضل زي ما هو، فـ«نموذج تقييم أدائي مسرحي: (التقييم الذاتي)» مش بيتغيّر.
 */
export const nonLessonTitleKey = (title: string): string =>
  String(title || '')
    .replace(/\\s+/g, ' ')
    .replace(/\\s*\\([^()]*\\d[^()]*\\)/g, '')
    .trim();
`;

const render = ({ ids, books }) => {
  const body = books
    .map(({ book, rows, titles }) =>
      `  ${JSON.stringify(book)}: { rows: [${rows.join(', ')}], titles: [${titles
        .map(t => JSON.stringify(t))
        .join(', ')}] }`
    )
    .join(',\n');
  return `${HEADER}
export interface NonLessonBook {
  /** فهارس صفوف الكتاب بالترتيب المسطّح (أبواب الكتاب ثم صفوف الباب) */
  rows: readonly number[];
  /** عناوين الصفوف المسجّلة — للكتب اللي أبوابها فاضية من الصفوف */
  titles: readonly string[];
}

export const NON_LESSON_BOOKS: Readonly<Record<string, NonLessonBook>> = {
${body}
};

/** هويات دروس البنك المسجّلة «مش درس» (\`bookKey|slug\`) */
export const NON_LESSON_LESSON_IDS: readonly string[] = [
${ids.map(id => `  ${JSON.stringify(id)}`).join(',\n')}
];

const IDS = new Set(NON_LESSON_LESSON_IDS);

/** الدرس ده مسجّل إنه مش درس (صفحة فهرس/أهداف/جدول متابعة/إجابة/مراجع) */
export const isNonLessonLessonId = (lessonId: string | undefined | null): boolean =>
  !!lessonId && IDS.has(lessonId);

${titleKeySource}
const TITLE_KEYS = new Map<string, Set<string>>(
  Object.entries(NON_LESSON_BOOKS).map(([book, entry]) => [
    book,
    new Set(entry.titles.map(nonLessonTitleKey))
  ])
);

/** فهارس الصفوف المسجّلة «مش درس» في كتاب (أرقام فقط؛ صفوف البنوك ذات السلَج بتتجاب بالهوية) */
export const nonLessonRowIndices = (bookKey: string | undefined | null): ReadonlySet<number> =>
  new Set(bookKey ? NON_LESSON_BOOKS[bookKey]?.rows ?? [] : []);

/** هل عنوان الباب/الصف مسجّل «مش درس» في الكتاب ده */
export const isNonLessonTitle = (bookKey: string | undefined | null, title: string): boolean => {
  if (!bookKey) return false;
  const keys = TITLE_KEYS.get(bookKey);
  return !!keys && keys.has(nonLessonTitleKey(title));
};
`;
};

const main = () => {
  const overrides = JSON.parse(readFileSync(OVERRIDES, 'utf8'));
  const data = build(overrides);
  const text = render(data);
  if (process.argv.includes('--check')) {
    const current = readFileSync(OUT, 'utf8');
    if (current !== text) {
      console.error(`${OUT} out of date: run node scripts/build-non-lessons.mjs`);
      process.exit(1);
    }
    console.log(`${OUT} up to date (${data.ids.length} rows, ${data.books.length} books)`);
    return;
  }
  writeFileSync(OUT, text);
  console.log(`${OUT}: ${data.ids.length} rows, ${data.books.length} books`);
};

main();
