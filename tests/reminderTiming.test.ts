import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MIN_TIMED_DAYS,
  analyzeReminderTiming,
  minuteToTime,
  timingSignature
} from '../src/lib/reminderTiming.ts';

/** النهاردة في الاختبارات: الاتنين 2026-12-21 الظهر بتوقيت القاهرة (UTC+2) */
const NOW = new Date('2026-12-21T10:00:00Z');

/** طابع إتمام بساعة القاهرة في يوم شتوي (UTC+2) */
const at = (date: string, hour: number, minute = 0): { completedAt: string } => {
  const [y, m, d] = date.split('-').map(Number);
  return { completedAt: new Date(Date.UTC(y, m - 1, d, hour - 2, minute)).toISOString() };
};

const days = (dates: string[], hour: number, minute = 0) => dates.map(d => at(d, hour, minute));

// أيام مش جمعة في آخر أسابيع قبل 2026-12-21
const EVENING_DAYS = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-19', '2026-12-20'];

test('ready: evening habit suggests a reminder before the usual finish window', () => {
  const timing = analyzeReminderTiming({
    completions: days(EVENING_DAYS, 19, 30),
    restDays: [5],
    currentTime: '19:00',
    now: NOW
  });
  assert.equal(timing.status, 'ready');
  assert.equal(timing.timedDays, 6);
  assert.equal(timing.windowStart, 18 * 60 + 30);
  assert.equal(timing.windowEnd, 20 * 60 + 30);
  assert.equal(timing.windowDays, 6);
  assert.equal(timing.windowShare, 1);
  assert.equal(timing.suggestedTime, '17:45');
  assert.equal(timing.clamped, false);
  assert.equal(timing.confidence, 'low');
  assert.equal(timing.diffMinutes, -75);
  assert.equal(timing.verdict, 'earlier');
});

test('insufficient: date-only session completions count days, never invent an hour', () => {
  const timing = analyzeReminderTiming({
    completions: EVENING_DAYS.concat('2026-12-13', '2026-12-12').map(d => ({ completedAt: d })),
    restDays: [5],
    currentTime: '19:00',
    now: NOW
  });
  assert.equal(timing.status, 'insufficient');
  assert.equal(timing.timedDays, 0);
  assert.equal(timing.datedDays, 8);
  assert.equal(timing.neededDays, MIN_TIMED_DAYS);
  assert.equal(timing.suggestedTime, null);
  assert.equal(timing.confidence, null);
  assert.equal(timing.verdict, 'unknown');
  assert.notEqual(timing.bestDay, null);
  assert.notEqual(timing.bestDay, 5);
});

test('insufficient: a few timed days report exactly how many are still needed', () => {
  const timing = analyzeReminderTiming({
    completions: days(EVENING_DAYS.slice(0, 3), 18),
    now: NOW
  });
  assert.equal(timing.status, 'insufficient');
  assert.equal(timing.timedDays, 3);
  assert.equal(timing.neededDays, 2);
});

test('rest days stay out of the hour math and the best day', () => {
  const fridays = ['2026-12-04', '2026-12-11', '2026-12-18'];
  const timing = analyzeReminderTiming({
    completions: [...days(fridays, 10), ...days(EVENING_DAYS, 19, 30)],
    restDays: [5],
    currentTime: '19:00',
    now: NOW
  });
  assert.equal(timing.restDayStamps, 3);
  assert.equal(timing.timedDays, 6);
  assert.equal(timing.suggestedTime, '17:45');
  assert.notEqual(timing.bestDay, 5);
});

test('one vote per day: a quiz-heavy morning cannot outvote five evenings', () => {
  const morningBurst = Array.from({ length: 10 }, () => at('2026-12-14', 9));
  const timing = analyzeReminderTiming({
    completions: [...morningBurst, ...days(EVENING_DAYS.slice(1), 19, 30)],
    now: NOW
  });
  assert.equal(timing.timedDays, 6);
  assert.equal(timing.windowStart, 18 * 60 + 30);
  assert.equal(timing.windowDays, 5);
});

test('confidence is honest: steady long history is high, spread-out is low', () => {
  const many: string[] = [];
  for (let i = 1; i <= 20; i++) {
    const d = new Date(Date.UTC(2026, 11, 21 - i));
    if (d.getUTCDay() !== 5) many.push(d.toISOString().slice(0, 10));
  }
  const steady = analyzeReminderTiming({ completions: days(many, 20), now: NOW });
  assert.ok(steady.timedDays >= 14);
  assert.equal(steady.confidence, 'high');

  const spread = analyzeReminderTiming({
    completions: [
      at('2026-12-14', 7), at('2026-12-15', 11), at('2026-12-16', 15),
      at('2026-12-17', 19), at('2026-12-19', 22)
    ],
    now: NOW
  });
  assert.equal(spread.status, 'ready');
  assert.equal(spread.confidence, 'low');
  assert.ok(spread.windowShare < 0.6);
});

