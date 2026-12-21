import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDiagnosticPlan,
  diagnosticViewForAudience,
  undoDiagnosticPlan
} from '../src/lib/diagnosticPlan.ts';
import type { GeneratedPlan, QuizResult, StudySession } from '../src/types/index.ts';

// النهارده الاتنين 2026-12-21، والجمعة 2026-12-25 يوم راحة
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
const quiz = (
  lessonId: string,
  lessonTitle: string,
  correct: number,
  total = 10,
  extra: Partial<QuizResult> = {}
): QuizResult => ({ lessonId, lessonTitle, correct, total, at: '2026-12-20T10:00:00Z', ...extra });

const physics = { subjectId: 'physics', subjectNameAr: 'الفيزياء' };
const arabic = { subjectId: 'arabic', subjectNameAr: 'العربي' };

test('aggregation: per-subject accuracy from latest attempt, remaining and overdue load', () => {
  const p = plan([
    s('p1', '2026-12-18', 60, { ...physics, isCompleted: true, lessonId: 'sec-3|physics|ch1|1', titleAr: 'الحركة' }),
    s('p2', '2026-12-19', 90, physics), // متأجلة
    s('p3', '2027-01-10', 60, physics),
    s('a1', '2027-01-12', 50, arabic)
  ]);
  const r = buildDiagnosticPlan({
    plan: p, today: TODAY, daysOff: [5],
    quizResults: [
      // محاولة قديمة وحشة وبعدها تحسن: الدقة من الأخيرة بس
      quiz('g|sec-3|physics|ar|1', 'الحركة', 2, 10, {
        at: '2026-12-18T10:00:00Z', curriculumLessonId: 'sec-3|physics|ch1|1'
      }),
      quiz('g|sec-3|physics|ar|1', 'الحركة', 4, 10, {
        curriculumLessonId: 'sec-3|physics|ch1|1'
      })
    ]
  });
  const phys = r.subjects.find(x => x.subjectId === 'physics')!;
  assert.equal(r.hasQuizData, true);
  assert.equal(phys.hasData, true);
  assert.equal(phys.attempts, 2);
  assert.equal(phys.lessonsTested, 1);
  assert.equal(phys.accuracyPercent, 40);
  assert.equal(phys.weakLessonCount, 1);
  assert.equal(phys.remainingSessions, 2);
  assert.equal(phys.remainingMinutes, 150);
  assert.equal(phys.overdueSessions, 1);
  assert.equal(phys.overdueMinutes, 90);
  assert.equal(phys.overdueSharePercent, 60);
});

test('no-data subject is explicit: accuracy null, never an invented zero', () => {
  const p = plan([s('a1', '2027-01-12', 50, arabic), s('p1', '2027-01-10', 60, physics)]);
  const r = buildDiagnosticPlan({ plan: p, today: TODAY, daysOff: [5], quizResults: [] });
  assert.equal(r.hasQuizData, false);
  assert.equal(r.proposal.length, 0);
  assert.equal(r.changed, false);
  assert.equal(r.plan, p);
  for (const subject of r.subjects) {
    assert.equal(subject.hasData, false);
    assert.equal(subject.accuracyPercent, null);
    assert.equal(subject.recommendedMinutes, 0);
  }
});

test('quiz-only subject from bank lessonId appears even with no plan sessions', () => {
  const p = plan([s('a1', '2027-01-12', 50, arabic)]);
  const r = buildDiagnosticPlan({
    plan: p, today: TODAY, daysOff: [5],
    quizResults: [quiz('g|sec-3|chemistry|ar|3', 'الاتزان', 8)]
  });
  const chem = r.subjects.find(x => x.subjectId === 'chemistry')!;
  assert.equal(chem.hasData, true);
  assert.equal(chem.accuracyPercent, 80);
  assert.equal(chem.remainingMinutes, 0);
  assert.equal(chem.subjectNameAr, 'الكيمياء');
});

