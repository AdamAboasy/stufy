import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideSend, localParts } from '../api/send-reminders.mjs';
import { decideReminder, isoDate, type ReminderSettings } from '../src/lib/reminders.ts';

/**
 * منطق «تذكير واحد في اليوم» مكتوب مرتين: في المتصفح للعرض، وفي الـ API للإرسال.
 * الاختبار ده بيمنعهم من الابتعاد عن بعض.
 */
const cases: { now: string; settings: ReminderSettings; hasSession: boolean }[] = [
  { now: '2026-12-15T19:05:00', settings: { enabled: true, time: '19:00', restDays: [] }, hasSession: true },
  { now: '2026-12-15T19:05:00', settings: { enabled: true, time: '19:00', restDays: [], lastSentOn: '2026-12-15' }, hasSession: true },
  { now: '2026-12-15T18:00:00', settings: { enabled: true, time: '19:00', restDays: [] }, hasSession: true },
  { now: '2026-12-15T23:30:00', settings: { enabled: true, time: '19:00', restDays: [] }, hasSession: true },
  { now: '2026-12-18T19:05:00', settings: { enabled: true, time: '19:00', restDays: [5] }, hasSession: true },
  { now: '2026-12-15T19:05:00', settings: { enabled: true, time: '19:00', restDays: [] }, hasSession: false },
  { now: '2026-12-15T19:05:00', settings: { enabled: false, time: '19:00', restDays: [] }, hasSession: true }
];

test('the API and the client decide the same thing on the same inputs', () => {
  for (const c of cases) {
    const now = new Date(c.now);
    const client = decideReminder({ settings: c.settings, now, hasSession: c.hasSession });
    const api = decideSend({
      enabled: c.settings.enabled,
      time: c.settings.time,
      restDays: c.settings.restDays,
      lastSentOn: c.settings.lastSentOn,
      iso: isoDate(now),
      minutes: now.getHours() * 60 + now.getMinutes(),
      weekday: now.getDay(),
      hasSession: c.hasSession
    });
    assert.equal(api.send, client.send, `${c.now} ${JSON.stringify(c.settings)}`);
    assert.equal(api.reason, client.reason, `${c.now} ${JSON.stringify(c.settings)}`);
  }
});

test('local parts use the student timezone, not the server one', () => {
  const utcEvening = new Date('2026-12-15T17:30:00Z');
  const cairo = localParts(utcEvening, 'Africa/Cairo');
  assert.equal(cairo.iso, '2026-12-15');
  assert.equal(cairo.minutes, 19 * 60 + 30);
  const tokyo = localParts(utcEvening, 'Asia/Tokyo');
  assert.equal(tokyo.iso, '2026-12-16');
});

test('the window is three hours, and past it nothing is sent', () => {
  const base = { enabled: true, time: '19:00', restDays: [], lastSentOn: '', hasSession: true, iso: '2026-12-15', weekday: 2 };
  assert.equal(decideSend({ ...base, minutes: 19 * 60 }).send, true);
  assert.equal(decideSend({ ...base, minutes: 22 * 60 }).send, true);
  assert.equal(decideSend({ ...base, minutes: 22 * 60 + 1 }).send, false);
});
