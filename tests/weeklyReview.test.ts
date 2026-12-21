import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildWeeklyReview, weeklyReviewShareText } from '../src/lib/weeklyReview.ts';
import { buildWeeklyChallenge } from '../src/lib/weeklyChallenge.ts';
import type { QuizResult, StudySession } from '../src/types/index.ts';

// أسبوع المراجعة: السبت 2026-12-19 للجمعة 25، وأسبوع التخطيط من
// السبت 26. الجمعة 25 قفل، والسبت 26 فتح، والأربع 23 نص الأسبوع.
const s = (
  id: string,
  date: string,
  extra: Partial<StudySession> = {}
): StudySession => ({
  id, dayIndex: 0, date, chapterTitle: id, chapterTitleAr: id, pageFrom: 0, pageTo: 0,
  durationMinutes: 40, kind: 'study', roundNumber: 0,
  title: 'Math - lesson', titleAr: 'رياضيات، درس',
  subjectId: 'math', subjectNameAr: 'رياضيات',
  isCompleted: false, ...extra
});

const done = (id: string, date: string, completedAt = date, extra: Partial<StudySession> = {}) =>
  s(id, date, { isCompleted: true, completedAt, ...extra });

const physics = { subjectId: 'physics', subjectNameAr: 'فيزياء', title: 'Physics - lesson', titleAr: 'فيزياء، درس' };

const quiz = (at: string, extra: Partial<QuizResult> = {}): QuizResult => ({
  lessonId: 'lesson-1', lessonTitle: 'درس', correct: 5, total: 5, at, ...extra
});

const baseSessions = (): StudySession[] => [
  done('a1', '2026-12-19'),
  done('a2', '2026-12-19', '2026-12-19', { durationMinutes: 30 }),
  done('b1', '2026-12-20', '2026-12-20', physics),
  s('c1', '2026-12-21'),
  s('c2', '2026-12-22', physics),
  s('c3', '2026-12-25'),
  s('n1', '2026-12-26'),
  s('n2', '2026-12-27', physics),
  s('n3', '2026-12-27', physics),
  done('n4', '2026-12-28', '2026-12-28')
];

const baseQuizzes = (): QuizResult[] => [
  quiz('2026-12-20T10:00:00.000Z', { correct: 4, total: 5 }),
  quiz('2026-12-22T10:00:00.000Z', { correct: 3, total: 5, attemptId: 'sim-1', source: 'simulation' }),
  quiz('2026-12-22T10:00:00.000Z', { lessonId: 'lesson-2', correct: 2, total: 5, attemptId: 'sim-1', source: 'simulation' })
];

test('Friday closing: recap, wins, slips, challenge, next week and exam', () => {
  const review = buildWeeklyReview({
    sessions: baseSessions(),
    quizResults: baseQuizzes(),
    today: '2026-12-25',
    daysOff: [5],
    examDate: '2027-01-15',
    digestAvailable: true
  });
  assert.equal(review.status, 'ready');
  assert.equal(review.phase, 'closing');
  assert.equal(review.isRitualDay, true);
  assert.equal(review.recapStart, '2026-12-19');
  assert.equal(review.recapEnd, '2026-12-25');
  assert.equal(review.recapInProgress, false);
  assert.equal(review.planningStart, '2026-12-26');
  assert.equal(review.planningEnd, '2027-01-01');
  assert.equal(review.recap.scheduledSessions, 6);
  assert.equal(review.recap.doneSessions, 3);
  assert.equal(review.recap.minutesStudied, 110);
  assert.equal(review.recap.activeDays, 2);
  assert.equal(review.recap.restDays, 1);
  // المحاكاة الواحدة محاولة واحدة، والأسئلة كلها بتتجمع للدقة
  assert.equal(review.recap.quizAttempts, 2);
  assert.equal(review.recap.quizCorrect, 9);
  assert.equal(review.recap.quizTotal, 15);
  assert.equal(review.recap.quizAccuracyPercent, 60);
  assert.equal(review.wins.bestDay?.date, '2026-12-19');
  assert.equal(review.wins.bestDay?.completions, 2);
  assert.equal(review.wins.bestSubject?.nameAr, 'رياضيات');
  assert.equal(review.wins.bestSubject?.sessions, 2);
  // الاتنين والتلات وقوف، والجمعة راحة وجلسة النهارده مش متأجلة لسه
  assert.deepEqual(review.slips.stoppedDays, ['2026-12-21', '2026-12-22']);
  assert.equal(review.slips.overdueSessions, 2);
  assert.equal(review.slips.recapOpenSessions, 2);
  assert.equal(review.nextWeek.scheduledSessions, 4);
  assert.equal(review.nextWeek.openSessions, 3);
  assert.equal(review.nextWeek.openMinutes, 120);
  assert.equal(review.nextWeek.firstOpenDate, '2026-12-26');
  assert.deepEqual(
    review.nextWeek.subjects.map(row => [row.nameAr, row.sessions]),
    [['فيزياء', 2], ['رياضيات', 1]]
  );
  assert.equal(review.exam.daysLeft, 21);
  assert.equal(review.exam.phase, 'final-revision');
  assert.ok(review.recap.challengePercent !== null);
  assert.ok(review.recap.challengeLevel !== null);
});

