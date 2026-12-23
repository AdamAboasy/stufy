/**
 * بيخلط خيارات كل أسئلة الاختيار من متعدد في البنوك (ترتيب ثابت من الـid).
 *
 *   node --experimental-strip-types scripts/curriculum/shuffle_options.mts [--dry]
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { shuffledOptions, firstOptionRate } from '../../src/lib/questionShuffle.ts';
import { normalizeAnswer } from '../../src/lib/questions.ts';

const dir = './src/data/questions';
const dry = process.argv.includes('--dry');
const files = readdirSync(dir).filter(n => n.endsWith('.json') && n !== 'manifest.json').sort();

let before = { first: 0, total: 0 };
let after = { first: 0, total: 0 };
let changed = 0;
let broken = 0;

for (const name of files) {
  const path = `${dir}/${name}`;
  const bank: any = JSON.parse(readFileSync(path, 'utf8'));
  if (!Array.isArray(bank.questions)) continue;
  const b = firstOptionRate(bank.questions);
  before = { first: before.first + b.first, total: before.total + b.total };
  let dirty = false;
  for (const q of bank.questions) {
    if (q.format !== 'mcq' || !Array.isArray(q.options) || q.options.length <= 2) continue;
    const next = shuffledOptions(q.id, q.options);
    if (next.join('\u0000') === q.options.join('\u0000')) continue;
    q.options = next;
    dirty = true;
    if (!q.options.some((o: string) => normalizeAnswer(o) === normalizeAnswer(q.answer))) broken += 1;
  }
  const a = firstOptionRate(bank.questions);
  after = { first: after.first + a.first, total: after.total + a.total };
  if (dirty) {
    changed += 1;
    if (!dry) writeFileSync(path, JSON.stringify(bank, null, 1));
  }
}

const pct = (x: { first: number; total: number }) => (x.total ? ((100 * x.first) / x.total).toFixed(1) : '0');
console.log(`بنوك اتغيّرت: ${changed}`);
console.log(`الإجابة في الخيار الأول: قبل ${pct(before)}٪ (${before.first}/${before.total}) → بعد ${pct(after)}٪ (${after.first}/${after.total})`);
console.log(`أسئلة اتكسرت (إجابة مش في الخيارات): ${broken}`);
process.exit(broken > 0 ? 1 : 0);
