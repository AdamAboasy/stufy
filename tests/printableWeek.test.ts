import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPrintableWeek, weekStartOf, weekdayOf, weeklyShareText
} from '../src/lib/printableWeek.ts';
import type { StudySession } from '../src/types/index.ts';

// 2026-12-19 سبت، 20 أحد، 25 جمعة، 26 سبت الأسبوع اللي بعده
const s = (
  id: string, date: string,
  extra: Partial<StudySession> = {}
): StudySession => ({
  id, dayIndex: 0, date, chapterTitle: id, chapterTitleAr: id, pageFrom: 0, pageTo: 0,
  durationMinutes: 40, kind: 'study', roundNumber: 0,
  title: `Lesson ${id}`, titleAr: `درس ${id}`, isCompleted: false, ...extra
});

test('week boundaries: Saturday to Friday, next Saturday starts a new week', () => {
  assert.equal(weekdayOf('2026-12-19'), 6);
  assert.equal(weekStartOf('2026-12-19'), '2026-12-19'); // السبت نفسه
  assert.equal(weekStartOf('2026-12-20'), '2026-12-19'); // الأحد
  assert.equal(weekStartOf('2026-12-25'), '2026-12-19'); // الجمعة آخر الأسبوع
  assert.equal(weekStartOf('2026-12-26'), '2026-12-26'); // سبت جديد
  assert.equal(weekStartOf('مش تاريخ'), '');
  // عبور شهر وسنة: 2027-01-01 جمعة، أسبوعها بدأ السبت 2026-12-26
  assert.equal(weekStartOf('2027-01-01'), '2026-12-26');
});

test('buildPrintableWeek: 7 days Saturday-first with Arabic day names', () => {
  const week = buildPrintableWeek([s('a', '2026-12-20')], '2026-12-20');
  assert.equal(week.start, '2026-12-19');
  assert.equal(week.end, '2026-12-25');
  assert.deepEqual(
    week.days.map(d => d.dayNameAr),
    ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة']
  );
  assert.deepEqual(
    week.days.map(d => d.date),
    ['2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25']
  );
  assert.equal(week.days[1].isToday, true);
  assert.match(week.days[1].dateLabelAr, /ديسمبر/);
  assert.equal(week.isEmpty, false);
});

test('rest days: declared daysOff with no sessions are rest, other empty days are not', () => {
  const week = buildPrintableWeek([s('a', '2026-12-20')], '2026-12-20', { daysOff: [5] });
  const friday = week.days[6];
  assert.equal(friday.dayNameAr, 'الجمعة');
  assert.equal(friday.isRest, true);
  assert.equal(week.days[0].isRest, false); // سبت فاضي بس مش يوم راحة معلن
  // يوم راحة معلن بس عليه جلسة (مراجعة متباعدة مثلاً) مش راحة
  const withSession = buildPrintableWeek([s('a', '2026-12-25')], '2026-12-20', { daysOff: [5] });
  assert.equal(withSession.days[6].isRest, false);
  assert.equal(withSession.days[6].sessions.length, 1);
});

test('empty week: no sessions at all still gives the current week, marked empty', () => {
  const week = buildPrintableWeek([], '2026-12-20', { daysOff: [5] });
  assert.equal(week.start, '2026-12-19');
  assert.equal(week.days.length, 7);
  assert.equal(week.isEmpty, true);
  assert.equal(week.totalSessions, 0);
  assert.equal(week.totalMinutes, 0);
  assert.match(weeklyShareText(week, { isArabic: true }), /مفيهوش جلسات/);
});

