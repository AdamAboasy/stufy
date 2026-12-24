import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { shuffledOptions } from '../src/lib/questionShuffle.ts';

const DIR = 'src/data/questions';

test('نفس السؤال بيرجع بنفس ترتيب الخيارات كل مرة', () => {
  const options = ['أ', 'ب', 'ج', 'د'];
  const first = shuffledOptions('g|sec-3|physics|ar|u1-l1|0#7', options);
  const second = shuffledOptions('g|sec-3|physics|ar|u1-l1|0#7', options);
  assert.deepEqual(first, second);
  assert.deepEqual([...first].sort(), [...options].sort());
});

test('الترتيب بيختلف بين سؤال وسؤال', () => {
  const options = ['أ', 'ب', 'ج', 'د'];
  const orders = new Set<string>();
  for (let i = 0; i < 40; i += 1) orders.add(shuffledOptions(`bank|u1|${i}#1`, options).join('|'));
  assert.ok(orders.size > 10, `ترتيب واحد متكرر: ${orders.size}`);
});

test('الإجابة الصح بتفضل في الخيارات بعد الخلط', () => {
  const options = ['صح', 'خطأ', 'ما ذكر', 'لا شيء'];
  const shuffled = shuffledOptions('x|y|1#1', options);
  assert.ok(shuffled.includes('صح'));
  assert.equal(shuffled.length, options.length);
});

test('«كل ما سبق» و«لا شيء مما سبق» بتفضل في الآخر', () => {
  const options = ['أ', 'كل ما سبق', 'ب', 'لا شيء مما سبق', 'ج'];
  const shuffled = shuffledOptions('pinned|1#1', options);
  assert.equal(shuffled[shuffled.length - 1], 'لا شيء مما سبق');
  assert.equal(shuffled[shuffled.length - 2], 'كل ما سبق');
  assert.deepEqual(shuffled.slice(0, 3).sort(), ['أ', 'ب', 'ج'].sort());
});

test('أسئلة الخيارين (صح/خطأ) مبتتخلطش', () => {
  const options = ['صح', 'خطأ'];
  assert.deepEqual(shuffledOptions('tf|1#1', options), options);
});

test('توزيع موضع الإجابة بعد الخلط: كل موضع بين ٢٠٪ و٣٠٪ على بنوك main', () => {
  const positions = new Map<number, number>();
  let total = 0;
  for (const name of readdirSync(DIR)) {
    if (!name.endsWith('.json') || name === 'manifest.json') continue;
    const bank = JSON.parse(readFileSync(join(DIR, name), 'utf8')) as {
      questions?: { id: string; format?: string; options?: string[]; answer?: string }[];
    };
    for (const q of bank.questions ?? []) {
      if (q.format !== 'mcq' || !Array.isArray(q.options) || q.options.length <= 2) continue;
      if (typeof q.answer !== 'string') continue;
      const index = shuffledOptions(q.id, q.options).indexOf(q.answer);
      if (index < 0) continue;
      positions.set(index, (positions.get(index) ?? 0) + 1);
      total += 1;
    }
  }
  assert.ok(total > 50000, `عينة صغيرة: ${total}`);
  for (const [index, count] of positions) {
    if (index > 3) continue;
    const share = count / total;
    assert.ok(share > 0.2 && share < 0.3, `الموضع ${index}: ${(share * 100).toFixed(1)}%`);
  }
});
