import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDailyQuest, longestStreakDays } from '../src/lib/dailyQuest.ts';
import { weaknessAudience } from '../src/lib/lessonWeakness.ts';
import type { QuizResult, StudySession } from '../src/types/index.ts';

// 2026-12-21 الاتنين، 25 الجمعة. اختيار المهمة حتمي من التاريخ، فالتواريخ
// دي ثابتة: 21 مراجعة لو فيه مراجعة مستحقة، 22 اختبار، 23 جلسات.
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

test('quest selection is deterministic and stable while the student progresses', () => {
  const today = '2026-12-23';
  const open = [s('a', today), s('b', today), s('c', today)];
  const first = buildDailyQuest({ sessions: open, today });
  const again = buildDailyQuest({ sessions: open, today });
  assert.deepEqual(first.quest, again.quest);
  assert.equal(first.quest.kind, 'sessions');
  assert.equal(first.quest.target, 2);
  // إتمام جلسة بيحرّك التقدم بس، مش بيبدّل المهمة في نص اليوم
  const progressed = buildDailyQuest({
    sessions: [done('a', today), s('b', today), s('c', today)],
    today
  });
  assert.equal(progressed.quest.kind, 'sessions');
  assert.equal(progressed.quest.current, 1);
  assert.equal(progressed.quest.percent, 50);
  assert.equal(progressed.quest.status, 'active');
});

test('sessions quest: target capped at 2, completion at the boundary, overflow capped', () => {
  const today = '2026-12-23';
  const one = buildDailyQuest({ sessions: [s('a', today)], today });
  assert.equal(one.quest.target, 1);
  const finished = buildDailyQuest({
    sessions: [done('a', today), done('b', today), done('c', today)],
    today
  });
  assert.equal(finished.quest.current, 2);
  assert.equal(finished.quest.remaining, 0);
  assert.equal(finished.quest.percent, 100);
  assert.equal(finished.quest.status, 'completed');
  assert.equal(finished.quest.completed, true);
});

test('sessions quest counts real completion today, including overdue and legacy sessions', () => {
  const today = '2026-12-23';
  const r = buildDailyQuest({
    sessions: [
      s('a', today),
      s('b', today),
      // متأجلة من امبارح وخلصت النهارده: إنجاز حقيقي بيتحسب
      done('old', '2026-12-22', today),
      // قديمة من غير completedAt: تاريخها هو يوم إتمامها
      s('legacy', today, { isCompleted: true }),
      // خلصت امبارح: مش من مهمة النهارده
      done('yesterday', '2026-12-22')
    ],
    today
  });
  assert.equal(r.quest.kind, 'sessions');
  assert.equal(r.quest.current, 2);
  assert.equal(r.quest.completed, true);
});

test('review quest only when a spaced review is due today, progress from reviews done today', () => {
  const today = '2026-12-21';
  const due = [
    s('a', today),
    s('r1', today, { kind: 'revision', spacedReviewOf: 'x', reviewOffsetDays: 3 }),
    s('r2', today, { kind: 'revision', spacedReviewOf: 'y', reviewOffsetDays: 7 })
  ];
  const r = buildDailyQuest({ sessions: due, today });
  assert.equal(r.quest.kind, 'review');
  assert.equal(r.quest.target, 2);
  assert.equal(r.quest.reviewsDueToday, 2);
  // جلسة عادية مخلّصة ما بتقدّمش مهمة المراجعة
  const partial = buildDailyQuest({
    sessions: [done('a', today), due[1], done('r2', today, today, { kind: 'revision', spacedReviewOf: 'y' })],
    today
  });
  assert.equal(partial.quest.current, 1);
  // من غير مراجعة مستحقة النهارده، مهمة المراجعة مش في الاختيار أصلاً
  const noReview = buildDailyQuest({ sessions: [s('a', today), s('b', today)], today });
  assert.notEqual(noReview.quest.kind, 'review');
});

