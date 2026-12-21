import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  inactivityInsights,
  insightFunnel,
  insightTimeMs,
  planInsights,
  signupCohorts,
  subjectCoverage,
  teacherReviewInsights,
  type InsightStudent
} from '../src/lib/adminInsights.ts';
import type { Manifest } from '../src/lib/questionIndex.ts';

const DAY = 24 * 3600 * 1000;
const now = new Date('2026-12-21T10:00:00Z').getTime();
const iso = (offsetDays: number) => new Date(now + offsetDays * DAY).toISOString();

const full = (over: Partial<InsightStudent> = {}): InsightStudent => ({
  registrationDate: iso(-20),
  generatedPlan: { sessions: [{ isCompleted: true }, { isCompleted: false }] },
  quizResults: [{ lessonId: 'x', correct: 1, total: 2, at: iso(-1) }],
  lastActivity: iso(-1),
  subscriptionPlan: 'Free',
  activationHistory: [],
  ...over
});

test('funnel is cumulative, with stopped and missing counted apart', () => {
  const students: InsightStudent[] = [
    full(),
    full({ lastActivity: iso(-10) }), // وقف قبل نشاط آخر ٧ أيام
    full({ quizResults: [] }), // وقف قبل أول اختبار
    full({ generatedPlan: { sessions: [{ isCompleted: false }] } }), // خطة من غير جلسة خلصت
    full({ generatedPlan: null }), // مفيش خطة
    full({ generatedPlan: undefined }), // حقل الخطة ناقص
    full({ quizResults: undefined }), // وصل للجلسة وحقل الاختبارات ناقص
    full({ lastActivity: 'مش تاريخ' }) // وصل للاختبار وآخر نشاط بايظ
  ];
  const rows = insightFunnel(students, now);
  assert.deepEqual(rows.map(r => r.step), ['signed_up', 'plan_built', 'first_session_done', 'first_quiz', 'active_7d']);
  assert.deepEqual(rows.map(r => r.reached), [8, 6, 5, 3, 1]);
  assert.deepEqual(rows.map(r => r.stoppedBefore), [0, 1, 1, 1, 1]);
  assert.deepEqual(rows.map(r => r.unknown), [0, 1, 0, 1, 1]);
  assert.equal(rows[1].fromPreviousPercent, 75);
  assert.equal(rows[4].fromPreviousPercent, 33.3);
  // كل اللي وصلوا الخطوة اللي قبلها متوزعين: وصل أو وقف أو ناقص
  for (let i = 1; i < rows.length; i++) {
    assert.equal(rows[i].reached + rows[i].stoppedBefore + rows[i].unknown, rows[i - 1].reached);
  }
});

test('funnel boundaries: empty plan, malformed sessions, future activity', () => {
  const rows = insightFunnel(
    [
      full({ generatedPlan: { sessions: [] } }),
      full({ generatedPlan: { sessions: 'بايظة' } }),
      full({ lastActivity: iso(3) }),
      null as unknown as InsightStudent,
      'طالب بايظ' as unknown as InsightStudent
    ],
    now
  );
  assert.equal(rows[0].reached, 5);
  assert.equal(rows[1].reached, 1);
  assert.equal(rows[1].stoppedBefore, 1);
  // جلسات بايظة + طالبين بايظين = بيانات ناقصة، مش واقفين
  assert.equal(rows[1].unknown, 3);
  assert.equal(rows[4].reached, 0);
  assert.equal(rows[4].unknown, 1); // آخر نشاط في المستقبل
  assert.deepEqual(insightFunnel([], now).map(r => r.reached), [0, 0, 0, 0, 0]);
  assert.equal(insightFunnel([], now)[1].fromPreviousPercent, null);
  assert.deepEqual(insightFunnel(null as unknown as InsightStudent[], now).map(r => r.reached), [0, 0, 0, 0, 0]);
});

test('activity exactly 7 days ago still counts, 7 days and a second does not', () => {
  const at = (ms: number) => full({ lastActivity: new Date(now - ms).toISOString() });
  assert.equal(insightFunnel([at(7 * DAY)], now)[4].reached, 1);
  assert.equal(insightFunnel([at(7 * DAY + 1000)], now)[4].reached, 0);
  assert.equal(insightFunnel([at(7 * DAY + 1000)], now)[4].stoppedBefore, 1);
});

