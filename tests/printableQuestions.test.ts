import test from 'node:test';
import assert from 'node:assert/strict';
import { buildQuestionSheet, sheetCapLine, stripLeadingNumber } from '../src/lib/printableQuestions.ts';

const q = (id: string, over: Record<string, unknown> = {}) =>
  ({ id, lessonId: 'L', format: 'mcq', prompt: `سؤال ${id}`, options: ['١', '٢', '٣'], answer: '٢', generated: true, sourcePage: 1, ...over }) as never;

test('numbers run across sections and the correct option gets its letter', () => {
  const sheet = buildQuestionSheet(
    [
      { title: 'أ', graded: [q('a'), q('b')], open: [] },
      { title: 'ب', graded: [q('c')], open: [q('d', { format: 'open', options: undefined, answer: 'نموذج' })] }
    ],
    4
  );
  assert.deepEqual(sheet.items.map(i => i.n), [1, 2, 3, 4]);
  assert.equal(sheet.items[0].answerLetter, 'ب');
  assert.equal(sheet.items[3].kind, 'open');
  assert.equal(sheet.capped, false);
  assert.equal(sheetCapLine(sheet, true), '');
});

test('a capped lesson says how many questions the plan allowed', () => {
  const sheet = buildQuestionSheet([{ title: 'أ', graded: [q('a'), q('b')], open: [] }], 30);
  assert.equal(sheet.total, 2);
  assert.equal(sheet.lessonTotal, 30);
  assert.equal(sheet.capped, true);
  assert.match(sheetCapLine(sheet, true), /2 سؤال من 30/);
});

test('a shared figure prints once, on the first question that uses it', () => {
  const sheet = buildQuestionSheet(
    [{ title: 'أ', graded: [q('a', { image: '/x.webp' }), q('b', { image: '/x.webp' })], open: [] }],
    2
  );
  assert.equal(sheet.items[0].image, '/x.webp');
  assert.equal(sheet.items[1].image, null);
});

test('printed question numbers are stripped so the sheet does not say "1. 1."', () => {
  assert.equal(stripLeadingNumber('1. ما هو؟'), 'ما هو؟');
  assert.equal(stripLeadingNumber('٢- ما هو؟'), 'ما هو؟');
  assert.equal(stripLeadingNumber('ما هو؟'), 'ما هو؟');
});

test('english questions get A B C D and ltr', () => {
  const sheet = buildQuestionSheet(
    [{ title: 'E', graded: [q('e', { prompt: 'Choose the correct answer', options: ['go', 'goes'], answer: 'goes' })], open: [] }],
    1
  );
  assert.equal(sheet.items[0].dir, 'ltr');
  assert.deepEqual(sheet.items[0].options.map(o => o.letter), ['A', 'B']);
  assert.equal(sheet.items[0].answerLetter, 'B');
});
