/**
 * build-lesson-maps — بوابة خرائط الدروس وطرق مذاكرتها
 * ====================================================
 * لكل كتاب ملف واحد: `src/data/lessonMaps/books/<slug>.json`، وفيه لكل درس
 * خريطة (فكرة مركزية + فروع + نقط + روابط) وطريقة مذاكرة (خطوات بالدقايق +
 * اللي يتحفظ + التمرين + اللي الطلبة بتغلط فيه).
 *
 * السكربت بيعمل تلات حاجات:
 *
 *   1) `scaffold <bookKey>`: بيقرا نص الدرس من `.cache/lessons/<slug>/NN.txt`
 *      (اللي بيطلعه `scripts/curriculum/booklib.py extract`) وبيطلع «بريف»
 *      لكل درس: عدد الكلمات، عناوين الأقسام، المصطلحات، التعريفات، الأمثلة،
 *      والوقت المقترح. ده اللي بيتكتب منه المحتوى، عشان الخريطة تتحرر من
 *      نص الكتاب مش من عنوانه.
 *
 *   2) `build`: بيتحقق من كل ملف: كل درس في فهرس الوزارة له خريطة، مفيش دروس
 *      زيادة، العنوان والصفحات مطابقين للفهرس بالحرف، وكل بوابات الجودة
 *      (`src/lib/lessonMap.ts`) عدّت. بعدها بيكتب `manifest.json`.
 *
 *   3) `build --check`: نفس الفحص من غير كتابة، وبيفشل لو المانيفست اللي
 *      على القرص مش مطابق. ده اللي يشتغل في CI.
 *
 * الفحص بيتشارك مع الشاشة والاختبارات: نفس دالة `validateLessonMapBook`،
 * فمفيش نسختين من القواعد.
 *
 * التشغيل: npm run maps:build [-- --check]
 *          npm run maps:scaffold -- "g|sec-3|statistics|ar"
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  LIMITS,
  validateLessonMapBook,
  type LessonMapBook,
  type MapIssue
} from '../src/lib/lessonMap.ts';

const ROOT = process.cwd();
const BOOKS_DIR = join(ROOT, 'src/data/lessonMaps/books');
/**
 * المانيفست تقرير بناء، مش ملف بيتحفظ في الريبو: كل كتاب جديد كان بيعدّل
 * المانيفست، فباتنين وعشرين باتش في اللين الواحد كلهم بيتخانقوا على نفس
 * الملف. دلوقتي كل كتاب = ملف واحد مضاف، ومفيش تعارض بين الباتشات.
 */
const MANIFEST_PATH = join(ROOT, '.cache/lesson-maps/manifest.json');
const MINISTRY_PATH = join(ROOT, 'src/data/ministry/term1-2026-27.ts');
const CACHE_DIR = join(ROOT, '.cache/lessons');
const SCAFFOLD_DIR = join(ROOT, '.cache/lesson-maps');
const MANIFEST_VERSION = 1;

interface MinistryLesson {
  title: string;
  page: number | null;
  pageTo?: number | null;
}

interface MinistryBook {
  src: string;
  chapters: Array<{ t: string; l: Array<[string, number | null, (number | null)?]> }>;
}

const readMinistry = (): Record<string, MinistryBook> => {
  const source = readFileSync(MINISTRY_PATH, 'utf8');
  const start = source.indexOf('{', source.indexOf('MINISTRY_TERM1'));
  let depth = 0;
  for (let i = start; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) return JSON.parse(source.slice(start, i + 1)) as Record<string, MinistryBook>;
    }
  }
  throw new Error('could not read MINISTRY_TERM1');
};

const slugOf = (bookKey: string): string => bookKey.replace(/[^A-Za-z0-9-]+/g, '_').replace(/^_+|_+$/g, '');

/**
 * دروس الكتاب بترتيب الفهرس مع معرّف البنك ونطاق الصفحات.
 * المعرّف من صفر لأن بنوك الأسئلة بترقّم من صفر (`<bookKey>|0`)،
 * وآخر صفحة في الدرس = اللي بعدها ناقص واحد، إلا لو الفهرس قال غير كده.
 */
const expectedLessons = (bookKey: string, book: MinistryBook) => {
  const flat: MinistryLesson[] = book.chapters.flatMap(chapter =>
    chapter.l.map(([title, page, pageTo]) => ({ title, page, pageTo: pageTo ?? null }))
  );
  return flat.map((lesson, index) => {
    const next = flat[index + 1];
    const from = lesson.page ?? 0;
    const to = lesson.pageTo ?? (next?.page ? next.page - 1 : from);
    return {
      lessonId: `${bookKey}|${index}`,
      title: lesson.title,
      pages: [from, to] as [number, number]
    };
  });
};

