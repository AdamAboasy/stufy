import test from 'node:test';
import assert from 'node:assert/strict';
import { mistakeSections, filterGroupsBySubject } from '../src/lib/mistakePrint.ts';
import { buildQuestionSheet } from '../src/lib/printableQuestions.ts';
import type { MistakeViewGroup } from '../src/lib/mistakeNotebook.ts';

const entry = (id: string, lessonId: string, over: Record<string, unknown> = {}) => ({
  questionId: id,
  lessonId,
  lessonTitle: lessonId,
  prompt: `سؤال ${id}`,
  format: 'mcq' as const,
  options: ['أ1', 'ب1', 'ج1'],
  answer: 'ب1',
  dueOn: '2026-12-30',
  due: false,
  ...over
});

const groups: MistakeViewGroup[] = [
  { lessonId: 'l1', lessonTitle: 'درس ١', subject: 'math', dueCount: 0, entries: [entry('q1', 'l1'), entry('q2', 'l1', { format: 'blank', options: undefined, answer: 'س' })] },
  { lessonId: 'l2', lessonTitle: 'درس ٢', dueCount: 0, entries: [entry('q3', 'l2')] },
  { lessonId: 'l3', lessonTitle: 'فاضي', subject: 'math', dueCount: 0, entries: [] }
];

test('كل درس قسم، والدرس الفاضي بيتشال', () => {
  const sections = mistakeSections(groups);
  assert.deepEqual(sections.map(s => s.title), ['درس ١', 'درس ٢']);
  assert.equal(sections[0].graded.length, 2);
  assert.equal(sections[0].graded[1].format, 'blank');
  assert.equal(sections[0].graded[1].options, undefined);
});

test('الورقة بتترقّم متسلسل وبتعرف حرف الإجابة الصح', () => {
  const sheet = buildQuestionSheet(mistakeSections(groups), 3);
  assert.equal(sheet.total, 3);
  assert.equal(sheet.capped, false);
  assert.deepEqual(sheet.items.map(i => i.n), [1, 2, 3]);
  assert.equal(sheet.items[0].answerLetter, 'ب');
  assert.equal(sheet.items[1].kind, 'blank');
});

test('فلتر المادة: all بيسيب الكل، unknown للي من غير مادة', () => {
  assert.equal(filterGroupsBySubject(groups, 'all').length, 3);
  assert.deepEqual(filterGroupsBySubject(groups, 'math').map(g => g.lessonId), ['l1', 'l3']);
  assert.deepEqual(filterGroupsBySubject(groups, 'unknown').map(g => g.lessonId), ['l2']);
});
