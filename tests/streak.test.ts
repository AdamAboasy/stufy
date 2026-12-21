import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeStreak, streakMessage, studyActivityDays } from '../src/lib/streak.ts';
import type { StudySession } from '../src/types/index.ts';

const s = (id: string, date: string, done = true, completedAt?: string): StudySession => ({
  id, dayIndex: 0, date, chapterTitle: id, chapterTitleAr: id, pageFrom: 0, pageTo: 0,
  durationMinutes: 40, kind: 'study', roundNumber: 0, title: id, titleAr: id,
  isCompleted: done, completedAt
});

// ديسمبر 2026: 18 جمعة، 19 سبت، 20 حد، 21 اتنين، 22 تلات، 23 أربع
test('activity days come from completedAt, legacy falls back to session date', () => {
  const days = studyActivityDays([
    s('a', '2026-12-18', true, '2026-12-20'),
    s('b', '2026-12-19', true),
    s('c', '2026-12-20', false, '2026-12-20')
  ]);
  assert.deepEqual([...days].sort(), ['2026-12-19', '2026-12-20']);
});

test('consecutive days count, today empty is at risk not broken', () => {
  const list = [s('a', '2026-12-19'), s('b', '2026-12-20'), s('c', '2026-12-21')];
  const done = computeStreak(list, '2026-12-21');
  assert.equal(done.current, 3);
  assert.equal(done.activeToday, true);
  assert.equal(done.atRisk, false);

  const pending = computeStreak(list, '2026-12-22');
  assert.equal(pending.current, 3);
  assert.equal(pending.activeToday, false);
  assert.equal(pending.atRisk, true);
  assert.match(streakMessage(pending, true), /جلسة واحدة/);
});

test('rest days are neutral and do not pressure', () => {
  // جمعة 18 راحة، نشاط سبت وحد، والنهارده الاتنين لسه فاضي
  const list = [s('a', '2026-12-17'), s('b', '2026-12-19'), s('c', '2026-12-20')];
  const info = computeStreak(list, '2026-12-21', [5]);
  assert.equal(info.current, 3);
  assert.equal(info.freezeUsed, false);
  // النهارده نفسه يوم راحة: مفيش خطر
  const restToday = computeStreak([s('a', '2026-12-17')], '2026-12-18', [5]);
  assert.equal(restToday.current, 1);
  assert.equal(restToday.atRisk, false);
});

test('one missed day is frozen after 3 active days, second miss breaks', () => {
  // نشاط 15،16،17 ثم فايت 18 ثم نشاط 19،20 والنهارده 21
  const list = ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-19', '2026-12-20']
    .map((d, i) => s(`s${i}`, d));
  const info = computeStreak(list, '2026-12-21');
  assert.equal(info.current, 5);
  assert.equal(info.freezeUsed, true);
  assert.equal(info.freezeDate, '2026-12-18');

  // يومين فايتين ورا بعض: السلسلة بتقف عند آخر نشاط
  const broken = computeStreak(list, '2026-12-23');
  assert.equal(broken.current, 0);
  assert.equal(broken.atRisk, false);
});

test('freeze does not save a short streak', () => {
  const list = [s('a', '2026-12-19'), s('b', '2026-12-21')];
  const info = computeStreak(list, '2026-12-21');
  assert.equal(info.current, 1);
  assert.equal(info.freezeUsed, false);
});

test('empty and future-only activity give zero', () => {
  assert.equal(computeStreak([], '2026-12-21').current, 0);
  assert.equal(computeStreak([s('a', '2026-12-25')], '2026-12-21').current, 0);
  assert.match(streakMessage(computeStreak([], '2026-12-21'), true), /ابدأ سلسلتك/);
});
