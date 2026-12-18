import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_QUIZ_RESULTS, appendQuizResult } from '../src/lib/quizHistory.ts';
import type { QuizResult } from '../src/types/index.ts';

const result = (i: number) => ({ lessonId: `l${i}`, lessonTitle: `Lesson ${i}`, correct: 8, total: 10 });

test('a quiz result is appended with a timestamp', () => {
  const list = appendQuizResult([], result(1), new Date('2026-12-18T10:00:00Z'));
  assert.equal(list.length, 1);
  assert.equal(list[0].lessonId, 'l1');
  assert.equal(list[0].at, '2026-12-18T10:00:00.000Z');
});

test('the history is capped: 250 quizzes leave exactly the last 200', () => {
  let list: QuizResult[] = [];
  for (let i = 0; i < 250; i++) list = appendQuizResult(list, result(i));
  assert.equal(list.length, MAX_QUIZ_RESULTS);
  assert.equal(list.length, 200);
  // الأقدم اتشال، والأحدث موجود
  assert.equal(list[0].lessonId, 'l50');
  assert.equal(list[list.length - 1].lessonId, 'l249');
});

test('the cap also holds when the stored list is already oversized', () => {
  const oversized: QuizResult[] = Array.from({ length: 400 }, (_, i) => ({ ...result(i), at: '2026-12-01T00:00:00.000Z' }));
  const list = appendQuizResult(oversized, result(999));
  assert.equal(list.length, MAX_QUIZ_RESULTS);
  assert.equal(list[list.length - 1].lessonId, 'l999');
});

test('a missing or corrupt history does not throw', () => {
  assert.equal(appendQuizResult(null, result(1)).length, 1);
  assert.equal(appendQuizResult(undefined, result(1)).length, 1);
  assert.equal(appendQuizResult([] as QuizResult[], result(1)).length, 1);
});

test('scores are stored as sane non-negative integers', () => {
  const list = appendQuizResult([], { lessonId: 'l', lessonTitle: 't', correct: -3, total: 7.6 });
  assert.equal(list[0].correct, 0);
  assert.equal(list[0].total, 8);
});
