import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  END_OF_SESSION_QUIZ_QUESTIONS,
  WEAK_THRESHOLD_PERCENT,
  aggregateLessonWeakness,
  weakLessons,
  weaknessAudience
} from '../src/lib/lessonWeakness.ts';
import type { QuizResult } from '../src/types/index.ts';

const r = (
  lessonId: string,
  correct: number,
  total: number,
  at: string,
  lessonTitle = `درس ${lessonId}`
): QuizResult => ({ lessonId, lessonTitle, correct, total, at });

test('the end-of-session quiz is capped at 5 questions and weakness starts below 70%', () => {
  assert.equal(END_OF_SESSION_QUIZ_QUESTIONS, 5);
  assert.equal(WEAK_THRESHOLD_PERCENT, 70);
});

test('empty, missing, or corrupt history aggregates to nothing', () => {
  assert.deepEqual(aggregateLessonWeakness([]), []);
  assert.deepEqual(aggregateLessonWeakness(null), []);
  assert.deepEqual(aggregateLessonWeakness(undefined), []);
  assert.deepEqual(weakLessons([]), []);
});

test('a single weak attempt is flagged with its percent, count, and date', () => {
  const [lesson] = aggregateLessonWeakness([r('a', 2, 5, '2026-12-20T10:00:00Z')]);
  assert.equal(lesson.lessonId, 'a');
  assert.equal(lesson.attempts, 1);
  assert.equal(lesson.latestPercent, 40);
  assert.equal(lesson.bestPercent, 40);
  assert.equal(lesson.latestCorrect, 2);
  assert.equal(lesson.latestTotal, 5);
  assert.equal(lesson.isWeak, true);
  assert.equal(lesson.lastAttemptAt, '2026-12-20T10:00:00Z');
});

test('exactly 70% is not weak', () => {
  const [lesson] = aggregateLessonWeakness([r('a', 7, 10, '2026-12-20T10:00:00Z')]);
  assert.equal(lesson.latestPercent, 70);
  assert.equal(lesson.isWeak, false);
  assert.deepEqual(weakLessons([r('a', 7, 10, '2026-12-20T10:00:00Z')]), []);
});

test('a retake that improves clears the weakness but keeps the best and the count', () => {
  const lessons = aggregateLessonWeakness([
    r('a', 1, 5, '2026-12-18T10:00:00Z'),
    r('a', 5, 5, '2026-12-20T10:00:00Z')
  ]);
  assert.equal(lessons.length, 1);
  assert.equal(lessons[0].attempts, 2);
  assert.equal(lessons[0].latestPercent, 100);
  assert.equal(lessons[0].bestPercent, 100);
  assert.equal(lessons[0].isWeak, false);
  assert.equal(lessons[0].lastAttemptAt, '2026-12-20T10:00:00Z');
});

test('a retake that worsens flags weakness even when an older attempt was strong', () => {
  const [lesson] = aggregateLessonWeakness([
    r('a', 9, 10, '2026-12-18T10:00:00Z'),
    r('a', 3, 5, '2026-12-20T10:00:00Z')
  ]);
  assert.equal(lesson.latestPercent, 60);
  assert.equal(lesson.bestPercent, 90);
  assert.equal(lesson.isWeak, true);
});

test('latest means latest by date, not last in the stored list', () => {
  const [lesson] = aggregateLessonWeakness([
    r('a', 5, 5, '2026-12-20T10:00:00Z'),
    r('a', 0, 5, '2026-12-18T10:00:00Z')
  ]);
  assert.equal(lesson.latestPercent, 100);
  assert.equal(lesson.lastAttemptAt, '2026-12-20T10:00:00Z');
});

test('lessons sort weakest first by latest percent', () => {
  const lessons = aggregateLessonWeakness([
    r('strong', 9, 10, '2026-12-20T10:00:00Z'),
    r('weakest', 1, 5, '2026-12-19T10:00:00Z'),
    r('middle', 3, 5, '2026-12-20T10:00:00Z')
  ]);
  assert.deepEqual(lessons.map(l => l.lessonId), ['weakest', 'middle', 'strong']);
  assert.deepEqual(weakLessons([
    r('strong', 9, 10, '2026-12-20T10:00:00Z'),
    r('weakest', 1, 5, '2026-12-19T10:00:00Z'),
    r('middle', 3, 5, '2026-12-20T10:00:00Z')
  ]).map(l => l.lessonId), ['weakest', 'middle']);
});

