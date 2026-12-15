#!/usr/bin/env node
/**
 * يستخرج نص كل درس من كتاب الوزارة (PDF) ويحفظه في src/data/lessons/<bookKey>.json
 *
 * الاستخدام:
 *   node scripts/build-lesson-content.mjs "g|sec-3|psychology|ar" /path/to/book.pdf
 *
 * - أرقام الصفحات في فهرس الوزارة هي أرقام الصفحات المطبوعة، والـ PDF بيزوّد
 *   عليها صفحات المقدمة والفهرس، فبنحسب الإزاحة من الكتاب نفسه مش بالتخمين.
 * - النص بيتنضّف من عيوب استخراج الحروف العربية (لا-ألف بتطلع "اال").
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const BOOK_KEY = process.argv[2];
const PDF = process.argv[3];
if (!BOOK_KEY || !PDF) {
  console.error('usage: node scripts/build-lesson-content.mjs "<system>|<stage>|<subject>|<variant>" /path/book.pdf');
  process.exit(1);
}

/** يقرا بيانات الوزارة من ملف الـTS (JSON جوه const) */
const readMinistry = () => {
  const src = readFileSync('src/data/ministry/term1-2026-27.ts', 'utf8');
  const start = src.indexOf('{', src.indexOf('MINISTRY_TERM1'));
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return JSON.parse(src.slice(start, i + 1));
    }
  }
  throw new Error('could not read MINISTRY_TERM1');
};

/**
 * ينضّف نص pdftotext من عيوب استخراج الحروف العربية.
 *
 * المشكلة الأساسية إن الخط بيستخدم وصلة "لا" فالـ"لا" بتطلع "ال" والعكس.
 * القاعدة: جوّه الكلمة الواحدة "ال" مش بتيجي إلا في أول الكلمة (أداة التعريف)،
 * فأي "ال" في نص الكلمة معناها "لا" اتحولت. ونفس الحكاية في "إل" / "لإ".
 */
