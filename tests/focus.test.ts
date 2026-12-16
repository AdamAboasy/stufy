import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  dayPartOf, greeting, pickNextSession, encouragement, microMinutes, formatClock, secondsLeft
} from '../src/lib/focus.ts';
import type { StudySession } from '../src/types/index.ts';

const s = (id: string, date: string, done = false): StudySession => ({
  id, dayIndex: 0, date, chapterTitle: id, chapterTitleAr: id, pageFrom: 0, pageTo: 0,
  durationMinutes: 40, kind: 'study', roundNumber: 0, title: id, titleAr: id, isCompleted: done
});

test('day parts and greeting', () => {
  assert.equal(dayPartOf(6), 'morning');
  assert.equal(dayPartOf(13), 'afternoon');
  assert.equal(dayPartOf(19), 'evening');
  assert.equal(dayPartOf(2), 'night');
  assert.equal(greeting(8, true), 'صباح الخير');
  assert.equal(greeting(8, false), 'Good morning');
});

test('pickNextSession: today first, then overdue, then upcoming', () => {
  const list = [s('a', '2026-12-05'), s('b', '2026-12-06'), s('c', '2026-12-07')];
  assert.equal(pickNextSession(list, '2026-12-06')!.session.id, 'b');
  assert.equal(pickNextSession(list, '2026-12-06')!.kind, 'today');
  const noToday = [s('a', '2026-12-05'), s('c', '2026-12-07')];
  assert.equal(pickNextSession(noToday, '2026-12-06')!.kind, 'overdue');
  const onlyFuture = [s('c', '2026-12-07'), s('d', '2026-12-08')];
  assert.equal(pickNextSession(onlyFuture, '2026-12-06')!.session.id, 'c');
  assert.equal(pickNextSession([s('a', '2026-12-06', true)], '2026-12-06'), null);
});

test('encouragement never shames', () => {
  assert.match(encouragement(0, 3, true), /خطوة/);
  assert.match(encouragement(3, 3, true), /خلّصت/);
  assert.match(encouragement(0, 0, false), /Rest/);
});

test('micro start and clock', () => {
  assert.equal(microMinutes(40), 5);
  assert.equal(microMinutes(3), 3);
  assert.equal(formatClock(305), '05:05');
  assert.equal(formatClock(-4), '00:00');
  assert.equal(secondsLeft(10_000, 4_500), 6);
  assert.equal(secondsLeft(1_000, 5_000), 0);
});

import { weekRhythm } from '../src/lib/focus.ts';

test('weekRhythm: 7 days ending today, rest days are neutral', () => {
  const list = [
    s('a', '2026-12-01', true), s('b', '2026-12-02', false), s('c', '2026-12-04', true),
    s('d', '2026-12-04', false), s('e', '2026-12-07', false)
  ];
  const w = weekRhythm(list, '2026-12-07');
  assert.equal(w.length, 7);
  assert.equal(w[0].date, '2026-12-01');
  assert.deepEqual(w.map(d => d.status), ['done', 'missed', 'rest', 'partial', 'rest', 'rest', 'today']);
});

import { canFinishSession, elapsedSeconds, finishUnlockSeconds, secondsToUnlock } from '../src/lib/focus.ts';

test('finish unlocks at exactly half the session time', () => {
  assert.equal(finishUnlockSeconds(40), 1200);
  assert.equal(finishUnlockSeconds(0), 0);
  assert.equal(finishUnlockSeconds(-5), 0);
  assert.equal(finishUnlockSeconds(Number.NaN), 0);

  assert.equal(canFinishSession(1199, 40), false);
  assert.equal(canFinishSession(1200, 40), true);
  assert.equal(canFinishSession(1199.9, 40), false);
  assert.equal(canFinishSession(0, 0), true);
});

test('secondsToUnlock counts down and stops at zero', () => {
  assert.equal(secondsToUnlock(0, 40), 1200);
  assert.equal(secondsToUnlock(900, 40), 300);
  assert.equal(secondsToUnlock(1200, 40), 0);
  assert.equal(secondsToUnlock(5000, 40), 0);
});

test('elapsed time survives pauses and never goes negative', () => {
  const start = 1_000_000;
  assert.equal(elapsedSeconds(start, start + 60_000, 0), 60);
  assert.equal(elapsedSeconds(start, start + 60_000, 20_000), 40);
  assert.equal(elapsedSeconds(start + 60_000, start, 0), 0);
  assert.equal(elapsedSeconds(start, start + 10_000, 99_999), 0);
});
