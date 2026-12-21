import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWeeklyChallenge,
  weeklyChallengeShareText,
  weeklyLevelFor,
  WEEKLY_ACTIVE_DAYS_CAP,
  WEEKLY_QUIZZES_CAP,
  WEEKLY_REVIEWS_CAP,
  WEEKLY_SESSIONS_CAP
} from '../src/lib/weeklyChallenge.ts';
import type { QuizResult, StudySession } from '../src/types/index.ts';

// الأسبوع: السبت 2026-12-19 للجمعة 2026-12-25، والنهارده الأربع 23
// إلا لو الاختبار قال غير كده. الجمعة راحة في أغلب الحالات.
const s = (
  id: string,
  date: string,
  extra: Partial<StudySession> = {}
): StudySession => ({
  id, dayIndex: 0, date, chapterTitle: id, chapterTitleAr: id, pageFrom: 0, pageTo: 0,
  durationMinutes: 40, kind: 'study', roundNumber: 0, title: id, titleAr: id,
  isCompleted: false, ...extra
});

const done = (id: string, date: string, completedAt = date, extra: Partial<StudySession> = {}) =>
  s(id, date, { isCompleted: true, completedAt, ...extra });

const quiz = (at: string, extra: Partial<QuizResult> = {}): QuizResult => ({
  lessonId: 'lesson-1', lessonTitle: 'درس', correct: 5, total: 5, at, ...extra
});

const goalOf = (challenge: ReturnType<typeof buildWeeklyChallenge>, kind: string) =>
  challenge.goals.find(g => g.kind === kind);

test('targets come from the real Sat-Fri plan and progress from real completions', () => {
  const days = ['2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'];
  const sessions: StudySession[] = [];
  days.forEach((day, i) => {
    sessions.push(s(`a${i}`, day, i >= 2 && i < 5 ? { spacedReviewOf: `orig${i}` } : {}));
    sessions.push(s(`b${i}`, day));
  });
  // إتمام فعلي: السبت 2، الأحد 2، الاتنين 1 (مراجعة)، التلات 1 (مراجعة)
  const finished = new Set(['a0', 'b0', 'a1', 'b1', 'a2', 'a3']);
  const withDone = sessions.map(x =>
    finished.has(x.id)
      ? { ...x, isCompleted: true, completedAt: x.date }
      : x
  );
  const challenge = buildWeeklyChallenge({
    sessions: withDone,
    quizResults: [quiz('2026-12-20T10:00:00.000Z'), quiz('2026-12-22T10:00:00.000Z')],
    today: '2026-12-23',
    daysOff: [5]
  });
  assert.equal(challenge.status, 'active');
  assert.equal(challenge.weekStart, '2026-12-19');
  assert.equal(challenge.weekEnd, '2026-12-25');
  assert.equal(challenge.daysLeft, 3);
  assert.equal(challenge.plannedSessions, 12);
  assert.deepEqual(
    challenge.goals.map(g => [g.kind, g.current, g.target, g.percent]),
    [
      ['sessions', 6, 12, 50],
      ['active-days', 4, 6, 67],
      ['quizzes', 2, 4, 50],
      ['reviews', 2, 3, 67]
    ]
  );
  assert.equal(challenge.percent, 59);
  assert.equal(challenge.level, 'bronze');
  assert.deepEqual(challenge.nextLevel, { level: 'silver', atPercent: 70 });
  assert.equal(challenge.completed, false);
  assert.equal(challenge.previousWeek, null);
});

test('heavy plans are capped honestly and the planned count stays visible', () => {
  const sessions: StudySession[] = [];
  for (let i = 0; i < 35; i++) {
    const day = `2026-12-${19 + (i % 7)}`;
    sessions.push(s(`s${i}`, day, i < 14 ? { spacedReviewOf: `o${i}` } : {}));
  }
  const challenge = buildWeeklyChallenge({ sessions, today: '2026-12-19', daysOff: [] });
  assert.equal(challenge.plannedSessions, 35);
  assert.equal(goalOf(challenge, 'sessions')?.target, WEEKLY_SESSIONS_CAP);
  assert.equal(goalOf(challenge, 'sessions')?.planned, 35);
  assert.equal(goalOf(challenge, 'sessions')?.capped, true);
  assert.equal(goalOf(challenge, 'active-days')?.target, WEEKLY_ACTIVE_DAYS_CAP);
  assert.equal(goalOf(challenge, 'active-days')?.planned, 7);
  assert.equal(goalOf(challenge, 'quizzes')?.target, WEEKLY_QUIZZES_CAP);
  assert.equal(goalOf(challenge, 'reviews')?.target, WEEKLY_REVIEWS_CAP);
  assert.equal(goalOf(challenge, 'reviews')?.planned, 14);
  assert.equal(challenge.daysLeft, 7);
});