test('signup cohorts bucket by age with cohort-size denominators', () => {
  const cohorts = signupCohorts(
    [
      full({ registrationDate: iso(-6) }),
      full({ registrationDate: iso(-7), generatedPlan: null }),
      full({ registrationDate: iso(-27) }),
      full({ registrationDate: iso(-28), lastActivity: iso(-30) }),
      full({ registrationDate: undefined }),
      full({ registrationDate: iso(5) })
    ],
    now
  );
  const byKey = Object.fromEntries(cohorts.map(c => [c.key, c]));
  assert.equal(byKey.last_7d.students, 1);
  assert.equal(byKey.last_7d.planBuiltPercent, 100);
  assert.equal(byKey.d8_14.students, 1);
  assert.equal(byKey.d8_14.planBuiltPercent, 0);
  assert.equal(byKey.d22_28.students, 1);
  assert.equal(byKey.older.students, 1);
  assert.equal(byKey.older.active7dPercent, 0);
  assert.equal(byKey.unknown_date.students, 2);
  // الدفعات الفاضية بتظهر بصفر ما عدا تاريخ التسجيل الناقص لما يكون صفر
  assert.equal(signupCohorts([full()], now).some(c => c.key === 'unknown_date'), false);
  assert.equal(signupCohorts([], now).every(c => c.students === 0 && c.planBuiltPercent === null), true);
});

test('plan mix uses the effective plan and counts unknown plans apart', () => {
  const plans = planInsights(
    [
      full(),
      full({ subscriptionPlan: 'Pro', subscriptionExpiryDate: iso(30) }),
      full({ subscriptionPlan: 'Pro', subscriptionExpiryDate: iso(-1) }), // منتهية بترجع مجاني
      full({ subscriptionPlan: 'Gold' }),
      full({ subscriptionPlan: undefined, activationHistory: undefined })
    ],
    now
  );
  assert.equal(plans.total, 5);
  assert.deepEqual(
    plans.mix.map(r => [r.plan, r.students]),
    [['Free', 4], ['Basic', 0], ['Pro', 1], ['Elite VIP', 0], ['Elite', 0]]
  );
  assert.equal(plans.mix[0].percent, 80);
  assert.equal(plans.unknownPlan, 1);
  assert.equal(plans.paidNow, 1);
  assert.equal(plans.unknownHistory, 1);
});

test('trial running, expiring soon, ended on free, and trial-to-paid conversion', () => {
  const trial = (startedDaysAgo: number, over: Partial<InsightStudent> = {}): InsightStudent =>
    full({
      subscriptionPlan: 'Basic',
      subscriptionExpiryDate: iso(3 - startedDaysAgo),
      activationHistory: [{ isTrial: true, code: 'TRIAL' }],
      trialStartedAt: iso(-startedDaysAgo),
      ...over
    });
  const plans = planInsights(
    [
      trial(0.5), // شغالة وفاضلها أكتر من يوم
      trial(2.5), // شغالة وبتخلص خلال يوم
      trial(4), // خلصت ولسه مجاني فعليًا
      full({
        subscriptionPlan: 'Pro',
        subscriptionExpiryDate: iso(30),
        activationHistory: [{ isTrial: false }, { isTrial: true, code: 'TRIAL' }]
      }),
      full({ subscriptionPlan: 'Elite', subscriptionExpiryDate: iso(30), activationHistory: [{ isTrial: false }] })
    ],
    now
  );
  assert.equal(plans.trialActive, 2);
  assert.equal(plans.trialExpiringSoon, 1);
  assert.equal(plans.trialEndedOnFree, 1);
  assert.equal(plans.paidNow, 2);
  assert.equal(plans.everTrial, 4);
  assert.equal(plans.trialToPaid, 1);
  assert.equal(plans.trialToPaidPercent, 25);
  // التجربة الشغالة بتتحسب على باقتها في الخلط، والمنتهية مجاني
  assert.deepEqual(
    plans.mix.map(r => [r.plan, r.students]),
    [['Free', 1], ['Basic', 2], ['Pro', 1], ['Elite VIP', 0], ['Elite', 1]]
  );
});

test('inactivity buckets and cumulative stopped counts, unknown apart', () => {
  const at = (days: number) => full({ lastActivity: iso(-days) });
  const out = inactivityInsights(
    [at(0), at(2.9), at(3), at(6.9), at(7), at(13.9), at(14), at(60), full({ lastActivity: undefined }), full({ lastActivity: iso(2) })],
    now
  );
  assert.equal(out.total, 10);
  assert.equal(out.activeUnder3d, 2);
  assert.equal(out.stopped3to6d, 2);
  assert.equal(out.stopped7to13d, 2);
  assert.equal(out.stopped14dPlus, 2);
  assert.equal(out.stopped3Plus, 6);
  assert.equal(out.stopped7Plus, 4);
  assert.equal(out.unknown, 2);
  assert.equal(out.known, 8);
});