test('allocation: weaker and heavier subject gets more, capped by free capacity and candidates', () => {
  // الأسبوع شبه مليان: فاضي ٢٠ دقيقة بس، فالتوزيع بيبان أثره
  const filler = ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-26', '2026-12-27']
    .map((date, i) => s(`mock-${i}`, date, 60, { kind: 'mock' }));
  const p = plan([
    // فيزياء: ضعيفة جدًا وحمل تقيل، درسها خلص فالاقتراح مراجعة سريعة
    s('p-done', '2026-12-18', 40, { ...physics, isCompleted: true, lessonId: 'sec-3|physics|ch1|1', titleAr: 'الحركة' }),
    s('p-load', '2027-01-20', 300, physics),
    // عربي: ضعيف على الحافة وحمل خفيف
    s('a-done', '2026-12-18', 40, { ...arabic, isCompleted: true, lessonId: 'sec-3|arabic|ch1|1', titleAr: 'النحو' }),
    s('a-load', '2027-01-20', 40, arabic),
    s('mock-today', TODAY, 40, { kind: 'mock' }),
    ...filler
  ], 60);
  const r = buildDiagnosticPlan({
    plan: p, today: TODAY, daysOff: [5],
    quizResults: [
      quiz('g|sec-3|physics|ar|1', 'الحركة', 1, 10, { curriculumLessonId: 'sec-3|physics|ch1|1' }),
      quiz('g|sec-3|arabic|ar|1', 'النحو', 6, 10, { curriculumLessonId: 'sec-3|arabic|ch1|1' })
    ]
  });
  const phys = r.subjects.find(x => x.subjectId === 'physics')!;
  const ar = r.subjects.find(x => x.subjectId === 'arabic')!;
  assert.ok(phys.recommendedMinutes > ar.recommendedMinutes, 'weaker+heavier gets more');
  const totalRecommended = r.subjects.reduce((sum, x) => sum + x.recommendedMinutes, 0);
  assert.equal(r.freeCapacityMinutes, 20);
  assert.ok(totalRecommended <= r.freeCapacityMinutes, 'allocation within free capacity');
  // كل مرشح مراجعة ١٤ دقيقة (٣٥٪ من ٤٠): التوزيع ما يعدّيش مجموع المرشحين
  assert.ok(totalRecommended <= 28);
  // السعة تكفي مراجعة واحدة: بتروح للأضعف والأتقل، والتانية بتتقال
  assert.equal(r.proposal.length, 1);
  assert.equal(r.proposal[0].subjectId, 'physics');
  assert.equal(r.notFitted.length, 1);
  assert.equal(r.overflowMinutes, 14);
});

test('proposal adds spaced-review-shaped session inheriting lesson identity, no loss no duplicate', () => {
  const source = s('p-done', '2026-12-18', 80, {
    ...physics, isCompleted: true, lessonId: 'sec-3|physics|ch1|1',
    titleAr: 'الحركة', title: 'Motion', chapterTitleAr: 'باب الحركة',
    pageFrom: 10, pageTo: 20, sourceUrl: 'https://example.com/lesson'
  });
  const p = plan([source, s('p-next', '2027-01-20', 60, physics)]);
  const input = {
    plan: p, today: TODAY, daysOff: [5],
    quizResults: [quiz('g|sec-3|physics|ar|1', 'الحركة', 3, 10, { curriculumLessonId: 'sec-3|physics|ch1|1' })]
  };
  const r = buildDiagnosticPlan(input);
  assert.equal(r.changed, true);
  assert.equal(r.proposal.length, 1);
  assert.equal(r.proposal[0].kind, 'add-review');
  assert.equal(r.proposal[0].minutes, 28);
  const added = r.plan.sessions.find(x => x.id === r.proposal[0].sessionId)!;
  assert.equal(added.kind, 'revision');
  assert.equal(added.spacedReviewOf, 'p-done');
  assert.equal(added.lessonId, 'sec-3|physics|ch1|1');
  assert.equal(added.subjectId, 'physics');
  assert.equal(added.chapterTitleAr, 'باب الحركة');
  assert.equal(added.pageFrom, 10);
  assert.equal(added.sourceUrl, 'https://example.com/lesson');
  assert.equal(added.isCompleted, false);
  // الأصليين زي ما هما، والجديد واحد بس
  assert.equal(r.plan.sessions.length, p.sessions.length + 1);
  assert.equal(new Set(r.plan.sessions.map(x => x.id)).size, r.plan.sessions.length);
  // إعادة التشغيل على الخطة بعد التطبيق ما بتكررش المراجعة
  const again = buildDiagnosticPlan({ ...input, plan: r.plan });
  assert.equal(again.proposal.length, 0);
  assert.equal(again.alreadyCoveredCount, 1);
  assert.equal(again.plan.sessions.length, r.plan.sessions.length);
});

