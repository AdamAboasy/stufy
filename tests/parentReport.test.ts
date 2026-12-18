import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PERIOD_DAYS,
  addDays,
  buildPeriodReport,
  daysIn,
  formatMinutes,
  periodRange,
  planSnapshot,
  subjectOf
} from '../src/lib/parentReport.ts';
import type { GeneratedPlan, Student, StudySession } from '../src/types/index.ts';

const TODAY = '2026-12-18';

const session = (over: Partial<StudySession>): StudySession => ({
  id: 's1',
  dayIndex: 0,
  date: TODAY,
  chapterTitle: 'Chapter',
  chapterTitleAr: 'باب',
  pageFrom: 0,
  pageTo: 0,
  durationMinutes: 60,
  kind: 'study',
  roundNumber: 0,
  title: 'Title',
  titleAr: 'عنوان',
  isCompleted: false,
  ...over
});

const studentWith = (sessions: StudySession[], extra: Partial<Student> = {}): Student =>
  ({
    id: 'stu1',
    generatedPlan: { sessions, examDate: addDays(TODAY, 30) } as GeneratedPlan,
    quizResults: [],
    ...extra
  } as Student);

/* ---------------- ranges ---------------- */

test('periods end today and cover the documented number of days', () => {
  assert.deepEqual(periodRange('day', TODAY), { from: TODAY, to: TODAY });
  assert.deepEqual(periodRange('week', TODAY), { from: addDays(TODAY, -6), to: TODAY });
  assert.deepEqual(periodRange('month', TODAY), { from: addDays(TODAY, -29), to: TODAY });
  assert.equal(daysIn(periodRange('week', TODAY).from, TODAY).length, PERIOD_DAYS.week);
  assert.equal(daysIn(periodRange('month', TODAY).from, TODAY).length, PERIOD_DAYS.month);
});

/* ---------------- subject attribution ---------------- */

test('a session with a subject id uses it directly', () => {
  assert.deepEqual(
    subjectOf(session({ subjectId: 'chemistry', subjectNameAr: 'الكيمياء' }), true),
    { key: 'chemistry', name: 'الكيمياء' }
  );
});

test('old plans without a subject id fall back to the title prefix the planner writes', () => {
  assert.deepEqual(
    subjectOf(session({ titleAr: 'الكيمياء، الباب الأول: الذرة (ص ١٢)', title: 'Chemistry — Chapter 1' }), true),
    { key: 'name:الكيمياء', name: 'الكيمياء' }
  );
  assert.deepEqual(
    subjectOf(session({ title: 'Chemistry — Chapter 1: The atom', titleAr: 'الكيمياء، الباب الأول' }), false),
    { key: 'name:Chemistry', name: 'Chemistry' }
  );
});

test('a session whose title carries no subject is bucketed, not guessed', () => {
  const out = subjectOf(session({ title: 'Full mock exam — all subjects', titleAr: 'امتحان تجريبي شامل' }), true);
  assert.equal(out.key, 'other');
  assert.equal(out.name, 'من غير مادة');
});

/* ---------------- the numbers ---------------- */

test('only completed sessions count as study time', () => {
  const report = buildPeriodReport(
    studentWith([
      session({ id: 'a', date: TODAY, isCompleted: true, durationMinutes: 45 }),
      session({ id: 'b', date: TODAY, isCompleted: false, durationMinutes: 60 })
    ]),
    'day',
    TODAY,
    true
  );
  assert.equal(report.minutes, 45);
  assert.equal(report.sessions, 2);
  assert.equal(report.done, 1);
  assert.equal(report.activeDays, 1);
  assert.equal(report.missed, 0, 'a session dated today is not missed yet');
});

test('a past session left undone counts as missed, and it stays out of the time', () => {
  const report = buildPeriodReport(
    studentWith([
      session({ id: 'a', date: addDays(TODAY, -2), isCompleted: false }),
      session({ id: 'b', date: addDays(TODAY, -1), isCompleted: true, durationMinutes: 30 })
    ]),
    'week',
    TODAY,
    true
  );
  assert.equal(report.missed, 1);
  assert.equal(report.minutes, 30);
  assert.equal(report.done, 1);
  assert.equal(report.sessions, 2);
});

test('sessions outside the window are ignored entirely', () => {
  const report = buildPeriodReport(
    studentWith([
      session({ id: 'old', date: addDays(TODAY, -40), isCompleted: true }),
      session({ id: 'new', date: TODAY, isCompleted: true })
    ]),
    'week',
    TODAY,
    true
  );
  assert.equal(report.sessions, 1);
  assert.equal(report.minutes, 60);
});

test('every day of the period appears, including empty ones', () => {
  const report = buildPeriodReport(
    studentWith([session({ date: TODAY, isCompleted: true })]),
    'week',
    TODAY,
    true
  );
  assert.equal(report.byDay.length, 7);
  assert.equal(report.byDay[report.byDay.length - 1].date, TODAY);
  assert.equal(report.byDay[0].minutes, 0);
  assert.equal(report.activeDays, 1);
});

