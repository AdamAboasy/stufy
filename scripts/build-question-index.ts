/**
 * build-question-index — فهرس بنوك الأسئلة + نسخ البنوك لـpublic
 * ============================================================
 * ليه الملف ده موجود؟
 *
 * الـ١٦٥ بنك ٣٩ ميجا. قبل كده كانوا كلهم بيتحزموا مع التطبيق في ملف واحد
 * (٣٢ ميجا)، يعني الطالب اللي بيفتح درس واحد بينزّل المنهج كله. دلوقتي:
 *
 *   1) كل بنك بيتنسخ لـ`public/data/questions/` **من غير الإجابة**، فبيتقدم
 *      كملف ساكن والتطبيق بيطلبه بس لما الطالب يفتح درس منه. الإجابة
 *      محفوظة عند السيرفر (شوف `src/lib/protectedQuestions.ts`).
 *   2) `src/data/questions/manifest.json` بيوصف كل بنك في سطور صغيرة: دروسه،
 *      نطاق صفحات كل درس، وعدد الأسئلة (مصححة / للمراجعة / مطبوعة / مؤلفة).
 *      كل القوايم والعدادات بتتقري من المانيفست من غير ما تنزّل أي بنك.
 *
 * **حراسة التسريب:** النسخة الساكنة مينفعش تحتوي `answer` ولا `answerNote`
 * ولا `explain` أبدًا. الملف ده بيشيلها من كل نسخة قبل ما يكتبها، وبيفشل
 * لو نسخة فيها إجابة اتكتبت من أي طريق تاني.
 *
 * التشغيل: npm run questions:index  (وبيشتغل تلقائيًا قبل dev و build)
 * الفحص:   npm run questions:index -- --check
 *          بيفشل لو المانيفست أو النسخ مش مطابقة لملفات البنوك.
 *
 * المصدر الوحيد للحقيقة هو `src/data/questions/*.json` (خط إنتاج المنهج بيكتب
 * فيهم زي ما هو). الملف ده بيقرا منهم بس، وعمره ما بيعدّل بنك.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  isAutoMarkable,
  isOpenQuestion,
  isPrintedQuestion,
  validateBank,
  type QuestionBank
} from '../src/lib/questions.ts';
import { bankLeaksAnswers, stripBankAnswers } from '../src/lib/protectedQuestions.ts';

const SRC_DIR = 'src/data/questions';
const PUB_DIR = 'public/data/questions';
const MANIFEST_PATH = join(SRC_DIR, 'manifest.json');
const BANK_KEYS_PATH = join(SRC_DIR, 'bankKeys.ts');
const MANIFEST_VERSION = 1;

/**
 * نص النسخة الساكنة من بنك: نفس تنسيق ملفات المصدر (مسافة بادئة واحدة،
 * من غير سطر أخير) عشان المقارنة بالبايت تفضل شغالة.
 */
const publicBankText = (bank: QuestionBank): string => JSON.stringify(stripBankAnswers(bank), null, 1);

/**
 * قائمة مفاتيح البنوك للسيرفر — مولّدة من المانيفست.
 * السيرفر بيحتاجها يطبّق فلتر `banksForStudent` على طلب الإجابات (مين
 * يقدر ينزّل بنك إجابات)، والفلتر محتاج قايمة كل البنوك.
 */
const bankKeysText = (rows: BankRow[]): string =>
  `/**\n` +
  ` * مفاتيح البنوك — مولّد من المانيفست (من \`scripts/build-question-index.ts\`).\n` +
  ` *\n` +
  ` * ليه الملف ده موجود؟ السيرفر محتاج يعرف قاائمة البنوك عشان يطبّق نفس\n` +
  ` * فلتر \`banksForStudent\` على الطلب (مين يقدر ينزّل بنك إجابات). الفلتر\n` +
  ` * محتاج مفاتيح كل البنوك (بيقارن النسخ اللغوية لنفس المادة)، بس مش\n` +
  ` * محتاج الدروس ولا نص الأسئلة.\n` +
  ` *\n` +
  ` * **مولّد — ماتعدّلهش يدوي.** بعد أي تغيير في البنوك:\n` +
  ` *   npm run questions:index\n` +
  ` */\n` +
  `export const BANK_KEYS: string[] = [\n` +
  rows.map(row => `  '${row.bookKey.replace(/'/g, "\\'")}'`).join(',\n') +
  `\n];\n`;

/** صف بنك في المانيفست. كل درس صف من ٨ خانات (شوف LessonRow في src/lib/questionIndex.ts) */
interface BankRow {
  bookKey: string;
  file: string;
  /** حجم ملف البنك بالبايت: الطالب يعرف حجم حزمة الأوفلاين قبل ما ينزّلها */
  bytes: number;
  questions: number;
  problems: number;
  sourceNoteAr?: string;
  sourceNoteEn?: string;
  /** اسم الكتاب اللي البنك متجمّع منه (بنوك الكتب الخارجية) */
  sourceBook?: string;
  lessons: (string | number)[][];
}