test('quiz quest counts a quiz taken today in Cairo time, whatever the score', () => {
  const today = '2026-12-22';
  const sessions = [s('a', today), s('b', today)];
  const none = buildDailyQuest({ sessions, quizResults: [], today });
  assert.equal(none.quest.kind, 'quiz');
  assert.equal(none.quest.current, 0);
  // 22:30 UTC في ديسمبر = 00:30 تاني يوم في القاهرة، فدي نتيجة النهارده
  const afterMidnightCairo = buildDailyQuest({
    sessions,
    quizResults: [quiz('2026-12-21T22:30:00.000Z', { correct: 0 })],
    today
  });
  assert.equal(afterMidnightCairo.quest.current, 1);
  assert.equal(afterMidnightCairo.quest.completed, true);
  // نتيجة امبارح ما بتخلّصش مهمة النهارده
  const yesterday = buildDailyQuest({
    sessions,
    quizResults: [quiz('2026-12-21T10:00:00.000Z')],
    today
  });
  assert.equal(yesterday.quest.current, 0);
});

test('guardian plan: quest and badges never carry a quiz score or weakness percent', () => {
  const today = '2026-12-22';
  const sessions = [done('a', today), s('b', today)];
  // باقة فيها تقارير ولي الأمر: النتيجة بتروح لولي الأمر بس
  const now = Date.parse('2026-12-22T10:00:00Z');
  const future = '2027-06-01T00:00:00Z';
  assert.equal(weaknessAudience({ subscriptionPlan: 'Elite', subscriptionExpiryDate: future }, now), 'guardian');
  assert.equal(weaknessAudience({ subscriptionPlan: 'Free' }, now), 'student');
  const weak = buildDailyQuest({
    sessions,
    quizResults: [quiz('2026-12-22T10:00:00.000Z', { correct: 1, total: 5 })],
    today
  });
  const perfect = buildDailyQuest({
    sessions,
    quizResults: [quiz('2026-12-22T10:00:00.000Z', { correct: 5, total: 5 })],
    today
  });
  // تغيير الدرجة ما بيغيّرش أي حاجة في المخرجات، فمفيش تسريب ممكن
  assert.deepEqual(weak, perfect);
  const serialized = JSON.stringify(weak);
  for (const leak of ['correct', 'percent":20', 'weak', 'score']) {
    assert.equal(serialized.includes(leak), false, `leaked ${leak}`);
  }
  assert.equal(weak.quest.completed, true);
});

test('rest day, empty day and no plan are explicit empty states, badges still real', () => {
  const plan = [done('a', '2026-12-24'), s('b', '2026-12-26')];
  // الجمعة 2026-12-25 يوم راحة ومفيش جلسات
  const rest = buildDailyQuest({ sessions: plan, today: '2026-12-25', daysOff: [5] });
  assert.equal(rest.quest.status, 'rest');
  assert.equal(rest.quest.kind, null);
  assert.equal(rest.quest.target, 0);
  // يوم عادي من غير جلسات متجدولة: مش راحة ومش مهمة مخترعة
  const empty = buildDailyQuest({ sessions: plan, today: '2026-12-27', daysOff: [5] });
  assert.equal(empty.quest.status, 'empty-day');
  assert.equal(empty.quest.kind, null);
  // مفيش خطة أصلاً، بس شارة أول اختبار من بيانات حقيقية بتفضل
  const noPlan = buildDailyQuest({
    sessions: null,
    quizResults: [quiz('2026-12-20T10:00:00.000Z')],
    today: '2026-12-21'
  });
  assert.equal(noPlan.quest.status, 'no-plan');
  assert.deepEqual(noPlan.earnedBadges.map(b => b.id), ['first-quiz']);
  // خطة فاضية المصفوفة: يوم فاضي مش «مفيش خطة»
  const emptyPlan = buildDailyQuest({ sessions: [], today: '2026-12-21' });
  assert.equal(emptyPlan.quest.status, 'empty-day');
});