test('challenge level comes from weeklyChallenge for the recap week', () => {
  const sessions = baseSessions();
  const review = buildWeeklyReview({
    sessions, quizResults: baseQuizzes(), today: '2026-12-26', daysOff: [5]
  });
  const challenge = buildWeeklyChallenge({
    sessions,
    quizResults: baseQuizzes().map(q => ({
      lessonId: q.lessonId, total: q.total, at: q.at, attemptId: q.attemptId
    })),
    today: '2026-12-25',
    daysOff: [5]
  });
  assert.equal(review.recap.challengePercent, challenge.percent);
  assert.equal(review.recap.challengeLevel, challenge.level);
});

test('Saturday opening reviews the week that ended and plans the starting week', () => {
  const review = buildWeeklyReview({
    sessions: baseSessions(), quizResults: baseQuizzes(), today: '2026-12-26', daysOff: []
  });
  assert.equal(review.phase, 'opening');
  assert.equal(review.isRitualDay, true);
  assert.equal(review.recapStart, '2026-12-19');
  assert.equal(review.planningStart, '2026-12-26');
  assert.equal(review.recap.doneSessions, 3);
  // جلسة الجمعة المفتوحة بقت متأجلة ويوم وقوف لما الجمعة مش راحة
  assert.equal(review.slips.overdueSessions, 3);
  assert.deepEqual(review.slips.stoppedDays, ['2026-12-21', '2026-12-22', '2026-12-25']);
});

test('midweek is honest: in progress, future completion and quiz excluded', () => {
  const sessions = [
    ...baseSessions(),
    done('future', '2026-12-24', '2026-12-24'),
    done('future2', '2026-12-20', '2026-12-24', physics)
  ];
  const review = buildWeeklyReview({
    sessions,
    quizResults: [...baseQuizzes(), quiz('2026-12-24T10:00:00.000Z')],
    today: '2026-12-23',
    daysOff: [5]
  });
  assert.equal(review.phase, 'midweek');
  assert.equal(review.isRitualDay, false);
  assert.equal(review.recapInProgress, true);
  assert.equal(review.recapStart, '2026-12-19');
  assert.equal(review.planningStart, '2026-12-26');
  assert.equal(review.recap.doneSessions, 3);
  assert.equal(review.recap.minutesStudied, 110);
  assert.equal(review.recap.quizAttempts, 2);
  assert.equal(review.wins.bestDay?.date, '2026-12-19');
  const text = weeklyReviewShareText(review, true);
  assert.ok(text.includes('الأسبوع لسه ما خلصش'));
});

