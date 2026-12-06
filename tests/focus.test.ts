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
