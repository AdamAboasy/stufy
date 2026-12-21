import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLAN_CATALOG, PLAN_LIMITS, planLimits, planInfo } from '../src/lib/plans.ts';
import {
  cappedNotice,
  dayKey,
  questionsAr,
  emptyUsage,
  examAllowance,
  limitNotice,
  mergeUsage,
  monthKey,
  nextPlanOf,
  normalizeUsage,
  questionAllowance,
  tierSummary,
  weekKey,
  withExam,
  withQuestions
} from '../src/lib/tierGates.ts';

/** جمعة ١٨ ديسمبر ٢٠٢٦، ١٠ الصبح بالتوقيت المحلي */
const now = new Date(2026, 11, 18, 10, 0, 0);

test('the ladder: free 2/10/no exams, basic 4/60 a day/2 a month, pro unlimited + 1 a week, elite 3 a week', () => {
  assert.deepEqual(
    (['Free', 'Basic', 'Pro', 'Elite VIP', 'Elite'] as const).map(id => [
      id,
      PLAN_LIMITS[id].maxSubjects,
      PLAN_LIMITS[id].maxQuestionsPerLesson,
      PLAN_LIMITS[id].maxQuestionsPerDay,
      PLAN_LIMITS[id].maxExamsPerMonth,
      PLAN_LIMITS[id].maxExamsPerWeek
    ]),
    [
      ['Free', 2, 10, Infinity, 0, 0],
      ['Basic', 4, Infinity, 60, 2, Infinity],
      ['Pro', Infinity, Infinity, Infinity, Infinity, 1],
      // VIP باقة قديمة: حد الـ8 مواد زي ما هو، والباقي زي بطل
      ['Elite VIP', 8, Infinity, Infinity, Infinity, 3],
      ['Elite', Infinity, Infinity, Infinity, Infinity, 3]
    ]
  );
  // حساب ولي الأمر والتقارير لبطل، ولـVIP القديمة كمان: «٨ مواد بس، وغير كده زي بطل»
  assert.deepEqual(
    (['Free', 'Basic', 'Pro', 'Elite VIP', 'Elite'] as const).map(id => PLAN_LIMITS[id].parentReports),
    [false, false, false, true, true]
  );
});

test('subject limits in the catalog come from the same table (no second copy of the number)', () => {
  for (const plan of PLAN_CATALOG) {
    assert.equal(plan.maxSubjects, PLAN_LIMITS[plan.id].maxSubjects, plan.id);
  }
});

test('planLimits applies the effective plan: an expired paid plan falls back to Free', () => {
  const expired = { subscriptionPlan: 'Pro' as const, subscriptionExpiryDate: '2026-12-01T00:00:00.000Z' };
  assert.equal(planLimits(expired, now.getTime()).maxQuestionsPerLesson, 10);
  const live = { subscriptionPlan: 'Pro' as const, subscriptionExpiryDate: '2027-01-01T00:00:00.000Z' };
  assert.equal(planLimits(live, now.getTime()).maxQuestionsPerDay, Infinity);
});

test('the week starts on Saturday, the day and month follow the local calendar', () => {
  assert.equal(dayKey(now), '2026-12-18');
  assert.equal(monthKey(now), '2026-12');
  // الجمعة ١٨ بتنتمي للأسبوع اللي بدأ السبت ١٢
  assert.equal(weekKey(now), '2026-12-12');
  // السبت ١٩ بيبدأ أسبوع جديد
  assert.equal(weekKey(new Date(2026, 11, 19, 0, 0, 0)), '2026-12-19');
  // الأحد ٢٠ لسه في نفس أسبوع السبت ١٩
  assert.equal(weekKey(new Date(2026, 11, 20, 23, 59, 0)), '2026-12-19');
});

test('a counter from an older period reads as zero, and garbage reads as zero', () => {
  const stale = {
    qDay: '2026-12-17',
    qCount: 40,
    examMonth: '2026-11',
    examMonthCount: 2,
    examWeek: '2026-12-05',
    examWeekCount: 3
  };
  assert.deepEqual(normalizeUsage(stale, now), emptyUsage(now));
  assert.deepEqual(normalizeUsage(null, now), emptyUsage(now));
  const broken = { qDay: '2026-12-18', qCount: -5, examMonth: '2026-12', examMonthCount: Number.NaN };
  const fixed = normalizeUsage(broken as never, now);
  assert.equal(fixed.qCount, 0);
  assert.equal(fixed.examMonthCount, 0);
});

