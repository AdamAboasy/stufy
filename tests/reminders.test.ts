import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_REMINDER, REMINDER_WINDOW_MINUTES, decideReminder, isoDate, isValidReminderTime,
  nextReminderAt, reminderBody, type ReminderSettings
} from '../src/lib/reminders.ts';

const at = (iso: string) => new Date(iso);
const on = (patch: Partial<ReminderSettings> = {}): ReminderSettings => ({ ...DEFAULT_REMINDER, enabled: true, time: '19:00', ...patch });

test('a reminder is off until the student turns it on', () => {
  assert.equal(decideReminder({ settings: DEFAULT_REMINDER, now: at('2026-12-15T19:05:00'), hasSession: true }).reason, 'off');
});

test('one reminder a day: a second run on the same day sends nothing', () => {
  const now = at('2026-12-15T19:05:00');
  const first = decideReminder({ settings: on(), now, hasSession: true });
  assert.equal(first.send, true);
  const second = decideReminder({ settings: on({ lastSentOn: isoDate(now) }), now, hasSession: true });
  assert.equal(second.send, false);
  assert.equal(second.reason, 'already-sent');
});

test('no reminder before the chosen time', () => {
  const d = decideReminder({ settings: on(), now: at('2026-12-15T18:59:00'), hasSession: true });
  assert.deepEqual(d, { send: false, reason: 'too-early' });
});

test('a missed time is skipped, never sent late and never caught up', () => {
  const settings = on();
  const late = new Date(at('2026-12-15T19:00:00').getTime() + (REMINDER_WINDOW_MINUTES + 1) * 60_000);
  assert.deepEqual(decideReminder({ settings, now: late, hasSession: true }), { send: false, reason: 'missed-window' });
  // ولا حتى ببعت واحد بدل اللي فات في نفس اليوم
  const evening = at('2026-12-15T23:30:00');
  assert.equal(decideReminder({ settings, now: evening, hasSession: true }).send, false);
});

test('no reminder on a rest day, even at the right time', () => {
  const now = at('2026-12-18T19:05:00'); // جمعة
  assert.equal(now.getDay(), 5);
  const d = decideReminder({ settings: on({ restDays: [5] }), now, hasSession: true });
  assert.deepEqual(d, { send: false, reason: 'rest-day' });
});

test('no reminder when today has no session', () => {
  const d = decideReminder({ settings: on(), now: at('2026-12-15T19:05:00'), hasSession: false });
  assert.deepEqual(d, { send: false, reason: 'no-session' });
});

test('a bad time string never schedules anything', () => {
  assert.equal(isValidReminderTime('25:00'), false);
  assert.equal(isValidReminderTime('7:5'), false);
  assert.equal(isValidReminderTime('07:05'), true);
  assert.equal(decideReminder({ settings: on({ time: '99:99' }), now: at('2026-12-15T19:05:00'), hasSession: true }).reason, 'off');
});

test('the next reminder skips rest days and lands on the chosen time', () => {
  const now = at('2026-12-18T20:00:00'); // جمعة بعد الوقت
  const next = nextReminderAt(on({ restDays: [5] }), now)!;
  assert.equal(next.getDay(), 6);
  assert.equal(next.getHours(), 19);
  assert.equal(next.getMinutes(), 0);
});

test('the notification says today\'s session, in the student\'s language', () => {
  assert.equal(reminderBody('اللغة العربية، القراءة العربية', true), 'النهاردة: اللغة العربية، القراءة العربية');
  assert.equal(reminderBody('Arabic reading', false), 'Today: Arabic reading');
});