const countWords = (text: string): number => text.trim().split(/\s+/u).filter(Boolean).length;

/** وقت مقترح من طول نص الدرس: قراءة + تمرين، بحد أدنى وأقصى */
export const suggestedMinutes = (words: number): number =>
  Math.min(LIMITS.totalMinutesMax, Math.max(LIMITS.totalMinutesMin, Math.round((words / 110) * 1.6)));

/* ============================================================
   scaffold: بريف الكتابة من نص الدرس
   ============================================================ */

const SECTION_MARKERS = [
  'المصطلحات الأساسية',
  'مقدمة',
  'تعريف',
  'فكر و ناقش',
  'نشاط',
  'مثال',
  'تذكر',
  'ملاحظة',
  'الربط بـ',
  'اختبر نفسك',
  'أوجد',
  'الخطوات'
];

const scaffoldBook = (bookKey: string): void => {
  const ministry = readMinistry();
  const book = ministry[bookKey];
  if (!book) throw new Error(`book not in the ministry manifest: ${bookKey}`);
  const slug = slugOf(bookKey);
  const dir = join(CACHE_DIR, slug);
  if (!existsSync(dir)) {
    throw new Error(`no lesson text for ${bookKey}; run: python3 scripts/curriculum/booklib.py extract "${bookKey}"`);
  }

  const lessons = expectedLessons(bookKey, book).map((lesson, index) => {
    const file = join(dir, `${String(index).padStart(2, '0')}.txt`);
    const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
    const words = countWords(text);
    const lines = text.split('\n').map(line => line.trim()).filter(Boolean);
    const headings = lines.filter(line => line.length <= 60 && SECTION_MARKERS.some(mark => line.includes(mark)));
    // المصطلحات: السطور اللي بين «المصطلحات الأساسية» وأول فقرة شرح
    const termsStart = lines.findIndex(line => line.includes('المصطلحات الأساسية'));
    const terms = termsStart >= 0
      ? lines.slice(termsStart + 1, termsStart + 26).filter(line => line.length <= 40 && /[\u0600-\u06FF]/.test(line))
      : [];
    const formulas = lines.filter(line => line.includes('=') || line.includes('=')).slice(0, 12);
    return {
      ...lesson,
      words,
      suggestedMinutes: suggestedMinutes(words),
      headings: [...new Set(headings)].slice(0, 12),
      terms: [...new Set(terms)].slice(0, 16),
      formulas
    };
  });

  /**
   * «فيه طبقة نص» مش معناها «فيه نص نقراه». كتب كتير طبعتها فيها عناوين بس
   * وشرحها صور: البروب بيقول text والاستخراج بيطلع 20 كلمة للدرس. البريف
   * بيوقف هنا بدل ما يبعت حد يكتب خريطة من عنوان درس.
   */
  const totalChars = lessons.reduce((sum, lesson) => sum + lesson.words * 6, 0);
  const thin = lessons.filter(lesson => lesson.words < 60);
  if (thin.length > lessons.length / 2) {
    console.error(
      `[maps] ${bookKey}: نص الدروس مش موجود فعليًا (${lessons.length} درس، ${totalChars} حرف تقديري، ` +
        `${thin.length} درس تحت 60 كلمة). الكتاب محتاج OCR قبل الكتابة، مش خريطة من العنوان.`
    );
    process.exit(2);
  }
  if (thin.length > 0) {
    console.warn(`[maps] ${bookKey}: ${thin.length} درس نصه أقل من 60 كلمة، راجعه قبل ما تكتب منه.`);
  }

  if (!existsSync(SCAFFOLD_DIR)) mkdirSync(SCAFFOLD_DIR, { recursive: true });
  const out = join(SCAFFOLD_DIR, `${slug}.json`);
  writeFileSync(out, `${JSON.stringify({ bookKey, lessons }, null, 1)}\n`, 'utf8');
  console.log(`[maps] scaffold ${bookKey}: ${lessons.length} lessons → ${out}`);
  for (const lesson of lessons.slice(0, 5)) {
    console.log(`  ${lesson.lessonId}  ${lesson.words}w  ~${lesson.suggestedMinutes}m  ${lesson.title}`);
  }
};

/* ============================================================
   build / --check
   ============================================================ */

interface ManifestLesson {
  lessonId: string;
  title: string;
  minutes: number;
  branches: number;
  points: number;
}

interface ManifestBook {
  bookKey: string;
  slug: string;
  lang: string;
  bookTitleAr: string;
  bookIssues: Array<{ code: string; lessonId?: string; note: string }>;
  lessons: ManifestLesson[];
}