test('all of today done completes a sessions quest; a quiz quest stays achievable', () => {
  const sessionsDay = '2026-12-23';
  const allDone = buildDailyQuest({
    sessions: [done('a', sessionsDay), done('b', sessionsDay)],
    today: sessionsDay
  });
  assert.equal(allDone.quest.status, 'completed');
  // يوم الاختبار: الجلسات خلصت والاختبار لسه متاح من الجلسة المخلّصة
  const quizDay = '2026-12-22';
  const quizOpen = buildDailyQuest({
    sessions: [done('a', quizDay), done('b', quizDay)],
    today: quizDay
  });
  assert.equal(quizOpen.quest.kind, 'quiz');
  assert.equal(quizOpen.quest.status, 'active');
});

test('badges: first session, 25 sessions and review thresholds at the boundary', () => {
  const today = '2026-12-23';
  const none = buildDailyQuest({ sessions: [s('a', today)], today });
  assert.equal(none.earnedBadges.length, 0);
  assert.equal(none.nextBadge?.id, 'first-session');

  const first = buildDailyQuest({ sessions: [done('a', today)], today });
  assert.ok(first.earnedBadges.some(b => b.id === 'first-session'));
  assert.equal(first.badges.find(b => b.id === 'sessions-25')?.current, 1);

  const many = Array.from({ length: 24 }, (_, i) => done(`s${i}`, '2026-12-01'));
  const at24 = buildDailyQuest({ sessions: many, today });
  assert.equal(at24.badges.find(b => b.id === 'sessions-25')?.earned, false);
  const at25 = buildDailyQuest({ sessions: [...many, done('s24', '2026-12-01')], today });
  assert.equal(at25.badges.find(b => b.id === 'sessions-25')?.earned, true);
  assert.equal(at25.badges.find(b => b.id === 'sessions-25')?.current, 25);

  const review = buildDailyQuest({
    sessions: [done('r', today, today, { kind: 'revision', spacedReviewOf: 'x' })],
    today
  });
  assert.ok(review.earnedBadges.some(b => b.id === 'first-review'));
  assert.equal(review.completedReviews, 1);
});

test('badges: quiz counts at 1 and 10, malformed attempts do not count', () => {
  const today = '2026-12-23';
  const sessions = [s('a', today)];
  const nine = Array.from({ length: 9 }, (_, i) =>
    quiz(`2026-12-1${i}T10:00:00.000Z`, { lessonId: `l${i}` })
  );
  const at9 = buildDailyQuest({ sessions, quizResults: nine, today });
  assert.equal(at9.quizzesTaken, 9);
  assert.equal(at9.badges.find(b => b.id === 'first-quiz')?.earned, true);
  assert.equal(at9.badges.find(b => b.id === 'quiz-10')?.earned, false);
  const at10 = buildDailyQuest({
    sessions,
    quizResults: [...nine, quiz('2026-12-20T10:00:00.000Z', { lessonId: 'l9' })],
    today
  });
  assert.equal(at10.badges.find(b => b.id === 'quiz-10')?.earned, true);

  const malformed = buildDailyQuest({
    sessions,
    quizResults: [
      quiz('مش تاريخ'),
      quiz('2026-12-20T10:00:00.000Z', { lessonId: '  ' }),
      quiz('2026-12-20T10:00:00.000Z', { total: 0 }),
      quiz('2026-12-20T10:00:00.000Z', { total: Number.NaN }),
      null as unknown as QuizResult
    ],
    today
  });
  assert.equal(malformed.quizzesTaken, 0);
  assert.equal(malformed.earnedBadges.length, 0);
});

