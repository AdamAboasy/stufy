import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProgressCard,
  progressCardLines,
  progressCardShareText,
  type ProgressCardInput
} from '../src/lib/progressCard.ts';
import type { QuizResult, StudySession } from '../src/types/index.ts';

// 2026-12-21 الاتنين، فالأسبوع السبت 19 لحد الجمعة 25
const TODAY = '2026-12-21';

const s = (id: string, date: string, extra: Partial<StudySession> = {}): StudySession => ({
  id, dayIndex: 0, date, chapterTitle: id, chapterTitleAr: id, pageFrom: 0, pageTo: 0,
  durationMinutes: 40, kind: 'study', roundNumber: 0, title: id, titleAr: id,
  isCompleted: false, ...extra
});

const done = (id: string, date: string, extra: Partial<StudySession> = {}) =>
  s(id, date, { isCompleted: true, completedAt: date, ...extra });

const quiz = (extra: Partial<QuizResult> = {}): QuizResult => ({
  lessonId: 'lesson-1', lessonTitle: 'درس', correct: 4, total: 5,
  at: '2026-12-21T10:00:00.000Z', ...extra
});

const baseSessions = (): StudySession[] => [
  done('a', '2026-12-19', { durationMinutes: 40, subjectNameAr: 'فيزياء' }),
  done('b', '2026-12-20', { durationMinutes: 50, subjectNameAr: 'كيمياء' }),
  done('c', '2026-12-21', { durationMinutes: 30, subjectNameAr: 'فيزياء' }),
  s('d', '2026-12-22', { subjectNameAr: 'أحياء' }),
  s('e', '2026-12-23', { subjectNameAr: 'أحياء' }),
  // بره الأسبوع من الناحيتين: ما يتحسبوش في بطاقة الأسبوع ده
  done('before', '2026-12-17', { durationMinutes: 90, subjectNameAr: 'عربي' }),
  s('after', '2026-12-26')
];

const build = (extra: Partial<ProgressCardInput> = {}) =>
  buildProgressCard({
    sessions: baseSessions(),
    quizResults: [quiz()],
    today: TODAY,
    examDate: '2027-01-20',
    audience: 'student',
    guardianReportingInPlan: false,
    studentName: 'آدم',
    stageLabel: 'الصف الثالث الثانوي',
    ...extra
  });

test('aggregates the real week: sessions, minutes, streak, badges, subjects, exam', () => {
  const card = build();
  assert.equal(card.status, 'ready');
  assert.equal(card.weekStart, '2026-12-19');
  assert.equal(card.weekEnd, '2026-12-25');
  assert.equal(card.weekDone, 3);
  assert.equal(card.weekTotal, 5);
  assert.equal(card.minutesStudied, 120);
  assert.equal(card.streakDays, 3);
  assert.deepEqual(card.subjectsProgressed, ['فيزياء', 'كيمياء']);
  assert.equal(card.examDaysLeft, 30);
  // أول جلسة + سلسلة ٣ أيام + أول اختبار
  assert.equal(card.badgesEarned, 3);
  assert.ok(card.badgeLabelsAr.includes('أول جلسة'));
});

test('score rule: student card hides scores when guardian reporting is in the plan', () => {
  const card = build({ audience: 'student', guardianReportingInPlan: true });
  assert.equal(card.scoresIncluded, false);
  assert.equal(card.quizzes, null);
  const text = progressCardShareText(card, true);
  assert.ok(!text.includes('صح من'));
  assert.ok(!text.includes('80'));
  assert.ok(!progressCardLines(card, true).some(l => l.label.includes('اختبارات')));
});

test('score rule: guardian card includes what the guardian already sees', () => {
  const card = build({ audience: 'guardian', guardianReportingInPlan: true });
  assert.equal(card.scoresIncluded, true);
  assert.deepEqual(card.quizzes, { count: 1, correct: 4, total: 5, percent: 80 });
  assert.ok(progressCardShareText(card, true).includes('4 صح من 5 (80٪)'));
});

test('score rule: without guardian reporting the student sees scores, guardian does not', () => {
  const student = build({ audience: 'student', guardianReportingInPlan: false });
  assert.equal(student.scoresIncluded, true);
  assert.equal(student.quizzes?.percent, 80);
  const guardian = build({ audience: 'guardian', guardianReportingInPlan: false });
  assert.equal(guardian.scoresIncluded, false);
  assert.equal(guardian.quizzes, null);
});

test('empty and no-plan states are honest, with no shareable numbers', () => {
  const empty = build({ sessions: [s('x', TODAY), s('y', '2026-12-22')], quizResults: [] });
  assert.equal(empty.status, 'empty');
  assert.equal(empty.weekDone, 0);
  assert.equal(empty.weekTotal, 2);
  assert.deepEqual(progressCardLines(empty, true), []);
  assert.ok(progressCardShareText(empty, true).includes('لسه مفيش جلسات خلصت'));

  const noPlan = build({ sessions: null, quizResults: null });
  assert.equal(noPlan.status, 'no-plan');
  assert.equal(noPlan.weekDone, 0);
  assert.ok(progressCardShareText(noPlan, true).includes('لسه مفيش خطة'));
});

test('malformed data never crashes and never invents numbers', () => {
  const card = buildProgressCard({
    sessions: [
      null,
      undefined,
      done('a', TODAY, { durationMinutes: Number.POSITIVE_INFINITY }),
      // نفس الـid تاني: ما يعدّش مرتين
      done('a', TODAY, { durationMinutes: 40 }),
      done('bad-date', '2026-02-31'),
      s('nan', TODAY, { durationMinutes: Number.NaN })
    ] as unknown as StudySession[],
    quizResults: [
      null,
      quiz({ correct: 99, total: 5 }),
      quiz({ correct: Number.NaN }),
      quiz({ total: 0 }),
      quiz({ at: 'مش تاريخ' }),
      // اختبار الأسبوع اللي فات ما يدخلش بطاقة الأسبوع ده
      quiz({ at: '2026-12-10T10:00:00.000Z' })
    ] as unknown as QuizResult[],
    today: TODAY,
    examDate: '2026-12-01',
    audience: 'guardian',
    guardianReportingInPlan: true
  });
  assert.equal(card.weekDone, 1);
  assert.equal(card.weekTotal, 2);
  assert.equal(card.minutesStudied, 0);
  // الصح اتقص على الإجمالي، والبايظ كله اتشال
  assert.deepEqual(card.quizzes, { count: 1, correct: 5, total: 5, percent: 100 });
  // امتحان عدّى: مفيش عد تنازلي
  assert.equal(card.examDaysLeft, null);

  const badToday = build({ today: 'امبارح', examDate: 'قريب' });
  assert.equal(badToday.weekStart, '');
  assert.equal(badToday.weekDone, 0);
  assert.equal(badToday.examDaysLeft, null);
});

test('share text carries the card numbers and the SSP signature', () => {
  const text = progressCardShareText(build(), true);
  assert.ok(text.includes('تقدم الأسبوع'));
  assert.ok(text.includes('آدم · الصف الثالث الثانوي'));
  assert.ok(text.includes('خلص 3 من 5'));
  assert.ok(text.includes('ساعتين'));
  assert.ok(text.includes('فيزياء، كيمياء'));
  assert.ok(text.includes('فاضل 30 يوم'));
  assert.ok(text.endsWith('مخطط الدراسة الذكي SSP'));
  assert.ok(!text.includes('—'));

  const en = progressCardShareText(build(), false);
  assert.ok(en.includes('Weekly progress'));
  assert.ok(en.includes('3 of 5 done'));
  assert.ok(!en.includes('—'));
});