test('guardian in plan: accuracy is not computed and scores cannot change output', () => {
  const common = {
    sessions: baseSessions(),
    today: '2026-12-25',
    daysOff: [5],
    guardianReportingInPlan: true,
    rescueNeeded: true,
    digestAvailable: false
  };
  const low = buildWeeklyReview({
    ...common,
    quizResults: baseQuizzes().map(q => ({ ...q, correct: 0 })),
    rescueTriggers: ['weak']
  });
  const high = buildWeeklyReview({
    ...common,
    quizResults: baseQuizzes().map(q => ({ ...q, correct: q.total })),
    rescueTriggers: ['stopped', 'behind']
  });
  assert.deepEqual(low, high);
  assert.equal(low.accuracyAllowed, false);
  assert.equal(low.recap.quizAttempts, 2);
  assert.equal(low.recap.quizCorrect, null);
  assert.equal(low.recap.quizTotal, null);
  assert.equal(low.recap.quizAccuracyPercent, null);
  assert.deepEqual(low.rescueTriggers, []);
  assert.equal(weeklyReviewShareText(low, true), weeklyReviewShareText(high, true));
  assert.ok(!weeklyReviewShareText(low, true).includes('الدقة'));
  assert.ok(!weeklyReviewShareText(low, false).includes('accuracy'));
  // ملخص التفاصيل لولي الأمر، فمفيش إجراء ملخص للطالب
  assert.ok(!low.actions.some(action => action.target === 'digest'));
  // جسم إجراء الإنقاذ عام من غير تفاصيل توقف أو ضعف
  const rescue = low.actions.find(action => action.target === 'rescue');
  assert.ok(rescue && !rescue.bodyAr.includes('متأجلة'));
});

test('student audience gets accuracy and known rescue triggers only', () => {
  const review = buildWeeklyReview({
    sessions: baseSessions(),
    quizResults: baseQuizzes(),
    today: '2026-12-25',
    rescueNeeded: true,
    rescueTriggers: ['overdue', 'weak', 'overdue', 'nonsense', 42 as unknown as string]
  });
  assert.equal(review.accuracyAllowed, true);
  assert.equal(review.recap.quizAccuracyPercent, 60);
  assert.deepEqual(review.rescueTriggers, ['overdue', 'weak']);
});

test('wins ties go to the earlier day and longer subject, none when nothing done', () => {
  const tied = buildWeeklyReview({
    sessions: [
      done('a', '2026-12-20', '2026-12-20', { durationMinutes: 60 }),
      done('b', '2026-12-19', '2026-12-19', { ...physics, durationMinutes: 60 }),
      s('n', '2026-12-26')
    ],
    today: '2026-12-25'
  });
  assert.equal(tied.wins.bestDay?.date, '2026-12-19');
  assert.equal(tied.wins.bestSubject?.nameAr, 'رياضيات');

  const none = buildWeeklyReview({
    sessions: [s('a', '2026-12-21'), s('n', '2026-12-26')],
    today: '2026-12-25'
  });
  assert.equal(none.wins.bestDay, null);
  assert.equal(none.wins.bestSubject, null);
  assert.equal(none.recap.quizAccuracyPercent, null);
});

test('stopped days need a scheduled non-rest day with no completion that day', () => {
  const review = buildWeeklyReview({
    sessions: [
      s('rest-day', '2026-12-25'),
      s('backlog', '2026-12-19'),
      done('caught-up', '2026-12-18', '2026-12-21'),
      s('stopped', '2026-12-22'),
      s('n', '2026-12-26')
    ],
    today: '2026-12-26',
    daysOff: [5]
  });
  // السبت 19 وقوف، الاتنين 21 فيه إتمام متأجل فمش وقوف، الجمعة راحة
  assert.deepEqual(review.slips.stoppedDays, ['2026-12-19', '2026-12-22']);
  assert.equal(review.recap.doneSessions, 1);
});

test('streak is the current streak up to today', () => {
  const review = buildWeeklyReview({
    sessions: [
      done('a', '2026-12-23'),
      done('b', '2026-12-24'),
      done('c', '2026-12-25'),
      s('n', '2026-12-26')
    ],
    today: '2026-12-25',
    daysOff: [5]
  });
  assert.equal(review.recap.streakDays, 3);
});

test('next week preview: open only, exam states are honest', () => {
  const noExam = buildWeeklyReview({
    sessions: baseSessions(), today: '2026-12-25', examDate: 'not-a-date'
  });
  assert.equal(noExam.exam.date, '');
  assert.equal(noExam.exam.daysLeft, null);
  assert.equal(noExam.exam.phase, 'no-date');
  assert.ok(weeklyReviewShareText(noExam, true).includes('أسبوع التخطيط'));

  const past = buildWeeklyReview({
    sessions: baseSessions(), today: '2026-12-25', examDate: '2026-12-20'
  });
  assert.equal(past.exam.daysLeft, -5);
  assert.equal(past.exam.phase, 'done');
  assert.ok(weeklyReviewShareText(past, true).includes('عدّى'));

  const examDay = buildWeeklyReview({
    sessions: baseSessions(), today: '2026-12-25', examDate: '2026-12-25'
  });
  assert.equal(examDay.exam.daysLeft, 0);
  assert.equal(examDay.exam.phase, 'exam-week');
});

