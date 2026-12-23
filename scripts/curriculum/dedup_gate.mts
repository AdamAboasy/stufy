/**
 * حاجز التكرار — بيفحص كل بنك (أو بنك واحد) ويقول كام سؤال مكرر وليه.
 *
 *   node --experimental-strip-types scripts/curriculum/dedup_gate.mts            # كل البنوك
 *   node --experimental-strip-types scripts/curriculum/dedup_gate.mts --bank g_sec-3_physics_ar.json
 *
 * بيطبع تقرير وبيرجع كود ١ لو لقى تكرار (عشان يبقى حاجز حقيقي في الرفع).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { findDuplicates } from '../../src/lib/questionDedup.ts';
import type { QuestionBank } from '../../src/lib/questions.ts';

const dir = './src/data/questions';
const bankArg = process.argv.indexOf('--bank');
const only = bankArg > -1 ? process.argv[bankArg + 1] : null;

const files = readdirSync(dir)
  .filter(n => n.endsWith('.json') && n !== 'manifest.json')
  .filter(n => !only || n === only)
  .sort();

let totalDup = 0;
const reasons = { exact: 0, similar: 0, 'same-numbers': 0 } as Record<string, number>;
for (const name of files) {
  const bank = JSON.parse(readFileSync(`${dir}/${name}`, 'utf8')) as QuestionBank;
  if (!Array.isArray(bank.questions)) continue;
  const { dropped } = findDuplicates(bank.questions.map(q => ({ id: q.id, prompt: q.prompt })));
  if (!dropped.length) continue;
  totalDup += dropped.length;
  for (const d of dropped) reasons[d.reason] += 1;
  console.log(`DUP ${bank.bookKey}: ${dropped.length} من ${bank.questions.length}`);
  for (const d of dropped.slice(0, 5))
    console.log(`   ${d.id} = ${d.duplicateOf} (${d.reason} ${d.score.toFixed(2)})`);
}
console.log(`الملخص: ${totalDup} سؤال مكرر · متطابق ${reasons.exact} · متشابه ${reasons.similar} · نفس الأرقام ${reasons['same-numbers']}`);
process.exit(totalDup > 0 ? 1 : 0);
