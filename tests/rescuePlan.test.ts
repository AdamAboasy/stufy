import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRescuePlan } from '../src/lib/rescuePlan.ts';
import type { GeneratedPlan, QuizResult, StudySession } from '../src/types/index.ts';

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
const plan = (sessions: StudySession[], dailyMinutes = 120, examDate = '2027-02-01'): GeneratedPlan =>
  ({ id: 'p', examDate, dailyMinutes, startDate: '2026-12-01', sessions } as unknown as GeneratedPlan);
const quiz = (lessonTitle: string, correct: number, total = 10): QuizResult => ({
  lessonId: `book|${lessonTitle}`, lessonTitle, correct, total, at: '2026-12-20T10:00:00Z'
});
const ids = (p: GeneratedPlan) => p.sessions.map(x => x.id).sort();
const dateOf = (p: GeneratedPlan, id: string) => p.sessions.find(x => x.id === id)!.date;

test('already ok: no overdue, no weak, exam far -> not needed, plan untouched', () => {
  const p = plan([s('a', '2026-12-21'), s('b', '2026-12-22')]);
  const r = buildRescuePlan({ plan: p, today: TODAY, daysOff: [5], quizResults: [quiz('a', 9)] });
  assert.equal(r.needed, false);
  assert.deepEqual(r.triggers, []);
  assert.equal(r.changed, false);
  assert.equal(r.plan, p);
});

test('empty and broken input never throws and never invents a plan', () => {
  assert.equal(buildRescuePlan({ plan: null, today: TODAY }).needed, false);
  assert.equal(buildRescuePlan({ plan: plan([]), today: TODAY }).needed, false);
  assert.equal(buildRescuePlan({ plan: plan([s('a', '2026-12-01')]), today: 'مش تاريخ' }).needed, false);
  const done = plan([s('a', '2026-12-01', 40, { isCompleted: true })]);
  assert.equal(buildRescuePlan({ plan: done, today: TODAY, daysOff: [] }).needed, false);
});