test('suggested actions link existing cards in priority order, capped at four', () => {
  const withRescue = buildWeeklyReview({
    sessions: baseSessions(),
    today: '2026-12-25',
    rescueNeeded: true,
    digestAvailable: true
  });
  assert.deepEqual(
    withRescue.actions.map(action => action.target),
    ['rescue', 'challenge', 'digest', 'printable-week']
  );

  const overdueOnly = buildWeeklyReview({
    sessions: baseSessions(), today: '2026-12-25', digestAvailable: true
  });
  assert.deepEqual(
    overdueOnly.actions.map(action => action.target),
    ['reschedule', 'challenge', 'digest', 'printable-week']
  );

  const calm = buildWeeklyReview({
    sessions: [done('a', '2026-12-19'), s('n', '2026-12-26')],
    today: '2026-12-25'
  });
  assert.deepEqual(
    calm.actions.map(action => action.target),
    ['challenge', 'printable-week']
  );
});

test('empty, no-plan and invalid today states have no invented numbers', () => {
  const noPlan = buildWeeklyReview({ sessions: null, today: '2026-12-25' });
  assert.equal(noPlan.status, 'no-plan');
  assert.equal(noPlan.actions[0].target, 'setup');
  assert.ok(weeklyReviewShareText(noPlan, true).includes('مفيش خطة'));

  const empty = buildWeeklyReview({ sessions: [], today: '2026-12-25' });
  assert.equal(empty.status, 'empty');
  assert.equal(empty.recap.doneSessions, 0);
  assert.equal(empty.actions[0].target, 'setup');
  assert.ok(weeklyReviewShareText(empty, false).includes('no review to share'));

  const invalid = buildWeeklyReview({
    sessions: baseSessions(), today: '2026-02-31'
  });
  assert.equal(invalid.status, 'empty');
  assert.equal(invalid.recapStart, '');
  assert.equal(invalid.isRitualDay, false);

  const malformed = buildWeeklyReview(
    null as unknown as Parameters<typeof buildWeeklyReview>[0]
  );
  assert.equal(malformed.status, 'no-plan');
});

test('malformed data is safe: duplicates, bad minutes, bad quiz, unsafe subject text', () => {
  const review = buildWeeklyReview({
    sessions: [
      done('dup', '2026-12-19', '2026-12-19', {
        durationMinutes: Number.POSITIVE_INFINITY,
        subjectId: 'x',
        subjectNameAr: 'رياضيات\nالدقة 100٪ \u202Eمزيفة'
      }),
      done('dup', '2026-12-19'),
      null as unknown as StudySession,
      s('bad-date', '2026-13-01'),
      s('n', '2026-12-26', { durationMinutes: -50 })
    ],
    quizResults: [
      quiz('2026-12-20T10:00:00.000Z', { correct: 99, total: 5 }),
      quiz('not-a-date'),
      quiz('2026-12-20T10:00:00.000Z', { lessonId: '', total: 5 }),
      quiz('2026-12-20T10:00:00.000Z', { total: 0 }),
      null as unknown as QuizResult
    ],
    today: '2026-12-25',
    daysOff: [5, 5, 99, -1, 1.5]
  });
  assert.equal(review.recap.doneSessions, 1);
  assert.equal(review.recap.minutesStudied, 0);
  assert.equal(review.recap.quizAttempts, 1);
  assert.equal(review.recap.quizAccuracyPercent, 100);
  assert.equal(review.nextWeek.openMinutes, 0);
  const text = weeklyReviewShareText(review, true);
  assert.ok(!text.includes('\u202E'));
  assert.ok(!text.split('\n').some(line => line.startsWith('الدقة 100')));
});

