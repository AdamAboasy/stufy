/**
 * Testing Pass 4 — أصغر التفاصيل: تواريخ/توقيت القاهرة، توليد خطط كل
 * الأنظمة والمراحل، حدود التفعيل والتجربة والباقات، وتقرير ولي الأمر.
 * كل bug هنا اتكتب اختباره الأول وفشل قبل الإصلاح.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPathCurriculum } from '../src/data/pathCurriculum.ts';
import {
  buildCurriculumPlan,
  dailyCapacityMinutes,
  daysBetween
} from '../src/lib/curriculumPlanner.ts';
import { cairoTodayIso, daysToExam, examPhase } from '../src/lib/examCountdown.ts';
import {
  PLAN_LIMITS,
  TRIAL_DAYS,
  codeExpiry,
  codeStatusIssue,
  daysLeft,
  effectivePlan,
  isExpired,
  planLimits
} from '../src/lib/plans.ts';
import { examAllowance, monthKey, questionAllowance, weekKey, withExam, withQuestions } from '../src/lib/tierGates.ts';
import { addDays as reportAddDays, buildPeriodReport, periodRange, planSnapshot } from '../src/lib/parentReport.ts';
import { weaknessAudience } from '../src/lib/lessonWeakness.ts';
import type { Student, StudySession } from '../src/types/index.ts';

const withCairo = <T,>(fn: () => T): T => {
  const prev = process.env.TZ;
  process.env.TZ = 'Africa/Cairo';
  try {
    return fn();
  } finally {
    if (prev === undefined) delete process.env.TZ;
    else process.env.TZ = prev;
  }
};

/* ---------------- خطط كل الأنظمة × المراحل ---------------- */

const pathsFor = (stage: string): Record<string, unknown>[] => {
  const out: Record<string, unknown>[] = [];
  const base = { languageTrack: 'arabic', secondLanguage: 'french' };
  if (stage === 'sec-2' || stage === 'sec-3') {
    const streams = stage === 'sec-2' ? ['science', 'literary'] : ['science', 'science-math', 'literary'];
    for (const generalStream of streams) out.push({ ...base, system: 'general', generalStream });
    out.push({ ...base, system: 'azhar', fiqhMadhhab: 'shafii' });
    const specs: Record<string, string[]> = {
      'medicine-life': ['math', 'physics'],
      'engineering-computer': ['chemistry', 'programming'],
      business: ['business-admin', 'accounting'],
      literature: ['second-language', 'psychology']
    };
    for (const [bacTrack, list] of Object.entries(specs)) {
      for (const bacSpecialization of list) out.push({ ...base, system: 'baccalaureate', bacTrack, bacSpecialization });
    }
  } else {
    out.push({ ...base, system: 'general' });
    out.push({ ...base, system: 'azhar', fiqhMadhhab: 'hanafi' });
  }
  return out;
};

test('pass4: every system+grade plan loses/duplicates nothing and respects caps, rest days and the exam date', () => {
  const stages = ['prep-1', 'prep-2', 'prep-3', 'sec-1', 'sec-2', 'sec-3', 'university'];
  let combos = 0;
  for (const stage of stages) {
    for (const path of pathsFor(stage)) {
      const curriculum = buildPathCurriculum({ stageId: stage, path: path as never });
      assert.ok(curriculum, `${stage} ${JSON.stringify(path)}`);
      combos++;
      const subjectIds = curriculum.subjects.map(s => s.id);
      assert.equal(new Set(subjectIds).size, subjectIds.length, `${stage} duplicate subjects`);
      const expectedLessons = curriculum.subjects
        .filter(s => !s.optionalByDefault)
        .reduce((n, s) => n + s.chapters.reduce((a, c) => a + c.lessons, 0), 0);
      assert.ok(expectedLessons > 0, `${stage} no lessons`);

      for (const [dailyHours, examDate, rounds] of [
        [4, '2027-05-01', 2],
        [1.5, '2027-03-01', 1]
      ] as const) {
        const plan = buildCurriculumPlan({
          curriculum,
          examDate,
          startDate: '2027-01-01',
          dailyHours,
          daysOff: [5],
          revisionRounds: rounds
        });
        const study = plan.sessions.filter(s => s.kind === 'study');
        assert.equal(
          study.length + (plan.unscheduledLessons || 0),
          expectedLessons,
          `${stage}/${String(path.system)} lost lessons`
        );
        assert.equal(new Set(study.map(s => s.lessonId)).size, study.length, 'duplicated study lesson');
        assert.equal(new Set(plan.sessions.map(s => s.id)).size, plan.sessions.length, 'duplicated session id');

        const perDay = new Map<string, StudySession[]>();
        for (const s of plan.sessions) {
          assert.ok(s.date < examDate, `session on/after exam ${s.date}`);
          assert.notEqual(new Date(`${s.date}T00:00:00Z`).getUTCDay(), 5, `rest-day session ${s.date}`);
          assert.ok(s.durationMinutes > 0 && s.durationMinutes <= 180, `insane duration ${s.durationMinutes}`);
          perDay.set(s.date, [...(perDay.get(s.date) || []), s]);
        }
        const cap = dailyCapacityMinutes(dailyHours);
        for (const [date, daySessions] of perDay) {
          const minutes = daySessions.reduce((a, s) => a + s.durationMinutes, 0);
          // الاستثناء الوحيد: درس واحد أطول من السقف نفسه ما بيتقسمش
          const singleOversizedLesson = daySessions.length === 1 && daySessions[0].kind === 'study';
          // ويوم الامتحان التجريبي لوحده لحد وقت اليوم الكامل (مش سقف ٨٥٪)
          const mockDay = daySessions.length === 1 && daySessions[0].kind === 'mock' && minutes <= dailyHours * 60;
          assert.ok(minutes <= cap || singleOversizedLesson || mockDay, `${stage} ${date}: ${minutes} > cap ${cap}`);
        }
      }
    }
  }
  assert.equal(combos, 33);
});