const readBanks = (): { file: string; bank: QuestionBank }[] => {
  const files = readdirSync(SRC_DIR).filter(name => name.endsWith('.json') && name !== 'manifest.json');
  const banks = files.map(file => ({
    file,
    bank: JSON.parse(readFileSync(join(SRC_DIR, file), 'utf8')) as QuestionBank
  }));
  banks.sort((a, b) => a.bank.bookKey.localeCompare(b.bank.bookKey));
  return banks;
};

/**
 * صف واحد لكل درس: الدرس اللي له نطاق صفحات الأول (بترتيب الكتاب)، وبعده أي
 * درس ظاهر في perLesson بس. العنوان بيرجع لاسم الدرس لو الملف مش حاطه.
 */
const rowsFor = (bank: QuestionBank): (string | number)[][] => {
  const ranges = new Map((bank.lessons ?? []).map(lesson => [lesson.lessonId, lesson]));
  const summaries = new Map(bank.perLesson.map(lesson => [lesson.lessonId, lesson]));
  const order = [...ranges.keys()];
  for (const lessonId of summaries.keys()) if (!ranges.has(lessonId)) order.push(lessonId);

  const perLesson = new Map<string, { graded: number; reviewed: number; printed: number; total: number }>();
  // السؤال المعلّم `hidden` مش بيتعرض للطالب، فمش بيتعد في الدرس ولا في البنك،
  // والعدد بيرجع لوحده أول ما العلامة تتشال
  for (const q of bank.questions) {
    if (q.hidden) continue;
    const row = perLesson.get(q.lessonId) ?? { graded: 0, reviewed: 0, printed: 0, total: 0 };
    if (isAutoMarkable(q)) row.graded += 1;
    if (isOpenQuestion(q)) row.reviewed += 1;
    if (isPrintedQuestion(q)) row.printed += 1;
    row.total += 1;
    perLesson.set(q.lessonId, row);
  }

  return order.map(lessonId => {
    const range = ranges.get(lessonId);
    const summary = summaries.get(lessonId);
    const counts = perLesson.get(lessonId) ?? { graded: 0, reviewed: 0, printed: 0, total: 0 };
    const prefix = `${bank.bookKey}|`;
    const slug = lessonId.startsWith(prefix) ? lessonId.slice(prefix.length) : lessonId;
    const title = range?.title || summary?.title || slug;
    return [slug, title, range?.printedPage ?? 0, range?.pageTo ?? 0, counts.graded, counts.reviewed, counts.printed, counts.total - counts.printed];
  });
};

const rowFor = (file: string, bank: QuestionBank): BankRow => {
  const row: BankRow = {
    bookKey: bank.bookKey,
    file,
    bytes: statSync(join(SRC_DIR, file)).size,
    questions: bank.questions.filter(question => !question.hidden).length,
    problems: validateBank(bank).length,
    lessons: rowsFor(bank)
  };
  if (bank.sourceNoteAr) row.sourceNoteAr = bank.sourceNoteAr;
  if (bank.sourceNoteEn) row.sourceNoteEn = bank.sourceNoteEn;
  // اسم الكتاب الخارجي: الشاشة بتسمّي البنك بيه في «أسئلتي» وفي الكويز
  const bookName = (bank.sourceBook ?? bank.meta?.sourceBook ?? '').trim();
  if (bookName) row.sourceBook = bookName;
  return row;
};

/** سطر لكل بنك: الفرق بين نسختين بيبان في سطر واحد، مش في ٣٥٠٠ سطر */
const manifestText = (rows: BankRow[]): string =>
  `{"version":${MANIFEST_VERSION},"banks":[\n${rows.map(row => JSON.stringify(row)).join(',\n')}\n]}\n`;