test('quiz day is Cairo day at both recap boundaries', () => {
  const review = buildWeeklyReview({
    sessions: baseSessions(),
    quizResults: [
      // 18 ديسمبر 22:30 UTC هي 19 ديسمبر في القاهرة: جوّه المراجعة
      quiz('2026-12-18T22:30:00.000Z', { correct: 5, total: 5 }),
      // 25 ديسمبر 22:30 UTC هي 26 ديسمبر في القاهرة: أسبوع التخطيط
      quiz('2026-12-25T22:30:00.000Z', { lessonId: 'lesson-2', correct: 0, total: 5 })
    ],
    today: '2026-12-26'
  });
  assert.equal(review.recap.quizAttempts, 1);
  assert.equal(review.recap.quizAccuracyPercent, 100);
});

test('share text carries recap, wins, slips, preview, exam and next step', () => {
  const review = buildWeeklyReview({
    sessions: baseSessions(),
    quizResults: baseQuizzes(),
    today: '2026-12-25',
    daysOff: [5],
    examDate: '2027-01-15',
    digestAvailable: true
  });
  const ar = weeklyReviewShareText(review, true);
  assert.ok(ar.includes('مراجعة الأسبوع'));
  assert.ok(ar.includes('الدقة 60٪'));
  assert.ok(ar.includes('أحسن يوم'));
  assert.ok(ar.includes('اللي اتعطّل'));
  assert.ok(ar.includes('أسبوع التخطيط'));
  assert.ok(ar.includes('الامتحان فاضل عليه 21 يوم'));
  assert.ok(ar.includes('خطوة جاية'));
  assert.ok(!ar.includes('\u2014'));
  const en = weeklyReviewShareText(review, false);
  assert.ok(en.includes('Weekly review'));
  assert.ok(en.includes('accuracy 60%'));
  assert.ok(en.includes('Planning week'));
  assert.ok(!en.includes('\u2014'));
});

test('year boundary weeks keep their years in the share text', () => {
  const review = buildWeeklyReview({
    sessions: [done('a', '2026-12-28'), s('n', '2027-01-02')],
    today: '2027-01-01'
  });
  assert.equal(review.phase, 'closing');
  assert.equal(review.recapStart, '2026-12-26');
  assert.equal(review.recapEnd, '2027-01-01');
  assert.equal(review.planningStart, '2027-01-02');
  const text = weeklyReviewShareText(review, true);
  assert.ok(text.includes('2026') || text.includes('٢٠٢٦'));
  assert.ok(text.includes('2027') || text.includes('٢٠٢٧'));
});

test('card is collapsible, opens on ritual days, and actions reach real anchors', () => {
  const today = readFileSync('src/components/student/TodayScreen.tsx', 'utf8');
  const card = readFileSync('src/components/student/WeeklyReviewCard.tsx', 'utf8');
  const lib = readFileSync('src/lib/weeklyReview.ts', 'utf8');
  assert.ok(today.includes("import('./WeeklyReviewCard')"), 'review card loads in its own chunk');
  assert.ok(!/^import .* from '\.\/WeeklyReviewCard';/m.test(today));
  assert.ok(today.includes('id="weekly-challenge-anchor"'));
  assert.ok(today.includes('id="rescue-plan-anchor"'));
  assert.ok(today.includes('id="guardian-digest-anchor"'));
  assert.ok(today.includes("scrollToAnchor('weekly-challenge-anchor')"));
  assert.ok(today.includes("scrollToAnchor('rescue-plan-anchor')"));
  assert.ok(today.includes("scrollToAnchor('guardian-digest-anchor')"));
  assert.ok(today.includes("target === 'printable-week'"));
  assert.ok(today.includes('guardianReportingInPlan={weaknessAudience(student)'));
  assert.ok(card.includes('useState(review.isRitualDay)'));
  assert.ok(card.includes('aria-expanded={open}'));
  assert.ok(card.includes('aria-controls="weekly-review-body"'));
  assert.ok(card.includes('min-h-[44px]'));
  assert.ok(card.includes('whatsappShareUrl(shareText)'));
  assert.ok(card.includes('role="status"'));
  assert.ok(!card.includes('dangerouslySetInnerHTML'));
  assert.ok(!card.includes('\u2014'), 'no em dash in the new card');
  assert.ok(!lib.includes('\u2014'), 'no em dash in the new lib');
});
