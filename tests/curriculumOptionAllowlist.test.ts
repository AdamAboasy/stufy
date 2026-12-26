import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { allowedCollisionIds, unallowedCollisions } from '../scripts/curriculum/optionCollisions.mts';
import type { QuestionBank } from '../src/lib/questions';

/**
 * البوابتين (validate_bank.py وcheck_banks.mts) لازم يتفقوا على نفس البنك:
 * خيارين متساويين بعد التطبيع = تحذير، إلا لو معرّف السؤال مسجّل في
 * overrides.json إن الكتاب مطبعه كده.
 */
const bankWith = (id: string): QuestionBank => ({
  bookKey: 'g|test|bank',
  generated: true,
  meta: {},
  lessons: [{ lessonId: 'g|test|bank|1', title: 'درس', printedPage: 1, pageTo: 1 }],
  perLesson: [{ lessonId: 'g|test|bank|1', count: 1 }],
  questions: [
    {
      id,
      lessonId: 'g|test|bank|1',
      prompt: 'أي العبارات صحيحة؟',
      format: 'mcq',
      options: ['F + 5', 'F - 5', 'F', '5'],
      answer: 'F + 5',
    },
  ],
} as QuestionBank);

test('سؤال مسجّل في الـ allowlist: البنك بيعدّي نضيف في الأداة', () => {
  const bank = bankWith('g|test|bank|q1');
  const allowed = new Set(['g|test|bank|q1']);
  assert.deepEqual(unallowedCollisions(bank, allowed), []);
});

test('سؤال مش مسجّل: التحذير بيفضل ظاهر', () => {
  const bank = bankWith('g|test|bank|q2');
  const found = unallowedCollisions(bank, new Set(['g|test|bank|q1']));
  assert.equal(found.length, 1);
  assert.equal(found[0].id, 'g|test|bank|q2');
  assert.deepEqual(found[0].pairs, ['F + 5', 'F - 5']);
});

test('الأداة بتقرأ نفس ملف الـ overrides اللي بيقراه validate_bank.py', () => {
  const raw = JSON.parse(readFileSync('src/data/ministry/overrides.json', 'utf8'));
  assert.ok(Array.isArray(raw.optionsCollapseAllowedQuestions));
  const allowed = allowedCollisionIds();
  assert.equal(allowed.size, raw.optionsCollapseAllowedQuestions.length);
  // المفتاح نفسه اللي بيقراه السكربت البايثون، مش نسخة تانية.
  const py = readFileSync('scripts/curriculum/validate_bank.py', 'utf8');
  assert.match(py, /optionsCollapseAllowedQuestions/);
});

test('ملف الـ overrides ناقص: الأداة بتكمل بلا استثناءات', () => {
  assert.deepEqual(unallowedCollisions(bankWith('x|y|z|q1'), allowedCollisionIds('/nonexistent-root')), [
    { id: 'x|y|z|q1', pairs: ['F + 5', 'F - 5'] },
  ]);
});