test('free: the first 10 questions of a lesson, never more, with no daily cap', () => {
  const limits = PLAN_LIMITS.Free;
  const first = questionAllowance(limits, emptyUsage(now), 40, now);
  assert.equal(first.allowed, 10);
  assert.equal(first.reason, 'ok');
  assert.equal(first.dailyLeft, Infinity);
  // درس صغير: بناخد اللي فيه بس
  assert.equal(questionAllowance(limits, emptyUsage(now), 6, now).allowed, 6);
});

test('basic: 60 questions a day, counted across lessons', () => {
  const limits = PLAN_LIMITS.Basic;
  assert.equal(questionAllowance(limits, emptyUsage(now), 40, now).allowed, 40);
  const used = withQuestions(emptyUsage(now), 55, now);
  const left = questionAllowance(limits, used, 40, now);
  assert.equal(left.allowed, 5);
  assert.equal(left.dailyLeft, 5);
  const done = withQuestions(used, 5, now);
  const blocked = questionAllowance(limits, done, 40, now);
  assert.equal(blocked.allowed, 0);
  assert.equal(blocked.reason, 'daily-cap');
  // بكرة العدّاد بيرجع صفر لوحده
  const tomorrow = new Date(2026, 11, 19, 9, 0, 0);
  assert.equal(questionAllowance(limits, done, 40, tomorrow).allowed, 40);
});

test('pro and elite: every question in the lesson, no daily cap', () => {
  for (const plan of ['Pro', 'Elite VIP', 'Elite'] as const) {
    const many = withQuestions(emptyUsage(now), 500, now);
    const gate = questionAllowance(PLAN_LIMITS[plan], many, 40, now);
    assert.equal(gate.allowed, 40, plan);
    assert.equal(gate.reason, 'ok', plan);
  }
});

test('exams: free has none, basic 2 a month, pro 1 a week, elite and vip 3 a week', () => {
  const free = examAllowance(PLAN_LIMITS.Free, emptyUsage(now), now);
  assert.equal(free.allowed, false);
  assert.equal(free.reason, 'none-in-plan');

  // شاطر: 2 في الشهر
  assert.equal(examAllowance(PLAN_LIMITS.Basic, emptyUsage(now), now).allowed, true);
  const oneExam = withExam(emptyUsage(now), now);
  assert.equal(examAllowance(PLAN_LIMITS.Basic, oneExam, now).allowed, true);
  const twoExams = withExam(oneExam, now);
  const third = examAllowance(PLAN_LIMITS.Basic, twoExams, now);
  assert.equal(third.allowed, false);
  assert.equal(third.reason, 'monthly');
  // الشهر اللي بعده بيرجع من الأول، حتى لو نفس الأسبوع
  assert.equal(examAllowance(PLAN_LIMITS.Basic, twoExams, new Date(2027, 0, 2, 9, 0, 0)).allowed, true);

  // دحيح: امتحان واحد في الأسبوع
  const proOne = withExam(emptyUsage(now), now);
  const proSecond = examAllowance(PLAN_LIMITS.Pro, proOne, now);
  assert.equal(proSecond.allowed, false);
  assert.equal(proSecond.reason, 'weekly');
  // الأسبوع اللي بعده يفتح
  assert.equal(examAllowance(PLAN_LIMITS.Pro, proOne, new Date(2026, 11, 19, 9, 0, 0)).allowed, true);

  // بطل وVIP: 3 في الأسبوع
  for (const plan of ['Elite VIP', 'Elite'] as const) {
    let usage = emptyUsage(now);
    for (let i = 0; i < 3; i++) {
      assert.equal(examAllowance(PLAN_LIMITS[plan], usage, now).allowed, true, `${plan} exam ${i + 1}`);
      usage = withExam(usage, now);
    }
    const fourth = examAllowance(PLAN_LIMITS[plan], usage, now);
    assert.equal(fourth.allowed, false, plan);
    assert.equal(fourth.reason, 'weekly', plan);
  }
});

test('an exam started inside the allowance is not counted again, and the counter survives other question writes', () => {
  // الطالب بدأ امتحان وهو في الحدود: العدّاد بيتسجل مرة واحدة، وبعدها الأسئلة بتزيد لوحدها
  let usage = withExam(emptyUsage(now), now);
  usage = withQuestions(usage, 12, now);
  assert.equal(usage.examMonthCount, 1);
  assert.equal(usage.examWeekCount, 1);
  assert.equal(usage.qCount, 12);
});

