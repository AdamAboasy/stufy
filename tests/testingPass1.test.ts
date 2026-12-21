import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scheduleSpacedReviews } from '../src/lib/spacedReview.ts';
import { rescheduleOverdue } from '../src/lib/reschedule.ts';
import { usableDayOffsets } from '../src/lib/curriculumPlanner.ts';
import { computeEarlyWarning } from '../src/lib/earlyWarning.ts';
import { parseSessionSourceUrl } from '../src/lib/sessionSource.ts';
import { parseTimerSnapshot } from '../src/lib/focus.ts';
import { isIsoDate, weekStartOf } from '../src/lib/printableWeek.ts';
import { studyActivityDays } from '../src/lib/streak.ts';
import { undoRescuePlan } from '../src/lib/rescuePlan.ts';
import type { GeneratedPlan, StudySession } from '../src/types/index.ts';

/**
 * Regression tests from the overnight whole-site testing pass 1.
 * Each test pins a real bug found by auditing tonight's new code.
 */

const s = (id: string, date: string, min = 60, extra: Partial<StudySession> = {}): StudySession => ({
  id, dayIndex: 0, date,
  chapterTitle: 'Chapter', chapterTitleAr: 'الباب', pageFrom: 10, pageTo: 18,
  durationMinutes: min, kind: 'study', roundNumber: 0,
  title: 'Lesson', titleAr: 'الدرس',
  isCompleted: false, ...extra
});
const plan = (sessions: StudySession[], dailyMinutes = 120, examDate = '2027-01-15'): GeneratedPlan =>
  ({ id: 'p', examDate, dailyMinutes, startDate: '2026-10-01', sessions } as unknown as GeneratedPlan);

/** Runs fn with the process timezone pinned to Cairo (Egyptian DST rules). */
const withCairo = <T,>(fn: () => T): T => {
  const prev = process.env.TZ;
  process.env.TZ = 'Africa/Cairo';
  try {
    return fn();
  } finally {
    if (prev === undefined) delete process.env.TZ;
    else process.env.TZ = prev;
  }
};

test('spaced review of an old-plan session carries no undefined subject keys', () => {
  // Old plans may lack subjectId/subjectNameAr (optional in the type).
  // Copying them unconditionally puts explicit undefined into the session
  // that gets written inside generatedPlan.
  const lesson = s('a', '2026-12-01');
  const r = scheduleSpacedReviews(plan([lesson]), lesson, '2026-12-01', []);
  assert.equal(r.added.length, 3);
  for (const rev of r.added) {
    assert.equal('subjectId' in rev, false);
    assert.equal('subjectNameAr' in rev, false);
    for (const value of Object.values(rev)) assert.notEqual(value, undefined);
  }
});

test('spaced review minutes stay finite for a broken session duration', () => {
  const lesson = s('a', '2026-12-01', Number.NaN);
  const r = scheduleSpacedReviews(plan([lesson]), lesson, '2026-12-01', []);
  assert.equal(r.added.length, 3);
  for (const rev of r.added) {
    assert.equal(Number.isFinite(rev.durationMinutes), true);
    assert.equal(rev.durationMinutes, 10);
  }
});

test('early warning next step is the nearest upcoming session, not the smallest far one', () => {
  const w = computeEarlyWarning({
    sessions: [
      s('done', '2026-12-19', 40, { isCompleted: true, completedAt: '2026-12-19' }),
      s('near-big', '2026-12-22', 90),
      s('far-small', '2027-01-10', 10)
    ],
    today: '2026-12-20',
    daysOff: []
  });
  assert.equal(w.nextStep?.sessionId, 'near-big');
  assert.equal(w.nextStep?.date, '2026-12-22');
  assert.equal(w.nextStep?.kind, 'upcoming');
});

test('early warning counts a quiz by its local (Cairo) calendar day', () => {
  // 22:30 UTC on 20 Dec is 00:30 on 21 Dec in Cairo: the quiz happened
  // "today" for the student, so it must not read as yesterday's activity.
  const w = withCairo(() =>
    computeEarlyWarning({
      sessions: [s('a', '2026-12-18'), s('b', '2026-12-21')],
      today: '2026-12-21',
      daysOff: [],
      activityDates: ['2026-12-20T22:30:00.000Z']
    })
  );
  assert.equal(w.lastActiveDate, '2026-12-21');
  assert.equal(w.studyDaysSinceActivity, 0);
});

