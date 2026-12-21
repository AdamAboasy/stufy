import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BEHIND_MIN_OVERDUE,
  STOPPED_HIGH_STUDY_DAYS,
  STOPPED_WARN_STUDY_DAYS,
  computeEarlyWarning,
  earlyWarningAudience,
  earlyWarningMessage
} from '../src/lib/earlyWarning.ts';
import type { StudySession } from '../src/types/index.ts';

// 2026-12-20 is a Sunday; 19 Sat, 18 Fri, 17 Thu, 16 Wed, 15 Tue, 14 Mon, 13 Sun.
const TODAY = '2026-12-20';

let seq = 0;
const s = (date: string, done = false, extra: Partial<StudySession> = {}): StudySession => ({
  id: `s${seq++}`,
  dayIndex: 0,
  date,
  chapterTitle: 'Chapter',
  chapterTitleAr: 'الباب',
  pageFrom: 1,
  pageTo: 2,
  durationMinutes: 40,
  kind: 'study',
  roundNumber: 0,
  title: `Session ${date}`,
  titleAr: `جلسة ${date}`,
  isCompleted: done,
  ...(done ? { completedAt: date } : {}),
  ...extra
});

test('thresholds: stopped warns at 3 study days and turns high at 7', () => {
  assert.equal(STOPPED_WARN_STUDY_DAYS, 3);
  assert.equal(STOPPED_HIGH_STUDY_DAYS, 7);
  assert.equal(BEHIND_MIN_OVERDUE, 3);
});

test('empty, missing, or plan-less input is ok with no plan', () => {
  for (const sessions of [[], null, undefined]) {
    const w = computeEarlyWarning({ sessions, today: TODAY });
    assert.equal(w.status, 'ok');
    assert.equal(w.severity, 'none');
    assert.equal(w.hasPlan, false);
  }
});

test('a new student whose plan starts today or tomorrow is not warned', () => {
  const startsToday = computeEarlyWarning({
    sessions: [s(TODAY), s('2026-12-21')],
    today: TODAY,
    daysOff: [],
    planStartDate: TODAY
  });
  assert.equal(startsToday.status, 'ok');
  assert.equal(startsToday.neverStarted, true);
  assert.equal(startsToday.studyDaysSinceActivity, 1);

  const startsTomorrow = computeEarlyWarning({
    sessions: [s('2026-12-21'), s('2026-12-22')],
    today: TODAY,
    daysOff: [],
    planStartDate: '2026-12-21'
  });
  assert.equal(startsTomorrow.status, 'ok');
  assert.equal(startsTomorrow.studyDaysSinceActivity, 0);
});

test('active today or yesterday is ok', () => {
  const today = computeEarlyWarning({
    sessions: [s(TODAY, true), s('2026-12-21')],
    today: TODAY,
    daysOff: []
  });
  assert.equal(today.status, 'ok');
  assert.equal(today.studyDaysSinceActivity, 0);
  assert.equal(today.lastActiveDate, TODAY);

  const yesterday = computeEarlyWarning({
    sessions: [s('2026-12-19', true), s(TODAY), s('2026-12-21')],
    today: TODAY,
    daysOff: []
  });
  assert.equal(yesterday.status, 'ok');
  assert.equal(yesterday.studyDaysSinceActivity, 1);
});

test('exactly 2 study days since activity is still ok', () => {
  const w = computeEarlyWarning({
    sessions: [s('2026-12-18', true), s('2026-12-19'), s(TODAY), s('2026-12-21')],
    today: TODAY,
    daysOff: []
  });
  assert.equal(w.studyDaysSinceActivity, 2);
  assert.equal(w.status, 'ok');
  assert.equal(w.isStopped, false);
});

test('exactly 3 study days since activity warns as stopped', () => {
  const w = computeEarlyWarning({
    sessions: [s('2026-12-17', true), s('2026-12-18'), s('2026-12-19'), s(TODAY)],
    today: TODAY,
    daysOff: []
  });
  assert.equal(w.studyDaysSinceActivity, 3);
  assert.equal(w.status, 'stopped');
  assert.equal(w.severity, 'warn');
  assert.equal(w.lastActiveDate, '2026-12-17');
});

test('7 study days since activity is high severity', () => {
  const sessions = [s('2026-12-13', true)];
  for (const d of ['14', '15', '16', '17', '18', '19', '20']) sessions.push(s(`2026-12-${d}`));
  const w = computeEarlyWarning({ sessions, today: TODAY, daysOff: [] });
  assert.equal(w.studyDaysSinceActivity, 7);
  assert.equal(w.status, 'stopped');
  assert.equal(w.severity, 'high');
});

test('rest days do not count toward the stop', () => {
  // Last active Thu 17th; Fri+Sat are rest days, today is Sun: only 1 study day.
  const w = computeEarlyWarning({
    sessions: [s('2026-12-17', true), s(TODAY), s('2026-12-21')],
    today: TODAY,
    daysOff: [5, 6]
  });
  assert.equal(w.studyDaysSinceActivity, 1);
  assert.equal(w.status, 'ok');
});