test('ties break deterministically: lower best, then more attempts, then title', () => {
  const lessons = aggregateLessonWeakness([
    // same latest 60, best 100, one extra attempt
    r('b', 5, 5, '2026-12-18T10:00:00Z', 'ب'),
    r('b', 3, 5, '2026-12-20T10:00:00Z', 'ب'),
    // same latest 60, best 60: weaker history, comes first
    r('a', 3, 5, '2026-12-20T10:00:00Z', 'أ'),
    // same latest and best as a, but more attempts: before a
    r('c', 3, 5, '2026-12-19T10:00:00Z', 'ج'),
    r('c', 3, 5, '2026-12-20T10:00:00Z', 'ج')
  ]);
  assert.deepEqual(lessons.map(l => l.lessonId), ['c', 'a', 'b']);
});

test('invalid totals and missing lesson ids are ignored, never counted as attempts', () => {
  const lessons = aggregateLessonWeakness([
    r('a', 0, 0, '2026-12-20T10:00:00Z'),
    r('a', 3, -5, '2026-12-20T10:00:00Z'),
    r('a', Number.NaN, 5, '2026-12-20T10:00:00Z'),
    r('a', 2, Number.NaN, '2026-12-20T10:00:00Z'),
    r('', 5, 5, '2026-12-20T10:00:00Z'),
    r('a', 4, 5, '2026-12-20T10:00:00Z')
  ]);
  assert.equal(lessons.length, 1);
  assert.equal(lessons[0].attempts, 1);
  assert.equal(lessons[0].latestPercent, 80);
});

test('correct above total is clamped so no percent over 100 appears', () => {
  const [lesson] = aggregateLessonWeakness([r('a', 9, 5, '2026-12-20T10:00:00Z')]);
  assert.equal(lesson.latestCorrect, 5);
  assert.equal(lesson.latestPercent, 100);
});

test('an unparseable date does not crash and loses to a dated attempt', () => {
  const [lesson] = aggregateLessonWeakness([
    r('a', 0, 5, 'مش تاريخ'),
    r('a', 4, 5, '2026-12-20T10:00:00Z')
  ]);
  assert.equal(lesson.attempts, 2);
  assert.equal(lesson.latestPercent, 80);
  assert.equal(lesson.lastAttemptAt, '2026-12-20T10:00:00Z');
});

test('weakness goes to the guardian only when the plan includes parent reports', () => {
  const now = new Date('2026-12-20T10:00:00Z').getTime();
  const future = '2027-06-01T00:00:00Z';
  // بطل وVIP القديمة: ولي الأمر مشمول
  assert.equal(weaknessAudience({ subscriptionPlan: 'Elite', subscriptionExpiryDate: future }, now), 'guardian');
  assert.equal(weaknessAudience({ subscriptionPlan: 'Elite VIP', subscriptionExpiryDate: future }, now), 'guardian');
  // باقي الباقات: الطالب نفسه
  assert.equal(weaknessAudience({ subscriptionPlan: 'Pro', subscriptionExpiryDate: future }, now), 'student');
  assert.equal(weaknessAudience({ subscriptionPlan: 'Basic', subscriptionExpiryDate: future }, now), 'student');
  assert.equal(weaknessAudience({ subscriptionPlan: 'Free' }, now), 'student');
  assert.equal(weaknessAudience(null, now), 'student');
});

test('an expired guardian plan falls back to the student, like every other plan limit', () => {
  const now = new Date('2026-12-20T10:00:00Z').getTime();
  assert.equal(
    weaknessAudience({ subscriptionPlan: 'Elite', subscriptionExpiryDate: '2026-12-01T00:00:00Z' }, now),
    'student'
  );
});
