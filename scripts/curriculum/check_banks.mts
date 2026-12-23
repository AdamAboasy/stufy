/**
 * Run the app's own validation over every bank on disk.
 *
 *   node --experimental-strip-types scripts/curriculum/check_banks.mts
 *
 * validate_bank.py mirrors the rules; this runs the rules themselves, from
 * src/lib/questions.ts, and also checks that questionsForLesson returns exactly
 * the count perLesson claims. It exits non-zero if any bank fails.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { validateBank, questionsForLesson } from '../../src/lib/questions.ts';
import type { QuestionBank } from '../../src/lib/questions.ts';

const dir = './src/data/questions';
const root = process.cwd();
const MAX_IMAGE_BYTES = 300 * 1024;
let total = 0;
let problems = 0;
let books = 0;
let images = 0;

/**
 * كل صورة سؤال لازم تكون موجودة فعلًا تحت public/questions/ وبحجم معقول.
 * validateBank بيتحقق من شكل المسار؛ هنا بنتأكد من الملف نفسه.
 */
const imageIssues = (bank: QuestionBank): string[] => {
  const out: string[] = [];
  const seen = new Map<string, string>();
  for (const q of bank.questions) {
    if (!q.image) continue;
    const first = seen.get(q.image);
    if (first) continue; // نفس الشكل بيخدم أكتر من سؤال: بيتفحص مرة واحدة
    seen.set(q.image, q.id);
    const file = join(root, 'public', q.image.replace(/^\//, ''));
    if (!existsSync(file)) {
      out.push(`${q.id}: image file missing ${q.image}`);
      continue;
    }
    const size = statSync(file).size;
    if (size > MAX_IMAGE_BYTES) {
      out.push(`${q.id}: image ${q.image} is ${Math.round(size / 1024)}KB, over ${MAX_IMAGE_BYTES / 1024}KB`);
    }
  }
  return out;
};

for (const name of readdirSync(dir).filter((n) => n.endsWith('.json') && n !== 'manifest.json').sort()) {
  const bank = JSON.parse(readFileSync(`${dir}/${name}`, 'utf8')) as QuestionBank;
  if (!Array.isArray(bank.questions)) continue; // ملفات مش بنوك (مانيفست ونحوه)
  books += 1;
  total += bank.questions.length;
  const issues = validateBank(bank);
  images += bank.questions.filter((q) => q.image).length;
  if (issues.length) {
    problems += issues.length;
    console.log(`FAIL ${bank.bookKey}`);
    for (const issue of issues.slice(0, 10)) console.log(`   ${issue}`);
  }
  const mismatch = bank.perLesson.filter(
    (l) => questionsForLesson(bank, l.lessonId).length !== l.count,
  );
  if (mismatch.length) {
    problems += mismatch.length;
    console.log(`PERLESSON MISMATCH ${bank.bookKey}`);
    for (const row of mismatch.slice(0, 10)) console.log(`   ${row.lessonId}: says ${row.count}`);
  }
  // دروس بنفس الترقيم (1-1 مثلًا) في نفس البنك: خطر على أي مطابقة بالرقم،
  // لأن رقم واحد بيشاور على أكتر من درس (زي فيزياء بكالوريا: ترم ١ وترم ٢).
  const byNumber = new Map<string, string[]>();
  for (const l of bank.lessons ?? []) {
    const m = /^\s*(\d+)\s*-\s*(\d+)/.exec(l.title);
    if (!m) continue;
    const key = `${Number(m[1])}-${Number(m[2])}`;
    byNumber.set(key, [...(byNumber.get(key) ?? []), l.lessonId]);
  }
  const dupNumbers = [...byNumber.entries()].filter(([, ids]) => ids.length > 1);
  if (dupNumbers.length) {
    console.log(`WARN ${bank.bookKey}: ${dupNumbers.length} درس بنفس الترقيم`);
    for (const [key, ids] of dupNumbers.slice(0, 5))
      console.log(`   ${key}: ${ids.map(i => i.split('|').pop()).join(', ')}`);
  }
  for (const issue of imageIssues(bank)) {
    problems += 1;
    console.log(`IMAGE ${bank.bookKey}`);
    console.log(`   ${issue}`);
  }
  console.log(`ok ${bank.bookKey} ${bank.questions.length} questions `
    + `${bank.perLesson.filter((l) => l.count).length}/${bank.lessons.length} lessons`);
}

console.log(`banks ${books} questions ${total} images ${images} problems ${problems}`);
process.exit(problems ? 1 : 0);