test('comparison with the current setting: matches, later, and invalid current', () => {
  const completions = days(EVENING_DAYS, 19, 30);
  const matches = analyzeReminderTiming({ completions, currentTime: '18:00', now: NOW });
  assert.equal(matches.verdict, 'matches');
  assert.equal(matches.diffMinutes, -15);

  const later = analyzeReminderTiming({ completions, currentTime: '07:00', now: NOW });
  assert.equal(later.verdict, 'later');
  assert.equal(later.diffMinutes, 645);

  const invalid = analyzeReminderTiming({ completions, currentTime: '25:99', now: NOW });
  assert.equal(invalid.currentTime, null);
  assert.equal(invalid.diffMinutes, null);
  assert.equal(invalid.verdict, 'unknown');
  assert.equal(invalid.suggestedTime, '17:45');
});

test('Cairo time: winter and summer stamps land on the same local hour', () => {
  // شتا: 17:30Z = 19:30 قاهرة. صيف (توقيت صيفي): 16:30Z = 19:30 قاهرة
  const winter = analyzeReminderTiming({
    completions: EVENING_DAYS.map(d => ({ completedAt: `${d}T17:30:00Z` })),
    now: NOW
  });
  assert.equal(winter.suggestedTime, '17:45');

  const summerDays = ['2026-07-13', '2026-07-14', '2026-07-15', '2026-07-16', '2026-07-18', '2026-07-19'];
  const summer = analyzeReminderTiming({
    completions: summerDays.map(d => ({ completedAt: `${d}T16:30:00Z` })),
    now: new Date('2026-07-20T09:00:00Z')
  });
  assert.equal(summer.suggestedTime, '17:45');
});

test('Cairo date boundary: a late UTC stamp belongs to the next Cairo day', () => {
  // الخميس 2026-12-17 الساعة 22:30Z هي الجمعة 00:30 في القاهرة،
  // والجمعة يوم راحة فبتتشال من حساب الساعة
  const timing = analyzeReminderTiming({
    completions: [...days(EVENING_DAYS, 19, 30), { completedAt: '2026-12-17T22:30:00Z' }],
    restDays: [5],
    now: NOW
  });
  assert.equal(timing.restDayStamps, 1);
  assert.equal(timing.timedDays, 6);
});

test('future, stale and garbage stamps are ignored, not guessed', () => {
  const timing = analyzeReminderTiming({
    completions: [
      ...days(EVENING_DAYS.slice(0, 3), 19, 30),
      at('2026-12-25', 19, 30),
      at('2026-09-01', 19, 30),
      { completedAt: 'مش تاريخ' },
      { completedAt: '2026-02-30' },
      { completedAt: null },
      { completedAt: Number.NaN },
      null as never,
      {} as never
    ],
    now: NOW
  });
  assert.equal(timing.status, 'insufficient');
  assert.equal(timing.timedDays, 3);
  assert.equal(timing.datedDays, 3);
});

test('suggestion is clamped to waking hours and says so', () => {
  const timing = analyzeReminderTiming({
    completions: days(EVENING_DAYS, 5, 30),
    now: NOW
  });
  assert.equal(timing.status, 'ready');
  assert.equal(timing.suggestedTime, '05:00');
  assert.equal(timing.clamped, true);
});

test('signature changes when the suggestion changes, so dismissal can expire', () => {
  const evening = analyzeReminderTiming({ completions: days(EVENING_DAYS, 19, 30), now: NOW });
  const morning = analyzeReminderTiming({ completions: days(EVENING_DAYS, 9), now: NOW });
  const empty = analyzeReminderTiming({ completions: [], now: NOW });
  assert.notEqual(timingSignature(evening), timingSignature(morning));
  assert.equal(timingSignature(empty), 'insufficient');
  assert.equal(minuteToTime(17 * 60 + 45), '17:45');
});

test('settings UI wires the suggestion through the existing save path, scores never read', () => {
  const ui = readFileSync(new URL('../src/components/student/ReminderSettings.tsx', import.meta.url), 'utf8');
  assert.match(ui, /analyzeReminderTiming/);
  assert.match(ui, /persist\(\{ time: timing\.suggestedTime \}\)/);
  assert.match(ui, /ssp_reminder_timing_dismissed/);
  assert.match(ui, /student\.quizResults \|\| \[\]\)\.map\(r => \(\{ completedAt: r\.at \}\)\)/);
  assert.doesNotMatch(ui, /r\.correct|r\.total|\.score/);
  assert.doesNotMatch(ui, /—/);
});

test('session completion moments count as timed days, legacy dates stay dated only', () => {
  const timed = analyzeReminderTiming({
    completions: EVENING_DAYS.map(d => ({
      completedAt: d,
      completedAtTime: `${d}T17:30:00.000Z`
    })),
    restDays: [5],
    now: NOW
  });
  assert.equal(timed.status, 'ready');
  assert.equal(timed.timedDays, 6);
  assert.equal(timed.suggestedTime, '17:45');
  const ui = readFileSync(new URL('../src/components/student/ReminderSettings.tsx', import.meta.url), 'utf8');
  assert.match(ui, /completedAtTime: s\.completedAtTime/);
});
