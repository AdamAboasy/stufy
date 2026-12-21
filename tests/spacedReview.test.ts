import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  scheduleSpacedReviews,
  removePendingSpacedReviews,
  toggleSessionCompletion
} from '../src/lib/spacedReview.ts';
import type { GeneratedPlan, StudySession } from '../src/types/index.ts';

const s = (id: string, date: string, min = 60, extra: Partial<StudySession> = {}): StudySession => ({
  id, dayIndex: 0, date, subjectId: 'physics', subjectNameAr: 'الفيزياء',
  chapterTitle: 'Chapter', chapterTitleAr: 'الباب', pageFrom: 10, pageTo: 18,
  durationMinutes: min, kind: 'study', roundNumber: 0,
  title: 'Physics — Chapter: Lesson', titleAr: 'الفيزياء، الباب: الدرس',
  isCompleted: false, ...extra
});
const plan = (sessions: StudySession[], dailyMinutes = 120, examDate = '2027-01-15'): GeneratedPlan =>
  ({ id: 'p', examDate, dailyMinutes, startDate: '2026-12-01', sessions } as unknown as GeneratedPlan);

test('completing a lesson schedules quick reviews after 3, 7 and 21 days', () => {
  const lesson = s('a', '2026-12-01', 60);
  const r = toggleSessionCompletion(plan([lesson]), 'a', '2026-12-01', []);
  assert.equal(r.nowCompleted, true);
  assert.equal(r.reviewsAdded, 3);
  assert.equal(r.reviewsSkipped, 0);
  const reviews = r.plan.sessions.filter(x => x.spacedReviewOf === 'a');
  assert.deepEqual(reviews.map(x => x.date), ['2026-12-04', '2026-12-08', '2026-12-22']);
  assert.deepEqual(reviews.map(x => x.reviewOffsetDays), [3, 7, 21]);
  for (const rev of reviews) {
    assert.equal(rev.kind, 'revision');
    assert.equal(rev.durationMinutes, 21); // 35% من 60
    assert.equal(rev.isCompleted, false);
    assert.match(rev.titleAr, /^مراجعة سريعة، الفيزياء/);
  }
  assert.equal(r.plan.sessions.find(x => x.id === 'a')!.completedAt, '2026-12-01');
});

test('review minutes are clamped between 10 and 30', () => {
  const short = toggleSessionCompletion(plan([s('a', '2026-12-01', 20)]), 'a', '2026-12-01', []);
  assert.equal(short.plan.sessions.find(x => x.spacedReviewOf === 'a')!.durationMinutes, 10);
  const long = toggleSessionCompletion(plan([s('a', '2026-12-01', 120)]), 'a', '2026-12-01', []);
  assert.equal(long.plan.sessions.find(x => x.spacedReviewOf === 'a')!.durationMinutes, 30);
});

test('reviews skip rest days and drift past full days within the window', () => {
  // +3 = 2026-12-04 جمعة (5) يوم راحة، فالمراجعة بتروح السبت
  const lesson = s('a', '2026-12-01', 60);
  const r = scheduleSpacedReviews(plan([lesson]), lesson, '2026-12-01', [5]);
  assert.equal(r.added[0].date, '2026-12-05');

  // يوم +3 مليان على آخره، فالمراجعة بتتزحزح لليوم اللي بعده
  const full = s('b', '2026-12-04', 120);
  const r2 = scheduleSpacedReviews(plan([lesson, full]), lesson, '2026-12-01', []);
  assert.equal(r2.added[0].date, '2026-12-05');
  const per = new Map<string, number>();
  for (const x of r2.plan.sessions) per.set(x.date, (per.get(x.date) || 0) + x.durationMinutes);
  for (const v of per.values()) assert.ok(v <= 120);
});

test('reviews that cannot fit before the exam are counted, not hidden', () => {
  const lesson = s('a', '2026-12-01', 60);
  // الامتحان بعد 5 أيام: مراجعة +3 بس اللي تلحق
  const r = scheduleSpacedReviews(plan([lesson], 120, '2026-12-06'), lesson, '2026-12-01', []);
  assert.equal(r.added.length, 1);
  assert.equal(r.skipped, 2);
  for (const rev of r.added) assert.ok(rev.date < '2026-12-06');
});

test('without known rest days, reviews land only on existing plan days', () => {
  const lesson = s('a', '2026-12-01', 60);
  const planDays = [s('b', '2026-12-06', 30), s('c', '2026-12-08', 30), s('d', '2026-12-22', 30)];
  const r = scheduleSpacedReviews(plan([lesson, ...planDays]), lesson, '2026-12-01');
  // +3 (12-04) مش يوم خطة، فبتتزحزح لأقرب يوم خطة في حدود الأسبوع
  assert.deepEqual(r.added.map(x => x.date), ['2026-12-06', '2026-12-08', '2026-12-22']);
});

test('scheduling twice does not duplicate reviews', () => {
  const lesson = s('a', '2026-12-01', 60);
  const once = scheduleSpacedReviews(plan([lesson]), lesson, '2026-12-01', []);
  const twice = scheduleSpacedReviews(once.plan, lesson, '2026-12-01', []);
  assert.equal(twice.added.length, 0);
  assert.equal(twice.skipped, 0);
  assert.equal(twice.plan.sessions.filter(x => x.spacedReviewOf === 'a').length, 3);
});

test('uncompleting a lesson removes its pending reviews but keeps finished ones', () => {
  const done = toggleSessionCompletion(plan([s('a', '2026-12-01', 60)]), 'a', '2026-12-01', []);
  const withOneReviewDone: GeneratedPlan = {
    ...done.plan,
    sessions: done.plan.sessions.map(x => (x.id === 'sr-a-3' ? { ...x, isCompleted: true } : x))
  };
  const undone = toggleSessionCompletion(withOneReviewDone, 'a', '2026-12-02', []);
  assert.equal(undone.nowCompleted, false);
  assert.equal(undone.reviewsRemoved, 2);
  const left = undone.plan.sessions.filter(x => x.spacedReviewOf === 'a');
  assert.deepEqual(left.map(x => x.id), ['sr-a-3']);
  assert.equal(undone.plan.sessions.find(x => x.id === 'a')!.completedAt, undefined);
});

test('revision and mock sessions do not spawn reviews of their own', () => {
  const rev = s('r', '2026-12-01', 60, { kind: 'revision', roundNumber: 1 });
  const mock = s('m', '2026-12-01', 60, { kind: 'mock', roundNumber: 2 });
  const spaced = s('sr-x-3', '2026-12-01', 60, { kind: 'revision', spacedReviewOf: 'x' });
  for (const session of [rev, mock, spaced]) {
    const r = toggleSessionCompletion(plan([session]), session.id, '2026-12-01', []);
    assert.equal(r.reviewsAdded, 0);
    assert.equal(r.plan.sessions.length, 1);
  }
});

test('removePendingSpacedReviews is a no-op when there is nothing to remove', () => {
  const p = plan([s('a', '2026-12-01')]);
  const r = removePendingSpacedReviews(p, 'a');
  assert.equal(r.removed, 0);
  assert.equal(r.plan, p);
});