test('subject coverage aggregates manifest lessons without questions, worst gap first', () => {
  const manifest = {
    version: 1,
    banks: [
      {
        bookKey: 'g|sec-3|physics|ar',
        file: 'x.json',
        questions: 30,
        problems: 0,
        lessons: [
          ['0', 'باب', 1, 2, 0, 0, 0, 0],
          ['1', 'درس', 3, 4, 10, 0, 0, 10],
          ['2', 'درس مقالي', 5, 6, 0, 4, 0, 0],
          ['3', 'درس فاضي', 7, 8, 0, 0, 0, 0],
          'صف بايظ',
          ['4', 'قصير']
        ]
      },
      {
        bookKey: 'b|sec-3|physics|ar',
        file: 'y.json',
        questions: 5,
        problems: 0,
        lessons: [['0', 'درس', 1, 2, 5, 0, 0, 5]]
      },
      {
        bookKey: 'g|sec-1|arabic|ar',
        file: 'z.json',
        questions: 0,
        problems: 0,
        lessons: [['0', 'درس', 1, 2, 0, 0, 0, 0]]
      },
      { bookKey: 'بايظ', file: 'w.json', questions: -3, problems: 0, lessons: 'مش قايمة' },
      null
    ]
  } as unknown as Manifest;
  const coverage = subjectCoverage(manifest);
  assert.equal(coverage.malformedLessons, 2);
  assert.equal(coverage.totalLessons, 6);
  assert.equal(coverage.totalWithoutQuestions, 3);
  assert.equal(coverage.totalQuestions, 35);
  assert.equal(coverage.subjects[0].subject, 'physics');
  assert.deepEqual(
    coverage.subjects.map(s => [s.subject, s.banks, s.lessons, s.lessonsWithoutQuestions, s.coveredPercent]),
    [
      ['physics', 2, 5, 2, 60],
      ['arabic', 1, 1, 1, 0],
      ['unknown', 1, 0, 0, null]
    ]
  );
  assert.deepEqual(subjectCoverage(null), {
    subjects: [],
    totalLessons: 0,
    totalWithoutQuestions: 0,
    totalQuestions: 0,
    malformedLessons: 0
  });
});

test('teacher review aggregate: confirmed over manifest total, statuses apart, custom outside', () => {
  const manifest = {
    version: 1,
    banks: [
      { bookKey: 'g|sec-3|physics|ar', file: 'x.json', questions: 10, problems: 0, lessons: [] },
      { bookKey: 'g|sec-1|arabic|ar', file: 'y.json', questions: 4, problems: 0, lessons: [] }
    ]
  } as unknown as Manifest;
  const out = teacherReviewInsights(manifest, [
    { bookKey: 'g|sec-3|physics|ar', status: 'approved' },
    { bookKey: 'g|sec-3|physics|ar', status: 'edited' },
    { bookKey: 'g|sec-1|arabic|ar', status: 'approved' },
    { bookKey: 'g|sec-1|arabic|ar', status: 'flagged' },
    { bookKey: 'g|sec-1|arabic|ar', status: 'delete_requested' },
    { bookKey: 'g|sec-1|arabic|ar', status: 'حالة غريبة' },
    { bookKey: 'g|sec-1|arabic|ar', status: 'approved', custom: true },
    { status: 'approved' },
    null,
    'بايظ'
  ]);
  assert.equal(out.approved, 3);
  assert.equal(out.edited, 1);
  assert.equal(out.flagged, 1);
  assert.equal(out.deleteRequested, 1);
  assert.equal(out.otherStatus, 1);
  assert.equal(out.custom, 1);
  // المؤكد جوه البنوك بس: الفيزياء ٢ والعربي ١، والصف من غير كتاب بره المقام
  assert.equal(out.progress.confirmed, 3);
  assert.equal(out.progress.total, 14);
  assert.equal(out.progress.percent, 21);
  assert.equal(teacherReviewInsights(null, null).progress.total, 0);
  assert.equal(teacherReviewInsights(manifest, 'بايظ').approved, 0);
});

test('insightTimeMs accepts ISO, epoch, and Firestore timestamps only', () => {
  assert.equal(insightTimeMs(iso(0)), now);
  assert.equal(insightTimeMs(now), now);
  assert.equal(insightTimeMs({ seconds: now / 1000 }), now);
  assert.equal(insightTimeMs({ toDate: () => new Date(now) }), now);
  for (const bad of [undefined, null, '', 'امبارح', NaN, -5, 0, {}, { seconds: 'x' }, { toDate: () => { throw new Error('x'); } }]) {
    assert.equal(Number.isNaN(insightTimeMs(bad)), true, String(bad));
  }
});
