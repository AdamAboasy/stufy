import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clampDailyHours, formatHours, hoursHint, STUDY_HOUR_OPTIONS, DEFAULT_DAILY_HOURS } from '../src/lib/studyHours.ts';

test('clampDailyHours keeps values sane', () => {
  assert.equal(clampDailyHours(2), 2);
  assert.equal(clampDailyHours('3'), 3);
  assert.equal(clampDailyHours(0), 0.5);
  assert.equal(clampDailyHours(99), 12);
  assert.equal(clampDailyHours(2.3), 2.5);
  assert.equal(clampDailyHours(undefined), DEFAULT_DAILY_HOURS);
  assert.equal(clampDailyHours(NaN), DEFAULT_DAILY_HOURS);
});

test('labels and hints exist for every option', () => {
  for (const h of STUDY_HOUR_OPTIONS) {
    assert.ok(formatHours(h, true).length > 0);
    assert.ok(hoursHint(h, true).length > 10);
    assert.ok(hoursHint(h, false).length > 10);
  }
  assert.equal(formatHours(2, true), 'ساعتين');
  assert.equal(formatHours(1.5, true), 'ساعة ونص');
});