test('progress counts completions in the week only: overdue, legacy, future, duplicates', () => {
  const challenge = buildWeeklyChallenge({
    sessions: [
      s('planned-1', '2026-12-21'),
      s('planned-2', '2026-12-22'),
      s('planned-3', '2026-12-23'),
      // متأجلة من الأسبوع اللي فات وخلصت الأسبوع ده: بتتحسب إتمام الأسبوع ده
      done('overdue', '2026-12-14', '2026-12-21'),
      // متجدولة الأسبوع ده وخلصت بدري الأسبوع اللي فات: مش إتمام الأسبوع ده
      done('early', '2026-12-22', '2026-12-18'),
      // إتمام بتاريخ مستقبلي بيانات بايظة: ما يتحسبش
      done('future', '2026-12-23', '2026-12-24'),
      // جلسة قديمة من غير completedAt: تاريخها المجدول هو يوم الإتمام
      s('legacy', '2026-12-20', { isCompleted: true }),
      // تكرار id ما يعدّش مرتين
      done('overdue', '2026-12-14', '2026-12-21')
    ],
    today: '2026-12-23',
    daysOff: [5]
  });
  assert.equal(challenge.plannedSessions, 6);
  assert.equal(goalOf(challenge, 'sessions')?.current, 2);
  assert.equal(goalOf(challenge, 'active-days')?.current, 2);
});

test('quizzes count attempts taken, never scores, in both guardian states', () => {
  const sessions = ['2026-12-21', '2026-12-21', '2026-12-22', '2026-12-22', '2026-12-23', '2026-12-23'].map((d, i) => s(`q${i}`, d));
  const results = (correct: number): QuizResult[] => [
    // محاكاة واحدة: نتيجتين بنفس attemptId بتتعد اختبار واحد
    quiz('2026-12-21T10:00:00.000Z', { correct, attemptId: 'sim-1' }),
    quiz('2026-12-21T10:05:00.000Z', { correct, lessonId: 'lesson-2', attemptId: 'sim-1' }),
    quiz('2026-12-22T10:00:00.000Z', { correct }),
    // بره الأسبوع وبايظة ومستقبلية: ما بتتعدش
    quiz('2026-12-18T10:00:00.000Z', { correct }),
    quiz('2026-12-24T10:00:00.000Z', { correct }),
    quiz('مش تاريخ', { correct }),
    quiz('2026-12-22T11:00:00.000Z', { correct: 0, total: 0 })
  ];
  const gated = buildWeeklyChallenge({
    sessions, quizResults: results(0), today: '2026-12-23', daysOff: [5],
    guardianReportingInPlan: true
  });
  const ungated = buildWeeklyChallenge({
    sessions, quizResults: results(5), today: '2026-12-23', daysOff: [5],
    guardianReportingInPlan: false
  });
  assert.equal(goalOf(gated, 'quizzes')?.current, 2);
  // الدرجة ما بتغيّرش أي رقم، وبوابة ولي الأمر ما بتغيّرش الأهداف
  assert.deepEqual(gated.goals, ungated.goals);
  assert.equal(gated.percent, ungated.percent);
  for (const challenge of [gated, ungated]) {
    const text = weeklyChallengeShareText(challenge, true);
    assert.ok(!/درجة|صح من|نسبة ضعف/.test(text), text);
    assert.ok(!/correct|score|weak/i.test(weeklyChallengeShareText(challenge, false)));
  }
});

test('level thresholds are honest at every boundary', () => {
  assert.equal(weeklyLevelFor(0), 'none');
  assert.equal(weeklyLevelFor(39), 'none');
  assert.equal(weeklyLevelFor(40), 'bronze');
  assert.equal(weeklyLevelFor(69), 'bronze');
  assert.equal(weeklyLevelFor(70), 'silver');
  assert.equal(weeklyLevelFor(89), 'silver');
  assert.equal(weeklyLevelFor(90), 'gold');
  assert.equal(weeklyLevelFor(100), 'gold');
  assert.equal(weeklyLevelFor(Number.NaN), 'none');
});

test('all goals done completes the challenge at gold', () => {
  const challenge = buildWeeklyChallenge({
    sessions: [done('a', '2026-12-19'), done('b', '2026-12-19'), done('c', '2026-12-19')],
    quizResults: [quiz('2026-12-19T10:00:00.000Z')],
    today: '2026-12-19',
    daysOff: [5]
  });
  assert.equal(challenge.status, 'completed');
  assert.equal(challenge.completed, true);
  assert.equal(challenge.percent, 100);
  assert.equal(challenge.level, 'gold');
  assert.equal(challenge.nextLevel, null);
  const text = weeklyChallengeShareText(challenge, true);
  assert.match(text, /تحدي الأسبوع/);
  assert.match(text, /ذهبي/);
  assert.match(text, /جلسات مخلّصة: 3 من 3/);
});

