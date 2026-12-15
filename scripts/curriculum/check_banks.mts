/**
 * Run the app's own validation over every bank on disk.
 *
 *   node --experimental-strip-types scripts/curriculum/check_banks.mts
 *
 * validate_bank.py mirrors the rules; this runs the rules themselves, from
 * src/lib/questions.ts, and also checks that questionsForLesson returns exactly
 * the count perLesson claims. It exits non-zero if any bank fails.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { validateBank, questionsForLesson } from '../../src/lib/questions.ts';
import type { QuestionBank } from '../../src/lib/questions.ts';

const dir = './src/data/questions';
let total = 0;
let problems = 0;
let books = 0;

for (const name of readdirSync(dir).filter((n) => n.endsWith('.json')).sort()) {
  const bank = JSON.parse(readFileSync(`${dir}/${name}`, 'utf8')) as QuestionBank;
  books += 1;
  total += bank.questions.length;
  const issues = validateBank(bank);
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
  console.log(`ok ${bank.bookKey} ${bank.questions.length} questions `
    + `${bank.perLesson.filter((l) => l.count).length}/${bank.lessons.length} lessons`);
}

console.log(`banks ${books} questions ${total} problems ${problems}`);
process.exit(problems ? 1 : 0);