test('a stop spanning rest days counts study days only', () => {
  // Last active Tue 15th, Fri+Sat rest: Wed, Thu, Sun = 3 study days.
  const w = computeEarlyWarning({
    sessions: [s('2026-12-15', true), s('2026-12-16'), s('2026-12-17'), s(TODAY)],
    today: TODAY,
    daysOff: [5, 6]
  });
  assert.equal(w.studyDaysSinceActivity, 3);
  assert.equal(w.status, 'stopped');
});

test('today being a rest day does not add a study day', () => {
  // Last active Thu 17th, today Sun is the rest day: Fri+Sat = 2.
  const w = computeEarlyWarning({
    sessions: [s('2026-12-17', true), s('2026-12-18'), s('2026-12-19'), s('2026-12-21')],
    today: TODAY,
    daysOff: [0]
  });
  assert.equal(w.studyDaysSinceActivity, 2);
  assert.equal(w.status, 'ok');
});

test('unknown rest days are inferred from scheduled days', () => {
  // No sessions Fri/Sat, so they read as rest even without daysOff.
  const w = computeEarlyWarning({
    sessions: [s('2026-12-17', true), s(TODAY), s('2026-12-21')],
    today: TODAY
  });
  assert.equal(w.studyDaysSinceActivity, 1);
  assert.equal(w.status, 'ok');
});

test('never started 3+ study days into the plan warns as stopped', () => {
  const w = computeEarlyWarning({
    sessions: [s('2026-12-17'), s('2026-12-18'), s('2026-12-19'), s(TODAY)],
    today: TODAY,
    daysOff: [],
    planStartDate: '2026-12-17'
  });
  assert.equal(w.neverStarted, true);
  assert.equal(w.lastActiveDate, null);
  assert.equal(w.studyDaysSinceActivity, 4);
  assert.equal(w.status, 'stopped');
});

test('a quiz result counts as study activity', () => {
  const w = computeEarlyWarning({
    sessions: [s('2026-12-14', true), s('2026-12-15'), s('2026-12-16'), s(TODAY)],
    today: TODAY,
    daysOff: [],
    activityDates: ['2026-12-19T10:00:00.000Z']
  });
  assert.equal(w.lastActiveDate, '2026-12-19');
  assert.equal(w.studyDaysSinceActivity, 1);
  assert.equal(w.status, 'ok');
});

test('behind needs at least 3 overdue and 20% of what was due', () => {
  const due = (done: number, overdue: number): StudySession[] => {
    const out: StudySession[] = [];
    for (let i = 0; i < done; i++) out.push(s('2026-12-19', true));
    for (let i = 0; i < overdue; i++) out.push(s('2026-12-19'));
    out.push(s(TODAY));
    return out;
  };
  // 2 overdue: the existing overdue banner covers it, no early warning.
  assert.equal(computeEarlyWarning({ sessions: due(0, 2), today: TODAY, daysOff: [] }).isBehind, false);
  // 3 overdue but only 15% of 20 due: not behind.
  const small = computeEarlyWarning({ sessions: due(17, 3), today: TODAY, daysOff: [] });
  assert.equal(small.behindPercent, 15);
  assert.equal(small.isBehind, false);
  assert.equal(small.status, 'ok');
  // 3 overdue of 10 due = 30%: behind, warn severity (active yesterday).
  const behind = computeEarlyWarning({ sessions: due(7, 3), today: TODAY, daysOff: [] });
  assert.equal(behind.overdueSessions, 3);
  assert.equal(behind.dueSessions, 10);
  assert.equal(behind.behindPercent, 30);
  assert.equal(behind.status, 'behind');
  assert.equal(behind.severity, 'warn');
});

test('half of what was due overdue is high severity', () => {
  const sessions = [s('2026-12-19', true), s('2026-12-19', true)];
  for (let i = 0; i < 3; i++) sessions.push(s('2026-12-19'));
  sessions.push(s(TODAY));
  const w = computeEarlyWarning({ sessions, today: TODAY, daysOff: [] });
  assert.equal(w.behindPercent, 60);
  assert.equal(w.status, 'behind');
  assert.equal(w.severity, 'high');
});

test('stopped and behind together report stopped first and keep both flags', () => {
  const sessions = [s('2026-12-14', true)];
  for (const d of ['15', '16', '17', '18', '19']) sessions.push(s(`2026-12-${d}`));
  sessions.push(s(TODAY));
  const w = computeEarlyWarning({ sessions, today: TODAY, daysOff: [] });
  assert.equal(w.isStopped, true);
  assert.equal(w.isBehind, true);
  assert.equal(w.status, 'stopped');
});

test('a completed plan never warns, however long ago it finished', () => {
  const w = computeEarlyWarning({
    sessions: [s('2026-11-01', true), s('2026-11-02', true)],
    today: TODAY,
    daysOff: []
  });
  assert.equal(w.planCompleted, true);
  assert.equal(w.status, 'ok');
  assert.equal(w.severity, 'none');
  assert.equal(w.nextStep, null);
});

