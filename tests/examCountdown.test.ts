import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExamCountdown,
  cairoTodayIso,
  daysToExam,
  examPhase,
  isIsoDate,
  nearestExam
} from '../src/lib/examCountdown.ts';
import type { StudySession } from '../src/types/index.ts';

// النهارده الاتنين 2026-12-21، والجمعة 2026-12-25 يوم راحة في أغلب الاختبارات
const TODAY = '2026-12-21';

const s = (
  id: string,
  date: string,
  min = 40,
  extra: Partial<StudySession> = {}
): StudySession => ({
  id, dayIndex: 0, date, chapterTitle: id, chapterTitleAr: id, pageFrom: 0, pageTo: 0,
  durationMinutes: min, kind: 'study', roundNumber: 0, title: id, titleAr: id,
  isCompleted: false, ...extra
});

test('cairo today: the date flips at Cairo midnight, not device midnight', () => {
  // 22:30 UTC في ديسمبر = 00:30 تاني يوم في القاهرة (UTC+2)
  assert.equal(cairoTodayIso('2026-12-21T22:30:00Z'), '2026-12-22');
  assert.equal(cairoTodayIso('2026-12-21T21:30:00Z'), '2026-12-21');
  // في الصيف القاهرة UTC+3: 21:30 UTC = 00:30 تاني يوم
  assert.equal(cairoTodayIso('2026-07-01T21:30:00Z'), '2026-07-02');
  assert.equal(cairoTodayIso('مش تاريخ'), '');
});

test('days to exam is signed UTC date math, safe across Egypt DST changes', () => {
  assert.equal(daysToExam(TODAY, '2026-12-31'), 10);
  assert.equal(daysToExam(TODAY, TODAY), 0);
  assert.equal(daysToExam(TODAY, '2026-12-20'), -1);
  // آخر جمعة في أكتوبر 2026 التوقيت الصيفي بيخلص في مصر: الفرق لسه 3 أيام بالظبط
  assert.equal(daysToExam('2026-10-29', '2026-11-01'), 3);
  // وأول جمعة في أبريل 2027 بيبدأ: الفرق لسه 3 أيام
  assert.equal(daysToExam('2027-04-29', '2027-05-02'), 3);
  assert.equal(daysToExam(TODAY, '2026-02-30'), null);
  assert.equal(daysToExam('21/12/2026', '2026-12-31'), null);
  assert.equal(isIsoDate('2028-02-29'), true);
  assert.equal(isIsoDate('2026-02-29'), false);
});

test('phases: normal, final revision month, exam week, done, no date', () => {
  assert.equal(examPhase(31), 'normal');
  assert.equal(examPhase(30), 'final-revision');
  assert.equal(examPhase(8), 'final-revision');
  assert.equal(examPhase(7), 'exam-week');
  assert.equal(examPhase(0), 'exam-week'); // يوم الامتحان نفسه لسه أسبوع الامتحان
  assert.equal(examPhase(-1), 'done');
  assert.equal(examPhase(null), 'no-date');
});

test('multiple exams: nearest upcoming wins, invalid ignored, all past picks latest', () => {
  const near = nearestExam(['2027-01-20', { date: '2027-01-05', label: 'فيزياء' }, 'بايظ', ''], TODAY);
  assert.equal(near?.date, '2027-01-05');
  assert.equal(near?.label, 'فيزياء');
  assert.equal(near?.daysLeft, 15);
  assert.equal(near?.invalidCount, 1);
  const past = nearestExam(['2026-12-01', '2026-12-10'], TODAY);
  assert.equal(past?.date, '2026-12-10');
  assert.equal(past?.daysLeft, -11);
  assert.equal(nearestExam(['', null, undefined], TODAY), null);
  assert.equal(nearestExam(['2026-13-01'], TODAY), null);
});

test('no exam date: honest empty state, remaining still counted, no invented pace', () => {
  const r = buildExamCountdown({
    today: TODAY,
    examDate: '',
    sessions: [s('a', '2026-12-22', 50), s('b', '2026-12-23', 30, { isCompleted: true })]
  });
  assert.equal(r.phase, 'no-date');
  assert.equal(r.daysLeft, null);
  assert.equal(r.examDate, null);
  assert.equal(r.remainingSessions, 1);
  assert.equal(r.remainingMinutes, 50);
  assert.equal(r.neededMinutesPerStudyDay, null);
  assert.equal(r.pace, 'no-date');
});

test('invalid exam date behaves like no date, not like zero days', () => {
  const r = buildExamCountdown({ today: TODAY, examDate: '2026-02-30', sessions: [] });
  assert.equal(r.phase, 'no-date');
  assert.equal(r.daysLeft, null);
});

test('past exam: done phase with negative days, sessions after it reported separately', () => {
  const r = buildExamCountdown({
    today: TODAY,
    examDate: '2026-12-18',
    sessions: [s('before', '2026-12-17', 40), s('after', '2026-12-22', 60)]
  });
  assert.equal(r.phase, 'done');
  assert.equal(r.daysLeft, -3);
  assert.equal(r.pace, 'done');
  assert.equal(r.onOrAfterExamSessions, 1);
  assert.equal(r.onOrAfterExamMinutes, 60);
});