test('proposal pulls a near upcoming weak session forward instead of adding a copy', () => {
  const p = plan([
    s('p-weak', '2027-01-05', 60, { ...physics, lessonId: 'sec-3|physics|ch1|2', titleAr: 'العجلة' }),
    s('a1', '2026-12-22', 40, arabic)
  ]);
  const r = buildDiagnosticPlan({
    plan: p, today: TODAY, daysOff: [5],
    quizResults: [quiz('g|sec-3|physics|ar|2', 'العجلة', 2, 10, { curriculumLessonId: 'sec-3|physics|ch1|2' })]
  });
  assert.equal(r.proposal.length, 1);
  assert.equal(r.proposal[0].kind, 'pull-forward');
  assert.equal(r.proposal[0].fromDate, '2027-01-05');
  assert.ok(r.proposal[0].toDate >= TODAY && r.proposal[0].toDate <= '2026-12-27');
  assert.equal(r.plan.sessions.length, p.sessions.length);
  assert.deepEqual(r.plan.sessions.map(x => x.id).sort(), p.sessions.map(x => x.id).sort());
  assert.equal(r.plan.sessions.find(x => x.id === 'p-weak')!.date, r.proposal[0].toDate);
  assert.equal(r.plan.sessions.find(x => x.id === 'a1')!.date, '2026-12-22');
});

test('rest days, daily cap and exam date bind the proposal; overflow counted honestly', () => {
  // الأسبوع كله مليان على السقف ما عدا يوم الراحة: مفيش مكان لأي مراجعة
  const full = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-26', '2026-12-27']
    .map((date, i) => s(`full-${i}`, date, 60, arabic));
  const p = plan([
    s('p-done', '2026-12-18', 80, { ...physics, isCompleted: true, lessonId: 'sec-3|physics|ch1|1', titleAr: 'الحركة' }),
    ...full
  ], 60, '2026-12-28');
  const r = buildDiagnosticPlan({
    plan: p, today: TODAY, daysOff: [5],
    quizResults: [quiz('g|sec-3|physics|ar|1', 'الحركة', 2, 10, { curriculumLessonId: 'sec-3|physics|ch1|1' })]
  });
  assert.equal(r.proposal.length, 0);
  assert.equal(r.notFitted.length, 1);
  assert.equal(r.overflowMinutes, 28);
  assert.equal(r.changed, false);
  assert.equal(r.plan, p);
  assert.equal(r.freeCapacityMinutes, 0);
  assert.equal(r.studyDaysInWindow, 6); // الجمعة راحة
  assert.equal(r.windowEnd, '2026-12-27'); // قبل الامتحان بيوم
});

test('exam tomorrow leaves only today; nothing lands on or after the exam', () => {
  const p = plan([
    s('p-done', '2026-12-18', 40, { ...physics, isCompleted: true, lessonId: 'sec-3|physics|ch1|1', titleAr: 'الحركة' }),
    s('p-weak', '2026-12-30', 40, { ...physics, lessonId: 'sec-3|physics|ch1|2', titleAr: 'العجلة' })
  ], 120, '2026-12-22');
  const r = buildDiagnosticPlan({
    plan: p, today: TODAY, daysOff: [],
    quizResults: [
      quiz('g|sec-3|physics|ar|1', 'الحركة', 2, 10, { curriculumLessonId: 'sec-3|physics|ch1|1' }),
      quiz('g|sec-3|physics|ar|2', 'العجلة', 3, 10, { curriculumLessonId: 'sec-3|physics|ch1|2' })
    ]
  });
  assert.equal(r.windowEnd, TODAY);
  for (const item of r.proposal) assert.equal(item.toDate, TODAY);
  for (const session of r.plan.sessions) {
    if (session.id.startsWith('diag-')) assert.ok(session.date < '2026-12-22');
  }
});

test('weak lesson with no session in the plan is reported, not invented', () => {
  const p = plan([s('a1', '2026-12-22', 40, arabic)]);
  const r = buildDiagnosticPlan({
    plan: p, today: TODAY, daysOff: [5],
    quizResults: [quiz('g|sec-3|physics|ar|9', 'درس مش في الخطة', 1)]
  });
  assert.equal(r.unmatchedWeak.length, 1);
  assert.equal(r.proposal.length, 0);
  assert.equal(r.plan.sessions.length, 1);
});