test('rest days are outside the study-days target and flagged today', () => {
  const sessions = [
    s('a', '2026-12-21'),
    s('b', '2026-12-22'),
    // جلسة متجدولة يوم الراحة نفسه: ما بتزوّدش هدف أيام المذاكرة
    s('rest-day-session', '2026-12-25')
  ];
  const friday = buildWeeklyChallenge({ sessions, today: '2026-12-25', daysOff: [5] });
  assert.equal(friday.isRestToday, true);
  assert.equal(friday.restDaysThisWeek, 1);
  assert.equal(friday.daysLeft, 1);
  assert.equal(goalOf(friday, 'active-days')?.target, 2);
  assert.equal(goalOf(friday, 'active-days')?.planned, 2);

  // مذاكرة فعلية في يوم راحة بتتحسب للطالب، محصورة في الهدف
  const studiedOnRest = buildWeeklyChallenge({
    sessions: [
      done('a', '2026-12-21'),
      done('b', '2026-12-22'),
      done('rest-day-session', '2026-12-25')
    ],
    today: '2026-12-25',
    daysOff: [5]
  });
  assert.equal(goalOf(studiedOnRest, 'active-days')?.current, 2);
});

test('previous week result uses that week only, late completions do not rewrite it', () => {
  const challenge = buildWeeklyChallenge({
    sessions: [
      // الأسبوع اللي فات (السبت 12 للجمعة 18): 4 جلسات، خلص 2 في معادهم
      done('p1', '2026-12-14'),
      done('p2', '2026-12-14'),
      s('p3', '2026-12-15'),
      // خلصت متأخر الأسبوع ده: إتمام الأسبوع ده، مش نتيجة اللي فات
      done('p4', '2026-12-15', '2026-12-23'),
      s('c1', '2026-12-23'),
      s('c2', '2026-12-24')
    ],
    quizResults: [quiz('2026-12-14T10:00:00.000Z')],
    today: '2026-12-23',
    daysOff: [5]
  });
  assert.deepEqual(challenge.previousWeek, {
    weekStart: '2026-12-12',
    weekEnd: '2026-12-18',
    percent: 50,
    level: 'bronze',
    sessionsDone: 2,
    sessionsTarget: 4
  });
  assert.equal(goalOf(challenge, 'sessions')?.current, 1);
});

test('no plan, empty week, and malformed data are explicit and safe', () => {
  const noPlan = buildWeeklyChallenge({ sessions: null, today: '2026-12-23' });
  assert.equal(noPlan.status, 'no-plan');
  assert.deepEqual(noPlan.goals, []);
  assert.match(weeklyChallengeShareText(noPlan, true), /مفيش خطة/);

  const emptyWeek = buildWeeklyChallenge({
    sessions: [s('next-week', '2026-12-28')],
    today: '2026-12-23',
    daysOff: [5]
  });
  assert.equal(emptyWeek.status, 'empty-week');
  assert.deepEqual(emptyWeek.goals, []);
  assert.equal(emptyWeek.plannedSessions, 0);
  assert.match(weeklyChallengeShareText(emptyWeek, true), /مفيش جلسات/);

  const malformed = buildWeeklyChallenge({
    sessions: [null, undefined, {}, s('ok', '2026-12-23'), s('bad-date', 'مش تاريخ')] as never,
    quizResults: [null, {}, { lessonId: '', total: 5, at: '2026-12-23T10:00:00.000Z' }] as never,
    today: '2026-12-23',
    daysOff: [5, 5, 9, -1, 'x'] as never
  });
  assert.equal(malformed.status, 'active');
  assert.equal(malformed.plannedSessions, 1);
  assert.equal(malformed.restDaysThisWeek, 1);
  assert.equal(goalOf(malformed, 'quizzes')?.current, 0);

  const badToday = buildWeeklyChallenge({ sessions: [s('a', '2026-12-23')], today: 'بايظ' });
  assert.equal(badToday.status, 'no-plan');
  assert.equal(badToday.weekStart, '');
  assert.equal(badToday.daysLeft, 0);

  const garbage = buildWeeklyChallenge(null as never);
  assert.equal(garbage.status, 'no-plan');
  assert.deepEqual(garbage.goals, []);
});

test('week bounds hold on Sunday and streak and badges ride along', () => {
  const challenge = buildWeeklyChallenge({
    sessions: [
      done('sat', '2026-12-19'),
      done('sun', '2026-12-20'),
      s('mon', '2026-12-21')
    ],
    today: '2026-12-20',
    daysOff: [5]
  });
  assert.equal(challenge.weekStart, '2026-12-19');
  assert.equal(challenge.weekEnd, '2026-12-25');
  assert.equal(challenge.daysLeft, 6);
  assert.equal(challenge.streakDays, 2);
  assert.ok(challenge.badgesEarned >= 1);
  assert.match(weeklyChallengeShareText(challenge, true), /سلسلة المذاكرة: يومين/);
});