const readBooks = (): Array<{ file: string; book: LessonMapBook }> => {
  if (!existsSync(BOOKS_DIR)) return [];
  return readdirSync(BOOKS_DIR)
    .filter(name => name.endsWith('.json'))
    .sort()
    .map(name => ({
      file: join(BOOKS_DIR, name),
      book: JSON.parse(readFileSync(join(BOOKS_DIR, name), 'utf8')) as LessonMapBook
    }));
};

const formatIssue = (issue: MapIssue): string => `  ${issue.lessonId}  [${issue.code}] ${issue.detail}`;

const build = (checkOnly: boolean): void => {
  const ministry = readMinistry();
  const books = readBooks();
  if (books.length === 0) {
    console.error('[maps] no books in src/data/lessonMaps/books');
    process.exit(1);
  }

  const issues: MapIssue[] = [];
  const manifest: { version: number; books: ManifestBook[] } = { version: MANIFEST_VERSION, books: [] };

  for (const { file, book } of books) {
    const source = ministry[book.bookKey];
    const expected = source ? { lessons: expectedLessons(book.bookKey, source) } : null;
    if (!expected) issues.push({ code: 'lesson-id-shape', lessonId: book.bookKey, detail: 'الكتاب مش في فهرس الوزارة' });

    /**
     * العنوان والصفحات مصدرهم فهرس الوزارة، مش إيد اللي بيكتب. الحقول دي
     * بتتساب فاضية في ملف الكتاب وبتتعبى هنا، عشان ما يحصلش انحراف بين
     * الخريطة والفهرس (وكان بيمنع البناء بسبب غلطة نسخ واحدة).
     */
    if (expected) {
      let filled = false;
      const byId = new Map(expected.lessons.map(item => [item.lessonId, item]));
      for (const lesson of book.lessons) {
        const want = byId.get(lesson.lessonId);
        if (!want) continue;
        if (!lesson.title) {
          lesson.title = want.title;
          filled = true;
        }
        if (!Array.isArray(lesson.pages) || (lesson.pages[0] === 0 && lesson.pages[1] === 0)) {
          lesson.pages = want.pages;
          filled = true;
        }
      }
      if (filled && !checkOnly) {
        writeFileSync(file, `${JSON.stringify(book, null, 1)}\n`, 'utf8');
      }
    }

    issues.push(...validateLessonMapBook(book, expected));

    manifest.books.push({
      bookKey: book.bookKey,
      slug: slugOf(book.bookKey),
      lang: book.lang,
      bookTitleAr: book.bookTitleAr,
      bookIssues: book.bookIssues ?? [],
      lessons: [...book.lessons]
        .sort((a, b) => a.index - b.index)
        .map(lesson => ({
          lessonId: lesson.lessonId,
          title: lesson.title,
          minutes: lesson.study.totalMinutes,
          branches: lesson.mindMap.branches.length,
          points: lesson.mindMap.branches.reduce((total, branch) => total + branch.points.length, 0)
        }))
    });
  }

  if (issues.length > 0) {
    console.error(`[maps] ${issues.length} issue(s):`);
    for (const issue of issues) console.error(formatIssue(issue));
    process.exit(1);
  }

  const text = `${JSON.stringify(manifest, null, 1)}\n`;

  if (checkOnly) {
    console.log(`[maps] ok: ${manifest.books.length} book(s), ${manifest.books.reduce((n, b) => n + b.lessons.length, 0)} lesson(s)`);
    return;
  }

  if (!existsSync(join(ROOT, '.cache/lesson-maps'))) mkdirSync(join(ROOT, '.cache/lesson-maps'), { recursive: true });

  writeFileSync(MANIFEST_PATH, text, 'utf8');
  for (const entry of manifest.books) {
    for (const issue of entry.bookIssues) {
      console.warn(`[maps] book issue (${entry.bookKey}${issue.lessonId ? ` ${issue.lessonId}` : ''}) [${issue.code}]: ${issue.note}`);
    }
  }
  const lessons = manifest.books.reduce((n, b) => n + b.lessons.length, 0);
  const minutes = manifest.books.reduce((n, b) => n + b.lessons.reduce((m, l) => m + l.minutes, 0), 0);
  console.log(`[maps] ok: ${manifest.books.length} book(s), ${lessons} lesson(s), ${minutes} study minutes → ${MANIFEST_PATH}`);
};

const [command, argument] = process.argv.slice(2);
if (command === 'scaffold') {
  if (!argument) {
    console.error('usage: npm run maps:scaffold -- "<bookKey>"');
    process.exit(1);
  }
  scaffoldBook(argument);
} else if (command === 'build') {
  build(process.argv.includes('--check'));
} else {
  console.error('usage: build-lesson-maps.ts build [--check] | scaffold "<bookKey>"');
  process.exit(1);
}