test('session source rejects loopback and private-network addresses', () => {
  for (const raw of [
    'http://127.0.0.1:8080/lesson',
    'http://192.168.0.5/lesson',
    'https://10.1.2.3/lesson',
    'https://172.16.0.9/lesson',
    'https://172.31.255.1/lesson',
    'http://[::ffff:127.0.0.1]/lesson'
  ]) {
    assert.equal(parseSessionSourceUrl(raw).ok, false, raw);
  }
  // A public address is still a normal web source.
  assert.equal(parseSessionSourceUrl('https://8.8.8.8/lesson').ok, true);
});

test('timer snapshot validation rejects impossible values', () => {
  const base = {
    v: 1, sessionId: 'a', phase: 'paused', mode: 'focus',
    endsAt: 0, pausedLeft: 600, totalSeconds: 1500, studiedMs: 0,
    segmentStartedAt: null, breakMinutes: 5, micro: false, savedAt: 1000
  };
  assert.notEqual(parseTimerSnapshot(JSON.stringify(base)), null);
  assert.equal(parseTimerSnapshot(JSON.stringify({ ...base, segmentStartedAt: -5 })), null);
  assert.equal(parseTimerSnapshot(JSON.stringify({ ...base, pausedLeft: 99999 })), null);
  assert.equal(parseTimerSnapshot(JSON.stringify({ ...base, breakMinutes: 999 })), null);
});

test('impossible calendar dates are not treated as real dates', () => {
  assert.equal(isIsoDate('2026-02-31'), false);
  assert.equal(weekStartOf('2026-02-31'), '');
  const days = studyActivityDays([
    s('a', '2026-02-20', 40, { isCompleted: true, completedAt: '2026-02-31' })
  ]);
  assert.deepEqual([...days], ['2026-02-20']);
});

test('curriculum planner does not lose a day at the end of Egyptian DST', () => {
  // Thu 2026-10-29 is the DST fall-back day in Cairo (25 hours).
  // Offsets from Thu to Mon with Thursday off: Fri, Sat, Sun = 1, 2, 3.
  const offsets = withCairo(() => usableDayOffsets('2026-10-29', '2026-11-02', [4]));
  assert.deepEqual(offsets, [1, 2, 3]);
});

test('spaced reviews land on the right days across the DST fall-back', () => {
  // Completed Mon 2026-10-26, Thursday is a rest day:
  // +3 = Thu 10-29 (rest) -> Fri 10-30, +7 = Mon 11-02, +21 = Mon 11-16.
  const lesson = s('a', '2026-10-26');
  const r = withCairo(() =>
    scheduleSpacedReviews(plan([lesson], 120, '2026-12-31'), lesson, '2026-10-26', [4])
  );
  assert.deepEqual(r.added.map(x => x.date), ['2026-10-30', '2026-11-02', '2026-11-16']);
});

test('rescheduling on the DST fall-back day terminates and moves the overdue session', () => {
  // Today is Thu 2026-10-29 (fall-back). The overdue session cannot fit
  // into Friday's full day, so the repack path runs from today.
  const p = plan([s('a', '2026-10-27', 60), s('b', '2026-10-30', 60)], 60, '2026-11-06');
  const r = withCairo(() => rescheduleOverdue(p, '2026-10-29', { daysOff: [] }));
  assert.equal(r.unplaced, 0);
  assert.equal(r.moved, 1);
  assert.equal(r.plan.sessions.find(x => x.id === 'a')!.date, '2026-10-29');
  assert.equal(r.plan.sessions.find(x => x.id === 'b')!.date, '2026-10-30');
});

test('rescue undo restores dates without wiping work done after applying', () => {
  const before = plan([s('a', '2026-12-18'), s('b', '2026-12-22')]);
  // Rescue moved a -> 12-21 and b -> 12-23; afterwards the student
  // completed a (with a source link) and a spaced review was added.
  const current = plan([
    s('a', '2026-12-21', 60, {
      isCompleted: true, completedAt: '2026-12-21',
      doneAtSource: 'youtube', sourceUrl: 'https://www.youtube.com/watch?v=abc123XYZ09'
    }),
    s('b', '2026-12-23'),
    s('sr-a-3', '2026-12-24', 21, { kind: 'revision', spacedReviewOf: 'a' })
  ]);
  const undone = undoRescuePlan(current, before);
  const a = undone.sessions.find(x => x.id === 'a')!;
  assert.equal(a.date, '2026-12-18');
  assert.equal(a.isCompleted, true);
  assert.equal(a.completedAt, '2026-12-21');
  assert.equal(a.doneAtSource, 'youtube');
  assert.equal(a.sourceUrl, 'https://www.youtube.com/watch?v=abc123XYZ09');
  assert.equal(undone.sessions.find(x => x.id === 'b')!.date, '2026-12-22');
  // Sessions created after the rescue survive the undo.
  assert.equal(undone.sessions.some(x => x.id === 'sr-a-3'), true);
});
