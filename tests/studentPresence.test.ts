import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PRESENCE_FRESH_MINUTES,
  currentSlot,
  formatAgeMinutes,
  isPresenceFresh,
  minutesOfDay,
  nextSlot,
  presenceAgeMinutes,
  presenceLabel,
  slotProgressPercent
} from '../src/lib/studentPresence.ts';

const slot = (id: string, scheduledTime: string, durationMinutes = 60, isCompleted = false) => ({
  id,
  title: id,
  titleAr: id,
  subject: 'Math',
  scheduledTime,
  durationMinutes,
  isCompleted
});

test('minutesOfDay reads 24h times and rejects junk', () => {
  assert.equal(minutesOfDay('00:00'), 0);
  assert.equal(minutesOfDay('09:30'), 570);
  assert.equal(minutesOfDay('23:59'), 1439);
  assert.equal(minutesOfDay('7:05'), 425);
  assert.equal(minutesOfDay('24:00'), null);
  assert.equal(minutesOfDay('12:60'), null);
  assert.equal(minutesOfDay(''), null);
  assert.equal(minutesOfDay(undefined), null);
});

test('presence age counts minutes and never goes negative', () => {
  const now = new Date('2026-12-16T22:00:00Z').getTime();
  assert.equal(presenceAgeMinutes({ screen: 'home', at: '2026-12-16T21:30:00Z' }, now), 30);
  assert.equal(presenceAgeMinutes({ screen: 'home', at: '2026-12-16T22:05:00Z' }, now), 0);
  assert.equal(presenceAgeMinutes(null, now), null);
  assert.equal(presenceAgeMinutes({ screen: 'home', at: 'not-a-date' }, now), null);
});

test('freshness flips exactly at the freshness window', () => {
  const now = new Date('2026-12-16T22:00:00Z').getTime();
  const at = (minutesAgo: number) => new Date(now - minutesAgo * 60000).toISOString();
  assert.equal(isPresenceFresh({ screen: 'home', at: at(PRESENCE_FRESH_MINUTES - 1) }, now), true);
  assert.equal(isPresenceFresh({ screen: 'home', at: at(PRESENCE_FRESH_MINUTES) }, now), false);
  assert.equal(isPresenceFresh(null, now), false);
});

test('every student tab has an Arabic and English label', () => {
  const screens = ['home', 'plan', 'curriculum', 'questions', 'exam', 'settings', 'devices'] as const;
  for (const screen of screens) {
    const ar = presenceLabel({ screen, at: new Date().toISOString() }, true);
    const en = presenceLabel({ screen, at: new Date().toISOString() }, false);
    assert.ok(ar.length > 0, `${screen} has no Arabic label`);
    assert.ok(en.length > 0, `${screen} has no English label`);
    assert.notEqual(ar, 'مش معروف');
    assert.notEqual(en, 'Unknown');
  }
  assert.equal(presenceLabel(null, true), 'مش معروف');
});

test('currentSlot only matches inside the scheduled window', () => {
  const slots = [slot('a', '10:00', 60), slot('b', '12:00', 30)];
  assert.equal(currentSlot(slots, 9 * 60 + 59), null);
  assert.equal(currentSlot(slots, 10 * 60)?.id, 'a');
  assert.equal(currentSlot(slots, 10 * 60 + 59)?.id, 'a');
  assert.equal(currentSlot(slots, 11 * 60), null);
  assert.equal(currentSlot(slots, 12 * 60 + 10)?.id, 'b');
});

test('nextSlot returns the earliest upcoming slot, not the current one', () => {
  const slots = [slot('late', '18:00', 60), slot('soon', '13:00', 45), slot('now', '12:00', 60)];
  assert.equal(nextSlot(slots, 12 * 60 + 5)?.id, 'soon');
  assert.equal(nextSlot(slots, 23 * 60), null);
});

test('slot progress stays between 0 and 100', () => {
  const s = slot('a', '10:00', 60);
  assert.equal(slotProgressPercent(s, 10 * 60), 0);
  assert.equal(slotProgressPercent(s, 10 * 60 + 30), 50);
  assert.equal(slotProgressPercent(s, 12 * 60), 100);
  assert.equal(slotProgressPercent(slot('z', '10:00', 0), 11 * 60), 0);
});

test('age formatting uses the right unit and Arabic plural', () => {
  assert.equal(formatAgeMinutes(0, true), 'دلوقتي');
  assert.equal(formatAgeMinutes(1, true), 'منذ دقيقة');
  assert.equal(formatAgeMinutes(7, true), 'منذ 7 دقايق');
  assert.equal(formatAgeMinutes(45, true), 'منذ 45 دقيقة');
  assert.equal(formatAgeMinutes(125, true), 'منذ ساعتين');
  assert.equal(formatAgeMinutes(125, false), '2 h ago');
  assert.equal(formatAgeMinutes(3000, false), '2 d ago');
});