test('priority order: overdue first, then weakest, then due spaced review', () => {
  const p = plan([
    s('overdue', '2026-12-18', 60),
    s('weakish', '2027-01-05', 60, { titleAr: 'فيزياء، الحركة: السرعة', title: 'speed' }),
    s('weakest', '2027-01-06', 60, { titleAr: 'فيزياء، الحركة: العجلة', title: 'accel' }),
    s('sr', '2026-12-23', 20, { kind: 'revision', spacedReviewOf: 'x' })
  ], 60);
  const r = buildRescuePlan({
    plan: p, today: TODAY, daysOff: [5],
    quizResults: [quiz('السرعة', 6), quiz('العجلة', 3)]
  });
  assert.equal(r.needed, true);
  assert.deepEqual(r.placed.map(i => i.sessionId), ['overdue', 'weakest', 'weakish', 'sr']);
  assert.deepEqual(r.placed.map(i => i.toDate), ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']);
  assert.deepEqual(r.placed[1].reasons, ['weak']);
  assert.equal(r.placed[1].weakPercent, 30);
  assert.deepEqual(r.placed[3].reasons, ['review-due']);
});

test('daily cap and rest days are respected; displaced session moves after the window', () => {
  const p = plan([
    s('overdue', '2026-12-19', 100),
    s('today-normal', '2026-12-21', 100),
    s('later', '2026-12-28', 100)
  ], 120);
  const r = buildRescuePlan({ plan: p, today: TODAY, daysOff: [5] });
  assert.equal(dateOf(r.plan, 'overdue'), '2026-12-21');
  // الجلسة العادية ملقتش مكان في الأسبوع (كل يوم يا مليان يا راحة بعد ما اتحطت الأولوية)
  // فاترحّلت لأقرب يوم مذاكرة بعد الأسبوع فيه مكان
  assert.ok(dateOf(r.plan, 'today-normal') > '2026-12-27');
  assert.equal(r.displaced.length, 1);
  assert.equal(r.displaced[0].sessionId, 'today-normal');
  for (const day of r.days) {
    assert.ok(day.totalMinutes <= 120, `${day.date} over cap`);
    if (day.isRestDay) assert.equal(day.items.length, 0);
  }
  assert.equal(r.days.find(d => d.date === '2026-12-25')!.isRestDay, true);
  assert.deepEqual(ids(r.plan), ids(p));
});

test('no session is lost or duplicated, completed and mock stay put', () => {
  const p = plan([
    s('done', '2026-12-21', 40, { isCompleted: true }),
    s('mock', '2026-12-24', 90, { kind: 'mock' }),
    s('overdue', '2026-12-17', 80),
    s('n1', '2026-12-21', 80),
    s('n2', '2026-12-22', 80),
    s('n3', '2026-12-29', 80)
  ], 120);
  const r = buildRescuePlan({ plan: p, today: TODAY, daysOff: [5] });
  assert.deepEqual(ids(r.plan), ids(p));
  assert.equal(new Set(ids(r.plan)).size, p.sessions.length);
  assert.equal(dateOf(r.plan, 'done'), '2026-12-21');
  assert.equal(dateOf(r.plan, 'mock'), '2026-12-24');
  // النهارده فيه ٤٠ مخلّصة، فالمتأجلة ٨٠ تدخل وتكمل السقف بالظبط
  assert.equal(dateOf(r.plan, 'overdue'), '2026-12-21');
});

test('weak lesson without an upcoming session is reported, not invented', () => {
  const p = plan([s('overdue', '2026-12-19'), s('other', '2026-12-22')]);
  const r = buildRescuePlan({
    plan: p, today: TODAY, daysOff: [5],
    quizResults: [quiz('درس مش في الخطة', 2)]
  });
  assert.equal(r.unmatchedWeak.length, 1);
  assert.equal(r.unmatchedWeak[0].lessonTitle, 'درس مش في الخطة');
  assert.deepEqual(ids(r.plan), ids(p));
});

test('weak session beyond the pull horizon is not dragged in', () => {
  const p = plan([
    s('far-weak', '2027-01-20', 60, { titleAr: 'كيمياء: الروابط', title: 'bonds' })
  ]);
  const r = buildRescuePlan({
    plan: p, today: TODAY, daysOff: [5], quizResults: [quiz('الروابط', 4)]
  });
  assert.equal(r.needed, false);
  assert.equal(r.unmatchedWeak.length, 1);
  assert.equal(r.changed, false);
});

test('exam proximity triggers rescue and the window stops before the exam', () => {
  const p = plan([
    s('weak', '2026-12-30', 60, { titleAr: 'أحياء: الخلية', title: 'cell' }),
    s('normal', '2026-12-22', 60)
  ], 120, '2026-12-31');
  const r = buildRescuePlan({
    plan: p, today: TODAY, daysOff: [5], quizResults: [quiz('الخلية', 5)]
  });
  assert.ok(r.triggers.includes('exam-soon'));
  assert.equal(r.examDaysLeft, 10);
  assert.equal(r.windowEnd, '2026-12-27');
  assert.ok(dateOf(r.plan, 'weak') <= r.windowEnd);
  for (const x of r.plan.sessions) assert.ok(x.date < '2026-12-31');
});

test('exam within the week truncates the window to the day before it', () => {
  const p = plan([s('overdue', '2026-12-19', 60), s('n', '2026-12-22', 60)], 120, '2026-12-24');
  const r = buildRescuePlan({ plan: p, today: TODAY, daysOff: [] });
  assert.equal(r.windowEnd, '2026-12-23');
  assert.equal(dateOf(r.plan, 'overdue'), '2026-12-21');
  for (const x of r.plan.sessions) assert.ok(x.date < '2026-12-24');
});

test('candidates that cannot fit stay in place and are reported', () => {
  // أسبوع كله راحة ما عدا النهارده، وسقف ٦٠: متأجلتين ٦٠، واحدة بس تدخل
  const p = plan([s('o1', '2026-12-18', 60), s('o2', '2026-12-19', 60)], 60);
  const r = buildRescuePlan({ plan: p, today: TODAY, daysOff: [0, 2, 3, 4, 5, 6] });
  assert.equal(r.placed.length, 1);
  assert.equal(r.notFitted.length, 1);
  assert.equal(r.notFitted[0].sessionId, 'o2');
  assert.equal(dateOf(r.plan, 'o2'), '2026-12-19');
  assert.deepEqual(ids(r.plan), ids(p));
});

test('unknown daysOff: only days already in the plan are used', () => {
  const p = plan([s('overdue', '2026-12-19', 60), s('n', '2026-12-23', 60)], 60);
  const r = buildRescuePlan({ plan: p, today: TODAY });
  // ٢١ و٢٢ مش أيام خطة، فالمتأجلة بتروح ٢٣ وبتزحزح العادية
  assert.equal(dateOf(r.plan, 'overdue'), '2026-12-23');
  assert.ok(dateOf(r.plan, 'n') > '2026-12-27' || r.overflowDays.length > 0);
  assert.deepEqual(ids(r.plan), ids(p));
});

test('early warning status is a trigger even before sessions go overdue', () => {
  const p = plan([
    s('weak', '2026-12-28', 60, { titleAr: 'رياضيات: التفاضل', title: 'calc' })
  ]);
  const warning = { isStopped: true, isBehind: false } as never;
  const r = buildRescuePlan({
    plan: p, today: TODAY, daysOff: [5], quizResults: [quiz('التفاضل', 4)], warning
  });
  assert.ok(r.triggers.includes('stopped'));
  assert.equal(r.needed, true);
  assert.equal(dateOf(r.plan, 'weak'), '2026-12-21');
});

test('a session that is both overdue and weak carries both reasons, overdue first', () => {
  const p = plan([
    s('both', '2026-12-18', 60, { titleAr: 'عربي: النحو', title: 'grammar' }),
    s('future-weak', '2026-12-28', 60, { titleAr: 'عربي: النحو', title: 'grammar' })
  ], 60);
  const r = buildRescuePlan({
    plan: p, today: TODAY, daysOff: [5], quizResults: [quiz('النحو', 4)]
  });
  const item = r.placed.find(i => i.sessionId === 'future-weak')!;
  assert.deepEqual(item.reasons, ['weak']);
  assert.equal(r.placed[0].sessionId, 'both');
  assert.deepEqual(r.placed[0].reasons, ['overdue', 'weak']);
  assert.equal(r.placed[0].weakPercent, 40);
});
