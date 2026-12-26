import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * سؤال بيشاور على نص المفروض الطالب يقراه (فقرة/نص/قطعة/أبيات) ومش معاه النص:
 * الطالب مش يقدر يحله، فلازم يتخفي. القاعدة دي بتتحرس على كل البنوك.
 */

const DIR = 'src/data/questions';

// إشارات صريحة لنص معروض. أي سؤال فيها من غير passage لازم يكون hidden.
const DEICTIC = [
  /الفقرة\s+(الآتية|التالية|السابقة|الأولى|الثانية|الثالثة)/,
  /النص\s+(الآتي|التالي|السابق)/,
  /القطعة\s+(الآتية|التالية|السابقة)/,
  /الأبيات\s+(الآتية|التالية|السابقة)/,
  /هذه\s+(الفقرة|القطعة)\b/,
  /هذا\s+النص\b/,
  /اقرأ\s+(النص|الفقرة|القطعة|الأبيات)/,
  /بالفقرة\b/,
  /بالقطعة\b/,
  /بالأبيات\b/,
  /(كما|مما)\s+ورد\s+في\s+(النص|الفقرة)/,
  /المذكور(ة)?\s+في\s+(النص|الفقرة)/,
  /(استخرج|استنتج|هات|اذكر|دلّل|حدّد)\s+من\s+(النص|الفقرة|القطعة|الأبيات)/
];

const EXCLUDE = [/القطعة\s+المستقيمة/, /قطعة\s+مستقيمة/, /منتصف\s+القطعة/, /فقرة\s*«/];
const TEXT_NOUN = /النص|الفقرة|القطعة|الأبيات/;

interface Q {
  id: string;
  prompt: string;
  passage?: string | null;
  hidden?: boolean;
}

const banks = (): { key: string; questions: Q[] }[] =>
  readdirSync(DIR)
    .filter(name => name.endsWith('.json') && name !== 'manifest.json')
    .map(name => JSON.parse(readFileSync(join(DIR, name), 'utf8')))
    .filter(bank => Array.isArray(bank.questions));

test('مفيش سؤال ظاهر بيشاور على نص مش موجود', () => {
  const offenders: string[] = [];
  for (const bank of banks()) {
    for (const q of bank.questions) {
      if (q.hidden) continue;
      if (String(q.passage ?? '').trim()) continue;
      const prompt = q.prompt ?? '';
      if (EXCLUDE.some(rx => rx.test(prompt))) continue;
      // النص اللي جوه السؤال نفسه (اقتباس طويل) مش محتاج فقرة منفصلة
      // النص ممكن يكون مقتبس بعلامات تنصيص أو محصور بين قوسين في نفس السؤال
      const inlineQuote = [
        ...[...prompt.matchAll(/[«"]([^»"]{0,500})[»"]/g)].map(m => m[1].trim().length),
        ...[...prompt.matchAll(/[(（]([^)）]{0,600})[)）]/g)].map(m => m[1].trim().length)
      ].reduce((max, len) => Math.max(max, len), 0);
      if (inlineQuote >= 20) continue;
      const hit = DEICTIC.some(rx => rx.test(prompt)) || (/ثم\s+أجب/.test(prompt) && TEXT_NOUN.test(prompt));
      if (hit) offenders.push(q.id);
    }
  }
  assert.deepEqual(offenders.slice(0, 10), [], `أسئلة ظاهرة بتشاور على نص مش موجود: ${offenders.length}`);
});

test('الأسئلة المخفية موجودة فعلًا في البنوك، ومحدش شالها', () => {
  const hidden = new Set<string>();
  for (const bank of banks()) for (const q of bank.questions) if (q.hidden) hidden.add(q.id);
  // الخامس (كيان البلاغة) لسه مخفي لأنه محتاج نص الكتاب؛ الأربعة التانية
  // اتعالجوا وبقوا ظاهرين بنصهم.
  assert.ok(hidden.has('g|sec-3|arabic|ext-kyan-balagha|u3-l1|0#7'), 'سؤال كيان البلاغة لازم يفضل مخفي');
  assert.ok(hidden.size >= 1, 'فيه أسئلة مخفية لسه');
});