export const normalizeArabic = (text) => {
  let t = text
    .replace(/[\u200e\u200f\u202a-\u202e]/g, '')
    .replace(/ـ+/g, '')
    .replace(/[\u0660-\u0669]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

  // أشكال الهمزة اللي بتطلع مقلوبة (بتحصل في أول الكلمة وبعد حرف جر أو عطف)
  t = t.replace(/األ/g, 'الأ')
    .replace(/اإل/g, 'الإ')
    .replace(/اآل/g, 'الآ')
    .replace(/اال/g, 'الا');

  // جوّه الكلمة: "إل" اللي أصلها "لإ" (زي "إلشباع" -> "لإشباع").
  // قاعدة "ال" -> "لا" جرّبناها وطلع إنها بتخرب كلام سليم ("التالية" بقت "التلاية")،
  // فمش بنلمس "ال" غير في أول الكلمة.
  t = t.replace(/(\p{L})إل(?=\p{L})/gu, '$1لإ');

  // "ال" لوحدها كلمة مش موجودة في العربي: دي "لا" اتقطعت
  t = t.replace(/(^|\s)ال(?=\s)/g, '$1لا');

  // أرقام الصفحات وعلامات الترقيم اللي بتتسرّب من الهوامش
  t = t.replace(/(^|\s)[-–—]\s*\d{1,3}(?=\p{L})/gu, '$1');

  return t
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line && !/^[-–—\s]*\d+[-–—\s]*$/.test(line))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

/** بيلزق سطور الصفحة في فقرات: صفوف الـPDF مقطوعة في نص الجملة */
export const paragraphs = (text) =>
  text
    .split(/\n\s*\n/)
    .map((block) => block.replace(/\n/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n');

const PAGE_COUNT = (() => {
  try {
    const info = execFileSync('pdfinfo', [PDF], { encoding: 'utf8' });
    const m = info.match(/^Pages:\s+(\d+)/m);
    return m ? Number(m[1]) : 0;
  } catch {
    return 0;
  }
})();

const USE_OCR = process.argv.includes('--ocr');
const CACHE = '/tmp/ocr-cache';
mkdirSync(CACHE, { recursive: true });

/**
 * نص الصفحة. pdftotext سريع بس خطوط الوزارة بتلخبط وصلة "لا" (العلاقة -> العالقة).
 * لما نشغّل --ocr بنصوّر الصفحة ونقراها بـtesseract عربي، والنص بيطلع سليم
 * والفرق في السرعة بس (٤ ثواني للصفحة) فبنعمله مرة وبنخزنه.
 */
const pageText = (page) => {
  if (!USE_OCR) {
    return normalizeArabic(execFileSync('pdftotext', ['-f', String(page), '-l', String(page), PDF, '-'], { encoding: 'utf8' }));
  }
  const tag = PDF.split('/').pop().replace(/\.pdf$/, '');
  const cached = `${CACHE}/${tag}-${page}.txt`;
  if (existsSync(cached)) return normalizeArabic(readFileSync(cached, 'utf8'));
  const png = `${CACHE}/${tag}-${page}.png`;
  execFileSync('pdftoppm', ['-f', String(page), '-l', String(page), '-r', '300', '-png', '-singlefile', PDF, png.slice(0, -4)]);
  const text = execFileSync('tesseract', [png, '-', '-l', 'ara', '--tessdata-dir', '/tmp/tessdata'], { encoding: 'utf8' });
  writeFileSync(cached, text);
  return normalizeArabic(text);
};

/** توحيد الحروف للمقارنة بس: الهمزات والألف بأشكالها مش بتتفرق في نص الـPDF */
const fold = (s) =>
  s
    .replace(/[\u064B-\u0652\u0670\u06D6-\u06ED]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}]/gu, '');

const squash = (s) => fold(s);

/**
 * الإزاحة: بنجرّب كل إزاحة من 0 لـ12 وبنختار اللي أكبر عدد من عناوين الدروس
 * بيقع فعلاً على صفحته. العنوان الواحد ممكن يتلخبط، عشرين عنوان مش بيتلخبطوا.
 */
const detectOffset = (lessons, maxOffset = 12) => {
  const cache = new Map();
  const textOf = (p) => {
    if (!cache.has(p)) {
      try { cache.set(p, squash(pageText(p))); } catch { cache.set(p, ''); }
    }
    return cache.get(p);
  };
  let best = { offset: 0, hits: -1 };
  for (let offset = 0; offset <= maxOffset; offset++) {
    let hits = 0;
    for (const lesson of lessons.slice(0, 25)) {
      const needle = squash(lesson.title).slice(0, 20);
      if (needle.length < 6) continue;
      if (textOf(lesson.page + offset).includes(needle)) hits++;
    }
    if (hits > best.hits) best = { offset, hits };
  }
  return best;
};

const main = () => {
  const data = readMinistry();
  const book = data[BOOK_KEY];
  if (!book) throw new Error(`book not found: ${BOOK_KEY}`);

  // كل الدروس بترتيبها في الكتاب مع صفحة البداية
  const flat = [];
  for (const chapter of book.chapters) {
    for (const [title, page] of chapter.l) flat.push({ chapter: chapter.t, title, page: page || null });
  }
  const lessons = flat.filter(l => l.page);
  const { offset, hits } = detectOffset(lessons);
  console.log(`offset: printed page + ${offset} = PDF page (${hits} lesson titles matched)`);

  const out = [];
  for (let i = 0; i < lessons.length; i++) {
    const lesson = lessons[i];
    const from = lesson.page + offset;
    const next = lessons[i + 1];
    const to = next && next.page ? next.page + offset - 1 : from + 6;
    const pages = [];
    const last = PAGE_COUNT ? Math.min(to, PAGE_COUNT) : to;
    for (let p = from; p <= last && p <= from + 12; p++) {
      try {
        pages.push({ page: p, text: pageText(p) });
      } catch {
        /* صفحة مش موجودة */
      }
    }
    let text = paragraphs(pages.map(p => p.text).join('\n\n')).trim();
    // كتلة الأهداف في أول كل درس مش متن: أسئلتها كلها "يبين/يعدد/يعرف"
    const objectives = text.slice(0, 900).indexOf('أهداف');
    if (objectives !== -1) {
      const intro = text.indexOf('مقدمة', objectives);
      if (intro !== -1) text = text.slice(intro);
    }
    out.push({
      id: `${BOOK_KEY}|${i}`,
      chapter: lesson.chapter,
      title: lesson.title,
      printedPage: lesson.page,
      pdfPages: [from, to],
      chars: text.length,
      text
    });
  }

  const dir = 'src/data/lessons';
  mkdirSync(dir, { recursive: true });
  const file = `${dir}/${BOOK_KEY.replace(/[^\w-]/g, '_')}.json`;
  writeFileSync(file, JSON.stringify({ bookKey: BOOK_KEY, src: book.src, offset, lessons: out }, null, 1));
  const withText = out.filter(l => l.chars > 400).length;
  console.log(`${out.length} lessons, ${withText} with real text (>400 chars), written to ${file}`);
};

if (process.argv[1] && process.argv[1].endsWith('build-lesson-content.mjs')) main();