test('pass4: no usable study day means an empty honest plan, never sessions on a rest/exam/past day', () => {
  const curriculum = buildPathCurriculum({
    stageId: 'sec-3',
    path: { languageTrack: 'arabic', system: 'general', generalStream: 'science', secondLanguage: 'french' } as never
  })!;
  const expected = curriculum.subjects
    .filter(s => !s.optionalByDefault)
    .reduce((n, s) => n + s.chapters.reduce((a, c) => a + c.lessons, 0), 0);
  // 2027-01-01 جمعة: امتحان بكرة والنهارده راحة / امتحان النهارده / امتحان فات / كل الأيام راحة
  for (const [startDate, examDate, daysOff] of [
    ['2027-01-01', '2027-01-02', [5]],
    ['2027-01-01', '2027-01-01', []],
    ['2027-01-02', '2027-01-01', []],
    ['2027-01-01', '2027-01-08', [0, 1, 2, 3, 4, 5, 6]]
  ] as const) {
    const plan = buildCurriculumPlan({
      curriculum,
      startDate,
      examDate,
      dailyHours: 4,
      daysOff: [...daysOff],
      revisionRounds: 1
    });
    assert.equal(plan.sessions.length, 0, `${startDate}->${examDate} invented sessions`);
    assert.equal(plan.unscheduledLessons, expected);
    assert.ok(plan.warningAr, 'empty plan must warn explicitly');
  }
});

test('pass4: the mock exam never exceeds the student daily minutes', () => {
  const curriculum = buildPathCurriculum({
    stageId: 'prep-3',
    path: { languageTrack: 'arabic', system: 'general', secondLanguage: 'french' } as never
  })!;
  for (const dailyHours of [0.5, 1, 1.5, 3, 8]) {
    const plan = buildCurriculumPlan({
      curriculum,
      subjectIds: ['arabic'],
      startDate: '2027-01-01',
      examDate: '2027-06-01',
      dailyHours,
      daysOff: [5],
      revisionRounds: 1
    });
    const mock = plan.sessions.find(s => s.kind === 'mock');
    assert.ok(mock, `mock missing at ${dailyHours}h`);
    assert.ok(
      mock.durationMinutes <= Math.round(dailyHours * 60),
      `mock ${mock.durationMinutes} > daily ${dailyHours * 60}`
    );
  }
});

/* ---------------- توقيت القاهرة وحدود التواريخ ---------------- */

test('pass4: Cairo DST transitions 2026 flip the date at the right instant', () => {
  // ربيع 2026: 2026-04-23T22:00Z الساعة بتقفز 00:00 -> 01:00 (+03)
  assert.equal(cairoTodayIso('2026-04-23T21:30:00Z'), '2026-04-23');
  assert.equal(cairoTodayIso('2026-04-23T22:30:00Z'), '2026-04-24');
  // خريف 2026: 2026-10-29T21:00Z الساعة بترجع 00:00 -> 23:00 (+02)
  assert.equal(cairoTodayIso('2026-10-29T20:30:00Z'), '2026-10-29');
  assert.equal(cairoTodayIso('2026-10-29T21:30:00Z'), '2026-10-29');
  assert.equal(cairoTodayIso('2026-10-29T22:30:00Z'), '2026-10-30');
  // فرق الأيام ما بيتأثرش بساعة زيادة/ناقصة
  assert.equal(daysToExam('2026-04-23', '2026-04-25'), 2);
  assert.equal(daysToExam('2026-10-28', '2026-10-31'), 3);
  assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
  assert.equal(daysBetween('2028-02-28', '2028-03-01'), 2); // سنة كبيسة
  assert.equal(daysBetween('2027-02-28', '2027-03-01'), 1);
});