test('the subject breakdown is sorted by time and sums the same minutes', () => {
  const report = buildPeriodReport(
    studentWith([
      session({ id: 'a', date: TODAY, isCompleted: true, durationMinutes: 30, subjectId: 'math', subjectNameAr: 'الرياضيات' }),
      session({ id: 'b', date: TODAY, isCompleted: true, durationMinutes: 50, subjectId: 'chemistry', subjectNameAr: 'الكيمياء' }),
      session({ id: 'c', date: TODAY, isCompleted: false, durationMinutes: 90, subjectId: 'math', subjectNameAr: 'الرياضيات' })
    ]),
    'day',
    TODAY,
    true
  );
  assert.deepEqual(report.bySubject.map(s => [s.key, s.minutes, s.done, s.sessions]), [
    ['chemistry', 50, 1, 1],
    ['math', 30, 1, 2]
  ]);
  assert.equal(report.minutes, report.bySubject.reduce((n, s) => n + s.minutes, 0));
});

test('no plan at all is an empty report, not a crash', () => {
  const report = buildPeriodReport({ id: 'x' } as Student, 'month', TODAY, true);
  assert.equal(report.sessions, 0);
  assert.equal(report.minutes, 0);
  assert.equal(report.byDay.length, 30);
  assert.deepEqual(report.bySubject, []);
  assert.equal(report.quizzes, null);
});

/* ---------------- quizzes ---------------- */

test('quiz results are summarised only when they exist, never faked as zero', () => {
  const empty = buildPeriodReport(studentWith([]), 'week', TODAY, true);
  assert.equal(empty.quizzes, null);

  const withQuizzes = buildPeriodReport(
    studentWith([], {
      quizResults: [
        { lessonId: 'l1', lessonTitle: 'A', correct: 8, total: 10, at: `${TODAY}T09:00:00.000Z` },
        { lessonId: 'l2', lessonTitle: 'B', correct: 6, total: 10, at: `${addDays(TODAY, -1)}T09:00:00.000Z` },
        { lessonId: 'l3', lessonTitle: 'C', correct: 1, total: 10, at: `${addDays(TODAY, -40)}T09:00:00.000Z` }
      ]
    }),
    'week',
    TODAY,
    true
  );
  assert.deepEqual(withQuizzes.quizzes, { count: 2, correct: 14, total: 20, percent: 70 });
});

/* ---------------- snapshot ---------------- */

test('the snapshot reads progress and streak from the student own sessions', () => {
  const snapshot = planSnapshot(
    studentWith([
      session({ id: 'a', date: TODAY, isCompleted: true }),
      session({ id: 'b', date: addDays(TODAY, -1), isCompleted: true }),
      session({ id: 'c', date: addDays(TODAY, -2), isCompleted: false }),
      session({ id: 'd', date: addDays(TODAY, 3), isCompleted: false })
    ]),
    TODAY
  );
  assert.equal(snapshot.hasPlan, true);
  assert.equal(snapshot.totalSessions, 4);
  assert.equal(snapshot.completedSessions, 2);
  assert.equal(snapshot.progressPercent, 50);
  assert.equal(snapshot.streakDays, 2);
  assert.equal(snapshot.daysToExam, 30);
});

test('no plan means an honest empty snapshot', () => {
  const snapshot = planSnapshot({ id: 'x' } as Student, TODAY);
  assert.equal(snapshot.hasPlan, false);
  assert.equal(snapshot.progressPercent, 0);
  assert.equal(snapshot.daysToExam, null);
  assert.equal(snapshot.streakDays, 0);
});

/* ---------------- display ---------------- */

test('minutes read naturally in both languages', () => {
  assert.equal(formatMinutes(0, true), '0 دقيقة');
  assert.equal(formatMinutes(20, true), '20 دقيقة');
  assert.equal(formatMinutes(60, true), 'ساعة');
  assert.equal(formatMinutes(120, true), 'ساعتين');
  assert.equal(formatMinutes(180, true), '3 ساعات');
  assert.equal(formatMinutes(80, true), 'ساعة و20 دقيقة');
  assert.equal(formatMinutes(65, true), 'ساعة و5 دقايق');
  assert.equal(formatMinutes(62, true), 'ساعة ودقيقتين');
  assert.equal(formatMinutes(5, true), '5 دقايق');
  assert.equal(formatMinutes(2, true), 'دقيقتين');
  assert.equal(formatMinutes(1, true), 'دقيقة');
  assert.equal(formatMinutes(660, true), '11 ساعة');
  assert.equal(formatMinutes(80, false), '1 h 20 min');
  assert.equal(formatMinutes(45, false), '45 min');
});