test('merging server and device counters keeps the bigger number for the same period', () => {
  const server = { qDay: '2026-12-18', qCount: 10, examMonth: '2026-12', examMonthCount: 0, examWeek: '2026-12-12', examWeekCount: 0 };
  const device = { qDay: '2026-12-18', qCount: 18, examMonth: '2026-12', examMonthCount: 1, examWeek: '2026-12-12', examWeekCount: 1 };
  const merged = mergeUsage(server, device, now);
  assert.equal(merged.qCount, 18);
  assert.equal(merged.examMonthCount, 1);
  assert.equal(merged.examWeekCount, 1);
  // عدّاد من أسبوع فات مش بيأثر على الأسبوع الحالي
  const oldDevice = { ...device, examWeek: '2026-12-05', examWeekCount: 9 };
  assert.equal(mergeUsage(server, oldDevice, now).examWeekCount, 0);
});

test('the limit message names the next tier and what it opens, in both languages, with no em dash', () => {
  const free = limitNotice('Free', 'none-in-plan', true, now);
  assert.match(free, /الباقة المجانية/);
  assert.match(free, /شاطر/);
  assert.match(free, /60 سؤال/);
  assert.match(free, /10 أسئلة/);

  const basicDaily = limitNotice('Basic', 'daily-cap', true, now);
  assert.match(basicDaily, /60 سؤال/);
  assert.match(basicDaily, /دحيح/);

  const basicMonthly = limitNotice('Basic', 'monthly', true, now);
  assert.match(basicMonthly, /امتحانين في الشهر/);
  assert.match(basicMonthly, /امتحان في الأسبوع/);

  const proWeekly = limitNotice('Pro', 'weekly', true, now);
  assert.match(proWeekly, /بطل/);
  assert.match(proWeekly, /3 امتحانات في الأسبوع/);
  assert.match(proWeekly, /حساب ولي الأمر/);

  const english = limitNotice('Basic', 'monthly', false, now);
  assert.match(english, /2 exams a month/);
  assert.match(english, /Daheeh/);

  for (const text of [free, basicDaily, basicMonthly, proWeekly, english]) {
    assert.ok(!text.includes('\u2014'), 'no em dash in copy');
    assert.ok(!text.includes('—'), 'no em dash in copy');
  }
  // 'ok' مش حالة حد، فمفيش رسالة
  assert.equal(limitNotice('Basic', 'ok', true, now), '');
});

test('the in-quiz line explains a daily cap and stays quiet about a per-lesson cap', () => {
  // شاطر: القصّ سببه حد اليوم، فالسطر بيقول كده
  const basic = cappedNotice('Basic', 5, 16, true);
  assert.match(basic, /5 أسئلة من 16/);
  assert.match(basic, /60 سؤال/);
  // العدد بيتكتب بصيغة عربية سليمة: سؤال واحد / سؤالين / 3 أسئلة
  assert.match(cappedNotice('Basic', 1, 16, true), /سؤال واحد من 16/);
  assert.equal(questionsAr(2), 'سؤالين');
  assert.equal(questionsAr(7), '7 أسئلة');
  // مجاني: القصّ سببه حد الدرس، ورسالة الباقة بتقوله، فمفيش سطر تاني
  assert.equal(cappedNotice('Free', 10, 16, true), '');
  // مش ناقص حاجة = مفيش سطر
  assert.equal(cappedNotice('Basic', 16, 16, true), '');
  assert.match(cappedNotice('Basic', 5, 16, false), /5 of 16/);
});

test('tier summaries are built from the same numbers, so the copy cannot drift', () => {
  assert.match(tierSummary('Basic', true), /لحد 4 مواد/);
  assert.match(tierSummary('Basic', true), /60 سؤال في اليوم/);
  assert.match(tierSummary('Basic', true), /امتحانين في الشهر/);
  assert.match(tierSummary('Free', true), /أول 10 أسئلة من كل درس/);
  assert.match(tierSummary('Free', true), /من غير امتحانات/);
  assert.match(tierSummary('Elite', true), /كل المواد/);
  assert.match(tierSummary('Elite', true), /حساب ولي الأمر والتقارير/);
  assert.match(tierSummary('Elite VIP', true), /لحد 8 مواد/);
  assert.match(tierSummary('Pro', false), /1 exam a week/);
});

test('the ladder order: free to basic to pro to elite, and VIP lands on elite', () => {
  assert.equal(nextPlanOf('Free'), 'Basic');
  assert.equal(nextPlanOf('Basic'), 'Pro');
  assert.equal(nextPlanOf('Pro'), 'Elite');
  assert.equal(nextPlanOf('Elite VIP'), 'Elite');
  assert.equal(nextPlanOf('Elite'), null);
  assert.equal(planInfo('Elite VIP').id, 'Elite VIP');
});