test('pass4: exam today/tomorrow/yesterday phases and report ranges across DST, leap day and year end', () => {
  assert.equal(examPhase(daysToExam('2026-12-21', '2026-12-21')), 'exam-week');
  assert.equal(examPhase(daysToExam('2026-12-21', '2026-12-22')), 'exam-week');
  assert.equal(examPhase(daysToExam('2026-12-21', '2026-12-20')), 'done');
  withCairo(() => {
    assert.equal(reportAddDays('2026-04-23', 1), '2026-04-24');
    assert.equal(reportAddDays('2026-04-24', 1), '2026-04-25');
    assert.equal(reportAddDays('2026-10-29', 1), '2026-10-30');
    assert.equal(reportAddDays('2028-02-28', 1), '2028-02-29');
    assert.equal(reportAddDays('2026-12-31', 1), '2027-01-01');
    assert.deepEqual(periodRange('week', '2027-01-01'), { from: '2026-12-26', to: '2027-01-01' });
    assert.deepEqual(periodRange('month', '2028-03-01'), { from: '2028-02-01', to: '2028-03-01' });
  });
});

test('pass4: code expiry month-end and leap-day clamping', () => {
  withCairo(() => {
    const jan31 = new Date(2028, 0, 31, 12);
    assert.equal(codeExpiry(jan31, 1).getDate(), 29); // فبراير كبيسة
    assert.equal(codeExpiry(new Date(2027, 0, 31, 12), 1).getDate(), 28);
    const leapDay = new Date(2028, 1, 29, 12);
    const yearLater = codeExpiry(leapDay, 12);
    assert.equal(yearLater.getFullYear(), 2029);
    assert.equal(yearLater.getMonth(), 1);
    assert.equal(yearLater.getDate(), 28);
    // تجربة ٣ أيام عبر قفزة التوقيت الصيفي: ٧٢ ساعة بالظبط
    const beforeSpring = new Date('2026-04-23T20:00:00Z');
    assert.equal(codeExpiry(beforeSpring, 0, 3).getTime() - beforeSpring.getTime(), 3 * 86_400_000);
  });
});

/* ---------------- التفعيل والتجربة والباقات ---------------- */

test('pass4: a trial code redeemed after the original signup trial is not instantly expired', () => {
  const now = Date.parse('2026-12-21T12:00:00Z');
  const day = 86_400_000;
  // تجربة التسجيل الأصلية خلصت من شهر، والطالب جدد بكود تجربة حقيقي امبارح
  const renewedWithTrialCode = {
    subscriptionPlan: 'Pro',
    trialStartedAt: new Date(now - 30 * day).toISOString(),
    subscriptionExpiryDate: new Date(now + 2 * day).toISOString(),
    activationHistory: [
      { isTrial: true, code: 'SSP-TRIAL-2026-ABCD' },
      { isTrial: true, code: 'TRIAL' }
    ]
  };
  assert.equal(isExpired(renewedWithTrialCode, now), false);
  assert.equal(effectivePlan(renewedWithTrialCode, now), 'Pro');
  assert.equal(daysLeft(renewedWithTrialCode, now), 2);

  // والتجربة الأصلية نفسها لسه محمية: تاريخ انتهاء مكتوب من العميل ما يمددهاش
  const originalTrial = {
    subscriptionPlan: 'Pro',
    trialStartedAt: new Date(now - 30 * day).toISOString(),
    subscriptionExpiryDate: new Date(now + 365 * day).toISOString(),
    activationHistory: [{ isTrial: true, code: 'TRIAL' }]
  };
  assert.equal(isExpired(originalTrial, now), true);
  assert.equal(daysLeft(originalTrial, now), 0);

  // حدود التجربة بالمللي: قبل النهاية بلحظة شغالة، وعندها بالظبط خلصت.
  // البداية بتتحسب من TRIAL_DAYS نفسه مش من رقم مكتوب هنا، عشان تغيير مدّة
  // التجربة ما يخلّيش الاختبار يفشل على تاريخ قديم (حصل مع ٣ أيام -> ١٤).
  const start = now - TRIAL_DAYS * day;
  const trial = {
    subscriptionPlan: 'Basic',
    trialStartedAt: new Date(start).toISOString(),
    activationHistory: [{ isTrial: true, code: 'TRIAL' }]
  };
  assert.equal(isExpired(trial, now - 1), false);
  assert.equal(isExpired(trial, now), true);
});