test('done and overdue marks: past incomplete is overdue, today/future are not', () => {
  const week = buildPrintableWeek([
    s('done-past', '2026-12-19', { isCompleted: true }),
    s('late', '2026-12-19'),
    s('today-open', '2026-12-20'),
    s('future', '2026-12-22', { kind: 'revision', durationMinutes: 25 })
  ], '2026-12-20');
  const byId = new Map(week.days.flatMap(d => d.sessions).map(x => [x.id, x]));
  assert.equal(byId.get('done-past')!.done, true);
  assert.equal(byId.get('done-past')!.overdue, false);
  assert.equal(byId.get('late')!.overdue, true);
  assert.equal(byId.get('today-open')!.overdue, false);
  assert.equal(byId.get('future')!.overdue, false);
  assert.equal(week.doneSessions, 1);
  assert.equal(week.overdueSessions, 1);
  assert.equal(week.totalSessions, 4);
  assert.equal(week.totalMinutes, 40 * 3 + 25);
  assert.equal(week.days[0].doneCount, 1);
  assert.equal(week.days[0].totalMinutes, 80);
});

test('anchor: plan not started yet prints the first upcoming week, finished plan prints its last week', () => {
  const future = buildPrintableWeek([s('a', '2026-12-28')], '2026-12-20');
  assert.equal(future.start, '2026-12-26');
  assert.equal(future.isEmpty, false);
  const past = buildPrintableWeek([s('a', '2026-12-07'), s('b', '2026-12-09')], '2026-12-20');
  assert.equal(past.start, '2026-12-05'); // سبت أسبوع آخر جلسة
  assert.equal(past.totalSessions, 2);
  // أسبوع النهارده فيه جلسة واحدة على الأقل: هو اللي يطبع حتى لو فيه جاي بعده
  const current = buildPrintableWeek([s('a', '2026-12-25'), s('b', '2026-12-28')], '2026-12-20');
  assert.equal(current.start, '2026-12-19');
  assert.equal(current.totalSessions, 1);
});

test('invalid dates are ignored, invalid today falls back to session weeks', () => {
  const week = buildPrintableWeek(
    [s('bad', '2026-13-40'), s('ok', '2026-12-20', { subjectNameAr: 'رياضيات' })],
    'مش تاريخ',
    { defaultSubjectAr: 'عام' }
  );
  assert.equal(week.start, '2026-12-19');
  assert.equal(week.totalSessions, 1);
  assert.equal(week.days[1].sessions[0].subjectAr, 'رياضيات');
  assert.equal(week.days[1].sessions[0].overdue, false);
  const nothing = buildPrintableWeek([], 'مش تاريخ');
  assert.equal(nothing.isEmpty, true);
  assert.deepEqual(nothing.days, []);
});

test('share text: Arabic week with marks, rest day, subject and totals', () => {
  const week = buildPrintableWeek([
    s('a', '2026-12-19', { isCompleted: true, subjectNameAr: 'رياضيات' }),
    s('b', '2026-12-19', { subjectNameAr: 'عربي', durationMinutes: 30 }),
    s('c', '2026-12-21', { kind: 'mock', durationMinutes: 60 })
  ], '2026-12-20', { daysOff: [5] });
  const text = weeklyShareText(week, {
    studentName: 'آدم', stageLabel: 'الصف الثالث الثانوي', isArabic: true
  });
  assert.match(text, /خطة الأسبوع/);
  assert.match(text, /آدم · الصف الثالث الثانوي/);
  assert.match(text, /السبت/);
  assert.match(text, /✓ رياضيات: درس a \(مذاكرة · 40 دقيقة\)/);
  assert.match(text, /☐ عربي: درس b \(مذاكرة · 30 دقيقة\) · متأجلة/);
  assert.match(text, /الاثنين[\s\S]*امتحان تجريبي · 60 دقيقة/);
  assert.match(text, /الجمعة[\s\S]*يوم راحة/);
  assert.match(text, /خلص 1 من 3 جلسة · 130 دقيقة/);
  const en = weeklyShareText(week, { isArabic: false });
  assert.match(en, /Weekly plan/);
  assert.match(en, /Rest day/);
  assert.match(en, /postponed/);
});