test('audience gating strips weakness detail from the data shape itself', () => {
  const p = plan([
    s('p-done', '2026-12-18', 80, { ...physics, isCompleted: true, lessonId: 'sec-3|physics|ch1|1', titleAr: 'الحركة' }),
    s('p-load', '2027-01-20', 120, physics)
  ]);
  const full = buildDiagnosticPlan({
    plan: p, today: TODAY, daysOff: [5],
    quizResults: [
      quiz('g|sec-3|physics|ar|1', 'الحركة', 2, 10, { curriculumLessonId: 'sec-3|physics|ch1|1' }),
      quiz('g|sec-3|chemistry|ar|9', 'درس كيمياء ضعيف', 1)
    ]
  });
  assert.equal(diagnosticViewForAudience(full, true), full);
  const gated = diagnosticViewForAudience(full, false);
  const phys = gated.subjects.find(x => x.subjectId === 'physics')!;
  assert.equal(phys.accuracyPercent, null);
  assert.equal(phys.weakLessonCount, 0);
  assert.equal(phys.attempts, 0);
  assert.equal(phys.recommendedMinutes, 0);
  assert.equal(phys.remainingMinutes, 120); // حمل الخطة الطالب شايفه أصلًا
  assert.equal(gated.unmatchedWeak.length, 0);
  assert.ok(gated.proposal.length > 0, 'proposal itself still works generically');
  for (const item of gated.proposal) assert.equal(item.weakPercent, undefined);
  const serialized = JSON.stringify({ subjects: gated.subjects, proposal: gated.proposal });
  assert.ok(!serialized.includes('weakPercent'));
  assert.ok(!serialized.includes('"accuracyPercent":20'));
});

test('undo restores pulled dates, removes un-done added reviews, keeps later work', () => {
  const p = plan([
    s('p-done', '2026-12-18', 80, { ...physics, isCompleted: true, lessonId: 'sec-3|physics|ch1|1', titleAr: 'الحركة' }),
    s('p-weak', '2027-01-05', 60, { ...physics, lessonId: 'sec-3|physics|ch1|2', titleAr: 'العجلة' })
  ]);
  const r = buildDiagnosticPlan({
    plan: p, today: TODAY, daysOff: [5],
    quizResults: [
      quiz('g|sec-3|physics|ar|1', 'الحركة', 2, 10, { curriculumLessonId: 'sec-3|physics|ch1|1' }),
      quiz('g|sec-3|physics|ar|2', 'العجلة', 3, 10, { curriculumLessonId: 'sec-3|physics|ch1|2' })
    ]
  });
  assert.equal(r.proposal.length, 2);
  // شغل حصل بعد التطبيق: المراجعة المضافة خلصت، وجلسة تانية اتعلمت
  const after: GeneratedPlan = {
    ...r.plan,
    sessions: r.plan.sessions.map(x =>
      x.id.startsWith('diag-') ? { ...x, isCompleted: true, completedAt: TODAY } : x
    )
  };
  const undone = undoDiagnosticPlan(after, p);
  assert.equal(undone.sessions.find(x => x.id === 'p-weak')!.date, '2027-01-05');
  const keptReview = undone.sessions.find(x => x.id.startsWith('diag-'));
  assert.ok(keptReview && keptReview.isCompleted, 'completed review is real work, kept');

  const undoneClean = undoDiagnosticPlan(r.plan, p);
  assert.deepEqual(
    undoneClean.sessions.map(x => `${x.id}@${x.date}`).sort(),
    p.sessions.map(x => `${x.id}@${x.date}`).sort()
  );
});

test('malformed data never throws and never invents numbers', () => {
  assert.equal(buildDiagnosticPlan({ plan: null, today: TODAY }).hasQuizData, false);
  assert.equal(buildDiagnosticPlan({ plan: plan([]), today: 'مش تاريخ' }).subjects.length, 0);
  const broken = plan([
    s('x', '2026-12-22', Number.NaN, { subjectId: undefined, subjectNameAr: undefined }),
    s('y', 'تاريخ بايظ', 40, physics),
    null as unknown as StudySession,
    s('z', '2026-12-23', -50, physics)
  ], Number.NaN);
  const r = buildDiagnosticPlan({
    plan: broken, today: TODAY, daysOff: [5, 9, -1, 2.5] as number[],
    quizResults: [
      quiz('', 'فاضي', 5),
      quiz('g|sec-3|physics|ar|1', 'الحركة', 99, 10), // صح أكبر من الإجمالي بيتحصر
      quiz('g|sec-3|physics|ar|2', 'العجلة', Number.NaN, 10),
      null as unknown as QuizResult
    ]
  });
  const phys = r.subjects.find(x => x.subjectId === 'physics')!;
  assert.equal(phys.accuracyPercent, 100);
  assert.equal(phys.remainingMinutes, 0); // دقايق سالبة اتحصرت لصفر
  assert.ok(Number.isFinite(r.freeCapacityMinutes));
  assert.ok(r.subjects.every(x => Number.isFinite(x.recommendedMinutes)));
});