test('pass4: code reuse/revoked/unknown are rejected, only Active passes', () => {
  assert.equal(codeStatusIssue('Active'), null);
  assert.equal(codeStatusIssue('Redeemed'), 'code-redeemed');
  assert.equal(codeStatusIssue('Revoked'), 'code-revoked');
  assert.equal(codeStatusIssue('Expired'), 'code-expired');
  assert.equal(codeStatusIssue('active'), 'code-expired');
  assert.equal(codeStatusIssue(undefined), 'code-expired');
});

test('pass4: question and exam gates at exact plan boundaries, across week/month resets', () => {
  withCairo(() => {
    // السبت 2026-12-26 بداية أسبوع، والجمعة اللي قبله أسبوع تاني
    assert.equal(weekKey(new Date(2026, 11, 25, 23, 59)), '2026-12-19');
    assert.equal(weekKey(new Date(2026, 11, 26, 0, 1)), '2026-12-26');
    assert.equal(monthKey(new Date(2026, 11, 31, 23, 59)), '2026-12');
    assert.equal(monthKey(new Date(2027, 0, 1, 0, 1)), '2027-01');

    const now = new Date(2026, 11, 21, 12);
    // مجاني: أول ١٠ من الدرس، ومن غير امتحانات
    assert.equal(questionAllowance(PLAN_LIMITS.Free, null, 25, now).allowed, 10);
    assert.equal(questionAllowance(PLAN_LIMITS.Free, null, 7, now).allowed, 7);
    assert.equal(examAllowance(PLAN_LIMITS.Free, null, now).reason, 'none-in-plan');
    // شاطر: ٦٠ سؤال/يوم بالظبط وبعدها صفر، وامتحانين/شهر
    const basic59 = withQuestions(null, 59, now);
    assert.equal(questionAllowance(PLAN_LIMITS.Basic, basic59, 25, now).allowed, 1);
    const basic60 = withQuestions(basic59, 1, now);
    assert.equal(questionAllowance(PLAN_LIMITS.Basic, basic60, 25, now).allowed, 0);
    assert.equal(questionAllowance(PLAN_LIMITS.Basic, basic60, 25, now).reason, 'daily-cap');
    // تاني يوم العدّاد بيتصفر لوحده
    assert.equal(questionAllowance(PLAN_LIMITS.Basic, basic60, 25, new Date(2026, 11, 22, 0, 1)).allowed, 25);
    const basicExam1 = withExam(null, now);
    assert.equal(examAllowance(PLAN_LIMITS.Basic, basicExam1, now).allowed, true);
    const basicExam2 = withExam(basicExam1, now);
    assert.equal(examAllowance(PLAN_LIMITS.Basic, basicExam2, now).reason, 'monthly');
    // دحيح: امتحان/أسبوع، وبيفتح السبت اللي بعده
    const proExam = withExam(null, new Date(2026, 11, 25, 12));
    assert.equal(examAllowance(PLAN_LIMITS.Pro, proExam, new Date(2026, 11, 25, 18)).reason, 'weekly');
    assert.equal(examAllowance(PLAN_LIMITS.Pro, proExam, new Date(2026, 11, 26, 0, 1)).allowed, true);
    // بطل: ٣/أسبوع بالظبط
    let elite = withExam(null, now);
    elite = withExam(elite, now);
    elite = withExam(elite, now);
    assert.equal(examAllowance(PLAN_LIMITS.Elite, elite, now).reason, 'weekly');
  });
});

test('pass4: parentReports gating per plan (Elite VIP contradiction documented, not changed)', () => {
  // تناقض موثّق من قبل: Elite VIP فيها parentReports=true فالجمهور بيروح
  // لولي الأمر، لكن بوابة إعداد ولي الأمر وقواعد Firestore على Elite بس.
  // ده قرار منتج لآدم — الاختبار بيوصّف الواقع الحالي مش بيغيّره.
  assert.equal(PLAN_LIMITS.Free.parentReports, false);
  assert.equal(PLAN_LIMITS.Basic.parentReports, false);
  assert.equal(PLAN_LIMITS.Pro.parentReports, false);
  assert.equal(PLAN_LIMITS['Elite VIP'].parentReports, true);
  assert.equal(PLAN_LIMITS.Elite.parentReports, true);
  const holder = (plan: string) => ({
    subscriptionPlan: plan,
    subscriptionExpiryDate: new Date(Date.now() + 86_400_000).toISOString(),
    activationHistory: [{ isTrial: false }]
  });
  assert.equal(weaknessAudience(holder('Elite') as never), 'guardian');
  assert.equal(weaknessAudience(holder('Pro') as never), 'student');
  // باقة منتهية بترجع لحدود المجاني في كل البوابات
  const expiredElite = { ...holder('Elite'), subscriptionExpiryDate: new Date(Date.now() - 1000).toISOString() };
  assert.equal(planLimits(expiredElite).parentReports, false);
  assert.equal(planLimits(expiredElite).maxQuestionsPerLesson, 10);
});