test('next step is the smallest session today, else smallest overdue, else upcoming', () => {
  const w = computeEarlyWarning({
    sessions: [
      s('2026-12-17', true),
      s('2026-12-18', false, { durationMinutes: 20, titleAr: 'متأجلة صغيرة' }),
      s(TODAY, false, { durationMinutes: 60, titleAr: 'طويلة' }),
      s(TODAY, false, { durationMinutes: 25, titleAr: 'قصيرة' })
    ],
    today: TODAY,
    daysOff: []
  });
  assert.equal(w.nextStep?.titleAr, 'قصيرة');
  assert.equal(w.nextStep?.kind, 'today');

  const overdueOnly = computeEarlyWarning({
    sessions: [s('2026-12-17', true), s('2026-12-18', false, { durationMinutes: 30 }), s('2026-12-21')],
    today: TODAY,
    daysOff: []
  });
  assert.equal(overdueOnly.nextStep?.kind, 'overdue');
  assert.equal(overdueOnly.nextStep?.date, '2026-12-18');
});

test('invalid dates are ignored instead of crashing or warning', () => {
  assert.equal(computeEarlyWarning({ sessions: [s(TODAY)], today: 'not-a-date' }).status, 'ok');
  assert.equal(computeEarlyWarning({ sessions: [s(TODAY)], today: '2026-02-30' }).hasPlan, false);

  const w = computeEarlyWarning({
    sessions: [
      s('garbage', true),
      s('2026-12-19', true, { completedAt: 'garbage' }),
      s(TODAY),
      s('2026-13-01')
    ],
    today: TODAY,
    daysOff: [],
    planStartDate: 'garbage',
    activityDates: ['garbage', null, undefined, '2027-01-01T00:00:00Z']
  });
  // completedAt garbage falls back to the session date; future activity is ignored.
  assert.equal(w.lastActiveDate, '2026-12-19');
  assert.equal(w.status, 'ok');
});

test('audience follows the plan: guardian only when parent reports are included', () => {
  const now = new Date('2026-12-20T10:00:00Z').getTime();
  const future = '2027-06-01T00:00:00Z';
  assert.equal(earlyWarningAudience({ subscriptionPlan: 'Elite', subscriptionExpiryDate: future }, now), 'guardian');
  assert.equal(earlyWarningAudience({ subscriptionPlan: 'Elite VIP', subscriptionExpiryDate: future }, now), 'guardian');
  assert.equal(earlyWarningAudience({ subscriptionPlan: 'Pro', subscriptionExpiryDate: future }, now), 'student');
  assert.equal(earlyWarningAudience({ subscriptionPlan: 'Basic', subscriptionExpiryDate: future }, now), 'student');
  assert.equal(earlyWarningAudience({ subscriptionPlan: 'Free' }, now), 'student');
  // باقة ولي أمر منتهية بترجع للطالب نفسه زي باقي حدود الباقة
  assert.equal(
    earlyWarningAudience({ subscriptionPlan: 'Elite', subscriptionExpiryDate: '2026-12-01T00:00:00Z' }, now),
    'student'
  );
  assert.equal(earlyWarningAudience(null, now), 'student');
});

test('guardian and student messages carry the numbers, calmly, in Egyptian Arabic', () => {
  const w = computeEarlyWarning({
    sessions: [
      s('2026-12-16', true),
      s('2026-12-17'),
      s('2026-12-18'),
      s('2026-12-19'),
      s(TODAY, false, { durationMinutes: 25, titleAr: 'النحو، الدرس الأول' })
    ],
    today: TODAY,
    daysOff: []
  });
  assert.equal(w.status, 'stopped');

  const guardian = earlyWarningMessage(w, 'guardian', true, 'آدم');
  assert.match(guardian, /آدم/);
  assert.match(guardian, /4 أيام مذاكرة/);
  assert.match(guardian, /النحو، الدرس الأول/);
  assert.match(guardian, /25 دقيقة/);

  const student = earlyWarningMessage(w, 'student', true);
  assert.match(student, /آخر مذاكرة سجلتها/);
  assert.match(student, /النحو، الدرس الأول/);
  assert.doesNotMatch(student, /ملاحظة هادية عن/);
});

test('ok and completed messages do not sound like warnings', () => {
  const ok = computeEarlyWarning({ sessions: [s(TODAY, true), s('2026-12-21')], today: TODAY, daysOff: [] });
  assert.match(earlyWarningMessage(ok, 'guardian', true, 'آدم'), /ماشية على الخطة/);
  assert.match(earlyWarningMessage(ok, 'student', true), /ماشي على خطتك/);

  const done = computeEarlyWarning({ sessions: [s('2026-12-01', true)], today: TODAY, daysOff: [] });
  assert.match(earlyWarningMessage(done, 'guardian', true), /الخطة خلصت كلها/);
});