const main = (): void => {
  const check = process.argv.includes('--check');
  const banks = readBanks();
  const rows = banks.map(({ file, bank }) => rowFor(file, bank));
  const text = manifestText(rows);

  const publicManifest = join(PUB_DIR, 'manifest.json');
  // المانيفست الملتزم بيه في الريبو هو اللي --check بيراقبه. النسخ في public
  // مخرجات بناء، فبتتعاد كل مرة من غير ما تفشّل الفحص.
  const manifestStale = !existsSync(MANIFEST_PATH) || readFileSync(MANIFEST_PATH, 'utf8') !== text;
  const stale: string[] = [];
  if (!existsSync(publicManifest) || readFileSync(publicManifest, 'utf8') !== text) {
    stale.push(publicManifest);
  }
  // النسخة الساكنة = البنك من غير الإجابة. المقارنة بالبايت مع النص
  // المتوقّع (مش مع ملف المصدر) — المصدر نفسه لسه ممكن يحتوي إجابات
  // لحد ما صاحب المشروع يشغّل `npm run questions:protect`.
  const leakingSource: string[] = [];
  for (const { file, bank } of banks) {
    const to = join(PUB_DIR, file);
    const expected = publicBankText(bank);
    if (!existsSync(to) || readFileSync(to, 'utf8') !== expected) stale.push(to);
    if (bankLeaksAnswers(bank)) leakingSource.push(file);
  }

  const lessons = rows.reduce((sum, row) => sum + row.lessons.length, 0);
  const questions = rows.reduce((sum, row) => sum + row.questions, 0);
  const problems = rows.reduce((sum, row) => sum + row.problems, 0);
  const summary = `${rows.length} بنك · ${lessons} درس · ${questions} سؤال · المانيفست ${(Buffer.byteLength(text) / 1024).toFixed(0)} كيلو`;
  if (problems > 0) console.warn(`[questions:index] تنبيه: ${problems} مشكلة في البنوك (شوف validateBank)`);
  if (leakingSource.length > 0) {
    console.warn(
      `[questions:index] تنبيه: ${leakingSource.length} بنك في المصدر لسه فيه إجابات (النسخة الساكنة اتنضّفت). ` +
        `شغّل: npm run questions:protect`
    );
  }

  // أرقام الموقع لقسم التعريفية: ملف صغير (٣ أرقام) يتقري من الواجهة مباشرة
  // من غير ما تنزّل المانيفست ٥٧٥ كيلو في أول تحميل. بيتحدّث مع كل بناء.
  // برّا مجلد البنوك عشان readBanks وفحوصات المانيفست ما يتعاملوش معاه كبنك.
  const totalsPath = join('src/data', 'siteTotals.json');
  const totalsText = `${JSON.stringify({ banks: rows.length, lessons, questions })}\n`;
  const totalsStale = !existsSync(totalsPath) || readFileSync(totalsPath, 'utf8') !== totalsText;

  // قائمة مفاتيح البنوك للسيرفر — لازم تتولّد مع المانيفست عشان ما تتأخرش.
  const keysText = bankKeysText(rows);
  const keysStale = !existsSync(BANK_KEYS_PATH) || readFileSync(BANK_KEYS_PATH, 'utf8') !== keysText;

  if (check) {
    if (manifestStale || totalsStale || keysStale) {
      console.error(
        `[questions:index] ${manifestStale ? MANIFEST_PATH : totalsStale ? totalsPath : BANK_KEYS_PATH} مش مطابق لملفات البنوك.`
      );
      console.error('[questions:index] شغّل: npm run questions:index');
      process.exit(1);
    }
    // النسخ الساكنة لازم تكون مطابقة (يعني من غير إجابة) — أي فرق معناها
    // إن نسخة اتكتبت من غير التنضيف، وده تسريب.
    if (stale.length > 0) {
      console.error(`[questions:index] ${stale.length} نسخة ساكنة مش مطابقة (أو فيها إجابة): ${stale.slice(0, 5).join(', ')}`);
      console.error('[questions:index] شغّل: npm run questions:index');
      process.exit(1);
    }
    console.log(`[questions:index] المانيفست مطابق: ${summary}`);
    return;
  }

  if (manifestStale) writeFileSync(MANIFEST_PATH, text);
  if (totalsStale) writeFileSync(totalsPath, totalsText);
  if (keysStale) writeFileSync(BANK_KEYS_PATH, keysText);
  if (!existsSync(PUB_DIR)) mkdirSync(PUB_DIR, { recursive: true });
  if (stale.includes(publicManifest)) writeFileSync(publicManifest, text);
  for (const { file, bank } of banks) {
    const to = join(PUB_DIR, file);
    if (stale.includes(to)) writeFileSync(to, publicBankText(bank));
  }

  // حراسة التسريب: النسخة الساكنة مينفعش تحتوي إجابة. لو وصلتنا هنا
  // النسخة مش مظبوطة، بنوقف البناء بدل ما ننشر تسريب.
  const leaks = banks
    .filter(({ file }) => {
      const to = join(PUB_DIR, file);
      if (!existsSync(to)) return false;
      try {
        return bankLeaksAnswers(JSON.parse(readFileSync(to, 'utf8')));
      } catch {
        return false;
      }
    })
    .map(({ file }) => file);
  if (leaks.length > 0) {
    console.error(`[questions:index] تسريب: ${leaks.length} نسخة ساكنة فيها إجابات (${leaks.slice(0, 5).join(', ')}).`);
    process.exit(1);
  }

  console.log(`[questions:index] ${summary} · نسخ ${stale.length} ملف لـpublic`);
};

main();