/* ---------------- تقرير ولي الأمر ---------------- */

const session = (id: string, date: string, min: number, extra: Partial<StudySession> = {}): StudySession => ({
  id,
  dayIndex: 0,
  date,
  chapterTitle: id,
  chapterTitleAr: id,
  pageFrom: 0,
  pageTo: 0,
  durationMinutes: min,
  kind: 'study',
  roundNumber: 0,
  title: id,
  titleAr: id,
  isCompleted: false,
  ...extra
});

test('pass4: guardian report counts a quiz by the student local day, not UTC', () => {
  withCairo(() => {
    // ٠٠:٣٠ بعد نص الليل في القاهرة يوم ٢١ = ٢٢:٣٠ UTC يوم ٢٠
    const at = new Date(2026, 11, 21, 0, 30).toISOString();
    assert.equal(at.slice(0, 10), '2026-12-20');
    const student = {
      generatedPlan: null,
      quizResults: [{ lessonId: 'l1', lessonTitle: 'درس', correct: 8, total: 10, at }]
    } as unknown as Student;
    const today = buildPeriodReport(student, 'day', '2026-12-21', true);
    assert.deepEqual(today.quizzes, { count: 1, correct: 8, total: 10, percent: 80 });
    const yesterday = buildPeriodReport(student, 'day', '2026-12-20', true);
    assert.equal(yesterday.quizzes, null);
  });
});

test('pass4: guardian report numbers match source data and empty states stay honest', () => {
  const student = {
    generatedPlan: {
      examDate: '2026-12-28',
      sessions: [
        session('a', '2026-12-20', 40, { isCompleted: true, subjectId: 'math', subjectNameAr: 'رياضيات' }),
        session('b', '2026-12-20', 50, { subjectId: 'math', subjectNameAr: 'رياضيات' }),
        session('c', '2026-12-21', 30, { isCompleted: true, subjectId: 'arabic', subjectNameAr: 'عربي' }),
        session('d', '2026-12-25', 30, { isCompleted: true, subjectId: 'arabic', subjectNameAr: 'عربي' })
      ]
    },
    quizResults: [
      { lessonId: 'l1', lessonTitle: 'أ', correct: 12, total: 10, at: '2026-12-21T09:00:00' },
      { lessonId: 'l2', lessonTitle: 'ب', correct: 3, total: 10, at: '2026-12-01T09:00:00' }
    ]
  } as unknown as Student;
  const week = buildPeriodReport(student, 'week', '2026-12-21', true);
  assert.equal(week.sessions, 3);
  assert.equal(week.done, 2);
  assert.equal(week.missed, 1);
  assert.equal(week.minutes, 70);
  assert.equal(week.activeDays, 2);
  // الصح ما يعدّيش الإجمالي حتى لو البيانات بايظة
  assert.deepEqual(week.quizzes, { count: 1, correct: 10, total: 10, percent: 100 });
  assert.equal(week.bySubject.find(s => s.key === 'math')?.minutes, 40);

  const empty = buildPeriodReport(null, 'month', '2026-12-21', true);
  assert.equal(empty.sessions, 0);
  assert.equal(empty.minutes, 0);
  assert.equal(empty.quizzes, null);
  assert.equal(empty.byDay.length, 30);
  assert.equal(planSnapshot(null, '2026-12-21').hasPlan, false);
});

test('pass4: guardian streak uses the actual completion day, like the student streak', () => {
  const student = {
    generatedPlan: {
      examDate: '2027-01-10',
      sessions: [
        // جلسة مجدولة من ٣ أيام لكن الطالب خلّصها النهارده فعلاً
        session('a', '2026-12-10', 40, { isCompleted: true, completedAt: '2026-12-21' }),
        session('b', '2026-12-11', 40, { isCompleted: true, completedAt: '2026-12-20' }),
        session('c', '2026-12-12', 40, { isCompleted: true, completedAt: '2026-12-19' })
      ]
    }
  } as unknown as Student;
  assert.equal(planSnapshot(student, '2026-12-21').streakDays, 3);
});
