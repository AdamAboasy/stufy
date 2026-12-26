import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * سؤال بيشاور على نص المفروض الطالب يقراه (فقرة/نص/قطعة/أبيات) ومش معاه النص:
 * الطالب مش يقدر يحله، فلازم يتخفي أو يتاخد النص معاه.
 *
 * القاعدة نفسها عايشة في scripts/curriculum/passage_rule.py، وبينده عليها
 * validate_bank.py كمان، فالمستخرج بيفشل قبل التسليم مش بعد الدمج. الاختبار
 * هنا بينده على نفس الملف بدل ما يعيد كتابة القاعدة، فأي تعديل بيحصل في مكان
 * واحد.
 */
const DIR = 'src/data/questions';
const RULE = 'scripts/curriculum/passage_rule.py';

interface Q {
  id: string;
  prompt?: string;
  passage?: string | null;
  hidden?: boolean;
}

const banks = (): { key: string; questions: Q[] }[] =>
  readdirSync(DIR)
    .filter(name => name.endsWith('.json') && name !== 'manifest.json')
    .map(name => JSON.parse(readFileSync(join(DIR, name), 'utf8')))
    .filter(bank => Array.isArray(bank.questions));

test('مفيش سؤال ظاهر بيشاور على نص مش موجود', () => {
  const run = spawnSync('python3', [RULE], { encoding: 'utf8' });
  assert.equal(run.error, undefined, 'python3 مش متاح لتشغيل قاعدة النصوص');
  const offenders = run.stdout.split('\n').filter(Boolean);
  assert.deepEqual(offenders.slice(0, 10), [], `أسئلة ظاهرة بتشاور على نص مش موجود: ${offenders.length}`);
  assert.equal(run.status, 0, run.stderr.trim());
});

test('الأسئلة المخفية موجودة فعلًا في البنوك، ومحدش شالها', () => {
  const hidden = new Set<string>();
  for (const bank of banks()) for (const q of bank.questions) if (q.hidden) hidden.add(q.id);
  // الخامس (كيان البلاغة) لسه مخفي لأنه محتاج نص الكتاب؛ الأربعة التانية
  // اتعالجوا وبقوا ظاهرين بنصهم.
  assert.ok(hidden.has('g|sec-3|arabic|ext-kyan-balagha|u3-l1|0#7'), 'سؤال كيان البلاغة لازم يفضل مخفي');
  assert.ok(hidden.size >= 1, 'فيه أسئلة مخفية لسه');
});