test('final revision month: entry date, study days exclude rest days, pace per study day', () => {
  // الامتحان بعد 10 أيام، الجمعة 25 راحة: أيام مذاكرة 21..30 من غير 25 = 9
  const sessions = [
    s('overdue', '2026-12-19', 90, { subjectId: 'physics', subjectNameAr: 'فيزياء' }),
    s('study', '2026-12-22', 90, { subjectId: 'physics', subjectNameAr: 'فيزياء' }),
    s('rev', '2026-12-28', 90, { kind: 'revision', subjectId: 'arabic', subjectNameAr: 'عربي' }),
    s('mock', '2026-12-30', 90, { kind: 'mock' }),
    s('done', '2026-12-20', 90, { isCompleted: true }),
    s('on-exam', '2026-12-31', 45)
  ];
  const r = buildExamCountdown({
    today: TODAY, examDate: '2026-12-31', sessions, daysOff: [5], dailyMinutes: 60
  });
  assert.equal(r.phase, 'final-revision');
  assert.equal(r.daysLeft, 10);
  assert.equal(r.finalRevisionStartsOn, '2026-12-01');
  assert.equal(r.daysUntilFinalRevision, 0);
  assert.equal(r.studyDaysLeft, 9);
  assert.equal(r.remainingSessions, 4);
  assert.equal(r.remainingMinutes, 360);
  assert.equal(r.remainingByKind.study.sessions, 2);
  assert.equal(r.remainingByKind.revision.sessions, 1);
  assert.equal(r.remainingByKind.mock.sessions, 1);
  assert.equal(r.overdueSessions, 1);
  assert.equal(r.onOrAfterExamSessions, 1);
  assert.equal(r.neededMinutesPerStudyDay, 40);
  assert.equal(r.neededSessionsPerStudyDay, 0.44);
  assert.equal(r.pace, 'fits');
  assert.equal(r.nextMockDate, '2026-12-30');
});

test('pace verdicts: tight within 15 percent over daily time, over beyond it', () => {
  const mk = (minutes: number) =>
    buildExamCountdown({
      today: TODAY, examDate: '2026-12-23', daysOff: [],
      sessions: [s('a', '2026-12-22', minutes)], dailyMinutes: 100
    });
  // يومين مذاكرة (21 و22): 200 دقيقة = 100/يوم بالظبط
  assert.equal(mk(200).pace, 'fits');
  assert.equal(mk(220).pace, 'tight'); // 110/يوم
  assert.equal(mk(300).pace, 'over'); // 150/يوم
  assert.equal(mk(300).neededMinutesPerStudyDay, 150);
});

test('exam tomorrow with today a rest day: no study days, pace says so instead of dividing by zero', () => {
  const r = buildExamCountdown({
    today: TODAY, examDate: '2026-12-22', daysOff: [1], // الاتنين راحة
    sessions: [s('a', '2026-12-21', 60)], dailyMinutes: 120
  });
  assert.equal(r.phase, 'exam-week');
  assert.equal(r.studyDaysLeft, 0);
  assert.equal(r.neededMinutesPerStudyDay, null);
  assert.equal(r.pace, 'no-days');
});

test('exam today: zero days, exam week, no study day counted', () => {
  const r = buildExamCountdown({
    today: TODAY, examDate: TODAY, daysOff: [],
    sessions: [s('a', '2026-12-20', 60)], dailyMinutes: 120
  });
  assert.equal(r.daysLeft, 0);
  assert.equal(r.phase, 'exam-week');
  assert.equal(r.studyDaysLeft, 0);
  assert.equal(r.remainingSessions, 1);
});

test('normal phase counts down to final revision entry', () => {
  const r = buildExamCountdown({ today: TODAY, examDate: '2027-02-19', sessions: [], daysOff: [5] });
  assert.equal(r.daysLeft, 60);
  assert.equal(r.phase, 'normal');
  assert.equal(r.daysUntilFinalRevision, 30);
  assert.equal(r.finalRevisionStartsOn, '2027-01-20');
  assert.equal(r.pace, 'done'); // مفيش جلسات فاضلة أصلاً
});

test('subject priority is weighted by remaining minutes, overdue counts extra, mock excluded', () => {
  const r = buildExamCountdown({
    today: TODAY, examDate: '2027-01-20', daysOff: [5],
    sessions: [
      s('p1', '2026-12-22', 100, { subjectId: 'physics', subjectNameAr: 'فيزياء' }),
      s('a1', '2026-12-18', 80, { subjectId: 'arabic', subjectNameAr: 'عربي' }),
      s('a2', '2026-12-23', 40, { subjectId: 'arabic', subjectNameAr: 'عربي' }),
      s('m', '2027-01-19', 120, { kind: 'mock' })
    ]
  });
  // عربي: 120 دقيقة + 40 وزن متأجل = 160، فيزياء 100. العربي الأول رغم إن جلسته المتأجلة أقدم
  assert.deepEqual(r.subjectPriorities.map(p => p.subjectId), ['arabic', 'physics']);
  assert.equal(r.subjectPriorities[0].weightedMinutes, 160);
  assert.equal(r.subjectPriorities[0].overdueSessions, 1);
  assert.equal(r.subjectPriorities[0].sharePercent, 35); // 120 من 340
  assert.equal(r.subjectPriorities[1].sharePercent, 29);
});

test('broken sessions and minutes never throw and never invent numbers', () => {
  const r = buildExamCountdown({
    today: TODAY, examDate: '2027-01-20', daysOff: [5, 9, -1, 5],
    sessions: [
      s('bad-date', 'مش تاريخ', 60),
      s('bad-min', '2026-12-22', Number.NaN),
      s('neg-min', '2026-12-22', -30)
    ],
    dailyMinutes: Number.NaN,
    unscheduledLessons: 3
  });
  assert.equal(r.remainingSessions, 2);
  assert.equal(r.remainingMinutes, 0);
  assert.equal(r.dailyMinutes, null);
  assert.equal(r.unscheduledLessons, 3);
  assert.equal(buildExamCountdown({ today: 'بايظ', examDate: '2027-01-20' }).phase !== 'no-date', true);
  assert.equal(buildExamCountdown().phase, 'no-date');
});
