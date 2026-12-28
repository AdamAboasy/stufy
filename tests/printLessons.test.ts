import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPrintSections, MAX_PRINT_QUESTIONS } from '../src/lib/printLessons.ts';

const mk = (lessonId: string, n: number, extra: Record<string, unknown> = {}) =>
  Array.from({ length: n }, (_, i) => ({
    id: `${lessonId}-${i}`,
    lessonId,
    format: 'mcq',
    prompt: `سؤال ${i}`,
    options: ['أ', 'ب'],
    answer: 'أ',
    generated: true,
    sourcePage: 1,
    source: 'printed',
    ...extra
  }));

const bank = (qs: unknown[]) => ({ bookKey: 'b|x|y', generated: true, questions: qs, perLesson: [] }) as never;
const base = { isArabic: true, seedBase: 's|2026-12-28', perLessonCap: Infinity, dailyLeft: Infinity };

test('a Free-style per-lesson cap limits each lesson on its own', () => {
  const b = bank([...mk('L1', 30), ...mk('L2', 5)]);
  const r = buildPrintSections(b, [{ lessonId: 'L1', title: 'د١' }, { lessonId: 'L2', title: 'د٢' }], { ...base, perLessonCap: 10 });
  assert.deepEqual(r.sections.map(s => s.graded.length), [10, 5]);
  assert.equal(r.served, 15);
  assert.equal(r.lessonTotal, 35);
});

test('the remaining daily quota caps the whole sheet', () => {
  const b = bank([...mk('L1', 30), ...mk('L2', 30)]);
  const r = buildPrintSections(b, [{ lessonId: 'L1', title: 'د١' }, { lessonId: 'L2', title: 'د٢' }], { ...base, dailyLeft: 40 });
  assert.equal(r.served, 40);
  assert.deepEqual(r.sections.map(s => s.graded.length), [30, 10]);
});

test('an unlimited plan still stops at the sheet ceiling', () => {
  const b = bank(mk('L1', MAX_PRINT_QUESTIONS + 80));
  const r = buildPrintSections(b, [{ lessonId: 'L1', title: 'د١' }], base);
  assert.equal(r.served, MAX_PRINT_QUESTIONS);
});

test('same student and day give the same questions as the quiz seed would', () => {
  const b = bank(mk('L1', 40));
  const one = buildPrintSections(b, [{ lessonId: 'L1', title: 'د١' }], { ...base, perLessonCap: 10 });
  const two = buildPrintSections(b, [{ lessonId: 'L1', title: 'د١' }], { ...base, perLessonCap: 10 });
  assert.deepEqual(one.sections[0].graded.map(q => q.id), two.sections[0].graded.map(q => q.id));
});

test('no daily quota left means nothing is printed', () => {
  const r = buildPrintSections(bank(mk('L1', 5)), [{ lessonId: 'L1', title: 'د١' }], { ...base, dailyLeft: 0 });
  assert.equal(r.served, 0);
  assert.equal(r.sections.length, 0);
});