test('streak badges use the longest real run, rest days neutral, badge survives a break', () => {
  const today = '2026-12-23';
  // ٧ أيام نشاط حوالين جمعة راحة (25 ديسمبر 2026): 22 و23 و24 و26 و27 و28 و29
  const week = ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29']
    .map((d, i) => done(`d${i}`, d));
  assert.equal(longestStreakDays(week, [5]), 7);
  const r = buildDailyQuest({ sessions: [...week, s('now', today)], today: '2027-01-10', daysOff: [5] });
  assert.equal(r.longestStreak, 7);
  assert.equal(r.badges.find(b => b.id === 'streak-7')?.earned, true);
  assert.equal(r.badges.find(b => b.id === 'streak-14')?.earned, false);
  assert.equal(r.badges.find(b => b.id === 'streak-14')?.current, 7);
  // يومين فايتين ورا بعض بيكسروا السلسلة التاريخية
  const broken = ['2026-12-01', '2026-12-02', '2026-12-05', '2026-12-06']
    .map((d, i) => done(`b${i}`, d));
  assert.equal(longestStreakDays(broken, []), 2);
  // يوم فايت واحد بعد ٣ أيام نشاط بيغطيه التجميد مرة واحدة
  const frozen = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-05', '2026-12-06']
    .map((d, i) => done(`f${i}`, d));
  assert.equal(longestStreakDays(frozen, []), 5);
  // قبل ٣ أيام مفيش تجميد
  const short = ['2026-12-01', '2026-12-02', '2026-12-04'].map((d, i) => done(`h${i}`, d));
  assert.equal(longestStreakDays(short, []), 2);
});

test('next badge is the closest unearned one, null when everything is earned', () => {
  const today = '2026-12-23';
  const r = buildDailyQuest({
    sessions: [done('a', '2026-12-21'), done('b', '2026-12-22'), s('c', today)],
    quizResults: [quiz('2026-12-22T10:00:00.000Z')],
    today
  });
  // سلسلة يومين من ٣ أقرب من ٢ جلسة من ٢٥ واختبار من ١٠
  assert.equal(r.nextBadge?.id, 'streak-3');
  assert.equal(r.nextBadge?.current, 2);

  const everything = buildDailyQuest({
    sessions: [
      ...Array.from({ length: 30 }, (_, i) =>
        done(`d${i}`, `2026-11-${`${i + 1}`.padStart(2, '0')}`)
      ),
      done('r', '2026-12-01', '2026-12-01', { kind: 'revision', spacedReviewOf: 'x' })
    ],
    quizResults: Array.from({ length: 10 }, (_, i) =>
      quiz('2026-12-01T10:00:00.000Z', { lessonId: `l${i}` })
    ),
    today: '2026-12-02'
  });
  assert.equal(everything.earnedBadges.length, everything.badges.length);
  assert.equal(everything.nextBadge, null);
});

test('malformed data never throws and never invents progress', () => {
  const today = '2026-12-23';
  const r = buildDailyQuest({
    sessions: [
      null,
      undefined,
      { isCompleted: true, date: 'بايظ', completedAt: '2026-02-30' },
      s('a', today)
    ] as unknown as StudySession[],
    quizResults: 'مش مصفوفة' as unknown as QuizResult[],
    today,
    daysOff: [99, -1, Number.NaN] as number[]
  });
  assert.equal(r.quest.kind, 'sessions');
  assert.equal(r.quest.current, 0);
  assert.equal(r.quizzesTaken, 0);
  // تاريخ نهارده بايظ: حالة مفيش خطة صريحة بدل حساب على تاريخ مخترع
  const badToday = buildDailyQuest({ sessions: [s('a', today)], today: '23/12/2026' });
  assert.equal(badToday.quest.status, 'no-plan');
  assert.equal(badToday.quest.kind, null);
  // مدخل فاضي خالص
  const empty = buildDailyQuest({ today });
  assert.equal(empty.quest.status, 'no-plan');
  assert.equal(empty.badges.length, 9);
  assert.equal(longestStreakDays(null), 0);
  assert.equal(longestStreakDays(undefined, null), 0);
});
