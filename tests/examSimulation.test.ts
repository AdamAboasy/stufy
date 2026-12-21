import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSimulationSpec,
  gradeSimulation,
  normalizeSimulationCount,
  selectSimulationQuestions,
  simulationDurationSeconds,
  simulationResultView,
  MIN_SIMULATION_QUESTIONS,
  SECONDS_PER_QUESTION,
  SIMULATION_COUNTS,
  type SimulationInput
} from '../src/lib/examSimulation.ts';
import { PLAN_LIMITS } from '../src/lib/plans.ts';
import type { BankMeta } from '../src/lib/questionIndex.ts';
import type { GeneratedQuestion } from '../src/lib/questions.ts';
import { emptyUsage } from '../src/lib/tierGates.ts';
import type { QuizResult, StudySession } from '../src/types/index.ts';

const NOW = new Date(2026, 11, 21, 10, 0, 0);

const meta = (
  subject: string,
  lessons: Array<{ slug: string; title?: string; from: number; to: number; graded: number }>
): BankMeta => ({
  bookKey: `g|sec-1|${subject}|ar`,
  file: `${subject}.json`,
  questions: lessons.reduce((sum, lesson) => sum + lesson.graded, 0),
  problems: 0,
  lessons: lessons.map(lesson => [
    lesson.slug,
    lesson.title ?? `درس ${lesson.slug}`,
    lesson.from,
    lesson.to,
    lesson.graded,
    0,
    lesson.graded,
    0
  ])
});

const session = (over: Partial<StudySession>): StudySession =>
  ({
    id: 's1',
    dayIndex: 0,
    date: '2026-12-20',
    chapterTitle: 'Chapter',
    chapterTitleAr: 'باب',
    pageFrom: 1,
    pageTo: 10,
    durationMinutes: 60,
    kind: 'study',
    roundNumber: 0,
    title: 'Lesson',
    titleAr: 'درس',
    isCompleted: true,
    subjectId: 'arabic',
    ...over
  }) as StudySession;

const input = (over: Partial<SimulationInput>): SimulationInput => ({
  metas: [],
  sessions: [],
  quizResults: [],
  requestedCount: 10,
  limits: PLAN_LIMITS.Pro,
  usage: null,
  now: NOW,
  seed: 'student-1|2026-12-21',
  ...over
});

const twoSubjects = () =>
  input({
    metas: [
      meta('arabic', [{ slug: 'a1', from: 1, to: 10, graded: 50 }]),
      meta('math', [{ slug: 'm1', from: 1, to: 10, graded: 50 }])
    ],
    sessions: [
      session({ id: 'sa', subjectId: 'arabic', durationMinutes: 180 }),
      session({ id: 'sm', subjectId: 'math', durationMinutes: 60 })
    ],
    requestedCount: 20
  });

test('counts are 10/20/30 and time is two minutes a question', () => {
  assert.deepEqual([...SIMULATION_COUNTS], [10, 20, 30]);
  assert.equal(SECONDS_PER_QUESTION, 120);
  assert.equal(simulationDurationSeconds(10), 1200);
  assert.equal(simulationDurationSeconds(30), 3600);
  assert.equal(simulationDurationSeconds(0), 0);
  assert.equal(simulationDurationSeconds(Number.NaN), 0);
  assert.equal(normalizeSimulationCount(20), 20);
  assert.equal(normalizeSimulationCount(27), 30);
  assert.equal(normalizeSimulationCount(Number.NaN), 10);
  assert.equal(normalizeSimulationCount(-5), 10);
});

test('distribution follows studied load across subjects', () => {
  const spec = buildSimulationSpec(twoSubjects());
  assert.equal(spec.status, 'ready');
  assert.equal(spec.totalQuestions, 20);
  assert.equal(spec.durationSeconds, 2400);
  const bySubject = Object.fromEntries(spec.allocations.map(row => [row.subject, row.count]));
  assert.deepEqual(bySubject, { arabic: 15, math: 5 });
});

test('a weak lesson joins the pool with bonus weight even without a completed session', () => {
  const weak: QuizResult = {
    lessonId: 'g|sec-1|physics|ar|p1',
    lessonTitle: 'درس فيزياء',
    correct: 2,
    total: 10,
    at: '2026-12-20T10:00:00Z'
  };
  const spec = buildSimulationSpec(
    input({
      metas: [
        meta('arabic', [{ slug: 'a1', from: 1, to: 10, graded: 50 }]),
        meta('physics', [{ slug: 'p1', from: 1, to: 10, graded: 50 }])
      ],
      sessions: [session({ subjectId: 'arabic', durationMinutes: 60 })],
      quizResults: [weak],
      requestedCount: 10
    })
  );
  assert.equal(spec.status, 'ready');
  // عربي ٦٠ دقيقة، وفيزياء ضعيفة ١٥ أساس + ٤٥ وزن ضعف = ٦٠، فالنص بالنص
  const bySubject = Object.fromEntries(spec.allocations.map(row => [row.subject, row.count]));
  assert.deepEqual(bySubject, { arabic: 5, physics: 5 });
  assert.equal(spec.candidates.find(c => c.subject === 'physics')?.weak, true);
});

test('a subject capped by its bank hands the rest to subjects with room', () => {
  const spec = buildSimulationSpec(
    input({
      metas: [
        meta('arabic', [{ slug: 'a1', from: 1, to: 10, graded: 3 }]),
        meta('math', [{ slug: 'm1', from: 1, to: 10, graded: 50 }])
      ],
      sessions: [
        session({ id: 'sa', subjectId: 'arabic', durationMinutes: 600 }),
        session({ id: 'sm', subjectId: 'math', durationMinutes: 30 })
      ],
      requestedCount: 10
    })
  );
  assert.equal(spec.status, 'ready');
  const bySubject = Object.fromEntries(spec.allocations.map(row => [row.subject, row.count]));
  assert.deepEqual(bySubject, { arabic: 3, math: 7 });
});

test('plan gates are the lesson exam gates: no exams, weekly cap, daily questions', () => {
  const free = buildSimulationSpec({ ...twoSubjects(), limits: PLAN_LIMITS.Free });
  assert.equal(free.status, 'exam-blocked');
  assert.equal(free.limitReason, 'none-in-plan');
  assert.equal(free.totalQuestions, 0);

  const weeklyUsed = { ...emptyUsage(NOW), examWeekCount: 1, examMonthCount: 1 };
  const weekly = buildSimulationSpec({ ...twoSubjects(), usage: weeklyUsed });
  assert.equal(weekly.status, 'exam-blocked');
  assert.equal(weekly.limitReason, 'weekly');

  const dailyShrunk = buildSimulationSpec({
    ...twoSubjects(),
    limits: PLAN_LIMITS.Basic,
    usage: { ...emptyUsage(NOW), qCount: 55 }
  });
  assert.equal(dailyShrunk.status, 'ready');
  assert.equal(dailyShrunk.totalQuestions, 5);
  assert.equal(dailyShrunk.dailyLeft, 5);
  assert.ok(dailyShrunk.cappedBy.includes('daily'));

  const dailyGone = buildSimulationSpec({
    ...twoSubjects(),
    limits: PLAN_LIMITS.Basic,
    usage: { ...emptyUsage(NOW), qCount: 60 }
  });
  assert.equal(dailyGone.status, 'daily-blocked');
  assert.equal(dailyGone.limitReason, 'daily-cap');

  const dailyTooFew = buildSimulationSpec({
    ...twoSubjects(),
    limits: PLAN_LIMITS.Basic,
    usage: { ...emptyUsage(NOW), qCount: 58 }
  });
  assert.equal(dailyTooFew.status, 'insufficient');
  assert.ok(dailyTooFew.cappedBy.includes('daily'));
});

test('the per-lesson cap trims each lesson, not the whole simulation', () => {
  const spec = buildSimulationSpec({
    ...twoSubjects(),
    limits: { ...PLAN_LIMITS.Pro, maxQuestionsPerLesson: 4 },
    requestedCount: 10
  });
  assert.equal(spec.status, 'ready');
  assert.equal(spec.availableTotal, 8);
  assert.equal(spec.totalQuestions, 8);
  assert.ok(spec.cappedBy.includes('per-lesson'));
  for (const subject of spec.allocations) {
    for (const lesson of subject.lessons) assert.ok(lesson.count <= 4);
  }
});

test('insufficient bank is a smaller honest exam, and too few is no exam', () => {
  const smaller = buildSimulationSpec(
    input({
      metas: [meta('arabic', [{ slug: 'a1', from: 1, to: 10, graded: 7 }])],
      sessions: [session({})],
      requestedCount: 30
    })
  );
  assert.equal(smaller.status, 'ready');
  assert.equal(smaller.totalQuestions, 7);
  assert.ok(smaller.cappedBy.includes('bank'));

  const tooFew = buildSimulationSpec(
    input({
      metas: [meta('arabic', [{ slug: 'a1', from: 1, to: 10, graded: MIN_SIMULATION_QUESTIONS - 1 }])],
      sessions: [session({})],
      requestedCount: 10
    })
  );
  assert.equal(tooFew.status, 'insufficient');
  assert.equal(tooFew.totalQuestions, 0);
  assert.deepEqual(tooFew.allocations, []);
});

test('nothing studied is an honest empty state, and unstudied lessons never fill the exam', () => {
  const empty = buildSimulationSpec(
    input({
      metas: [meta('arabic', [{ slug: 'a1', from: 1, to: 10, graded: 50 }])],
      sessions: [session({ isCompleted: false })]
    })
  );
  assert.equal(empty.status, 'empty');
  assert.deepEqual(empty.candidates, []);

  const mockOnly = buildSimulationSpec(
    input({
      metas: [meta('arabic', [{ slug: 'a1', from: 1, to: 10, graded: 50 }])],
      sessions: [session({ kind: 'mock' })]
    })
  );
  assert.equal(mockOnly.status, 'empty');

  // جلسة عربي صفحاتها بتتقاطع مع كتاب رياضة كمان: المادة هي الحارس
  const wrongBook = buildSimulationSpec(
    input({
      metas: [meta('math', [{ slug: 'm1', from: 1, to: 10, graded: 50 }])],
      sessions: [session({ subjectId: 'arabic' })]
    })
  );
  assert.equal(wrongBook.status, 'empty');
});

test('malformed data never crashes and never invents candidates', () => {
  const spec = buildSimulationSpec(
    input({
      metas: null,
      sessions: [
        session({ pageFrom: Number.NaN }),
        session({ subjectId: undefined }),
        null as unknown as StudySession
      ],
      quizResults: [
        { lessonId: '', lessonTitle: '', correct: Number.NaN, total: 0, at: 'x' },
        null as unknown as QuizResult
      ],
      requestedCount: Number.NaN
    })
  );
  assert.equal(spec.status, 'empty');
  assert.equal(spec.requested, 10);

  const badMinutes = buildSimulationSpec(
    input({
      metas: [meta('arabic', [{ slug: 'a1', from: 1, to: 10, graded: 50 }])],
      sessions: [session({ durationMinutes: Number.POSITIVE_INFINITY })]
    })
  );
  assert.equal(badMinutes.status, 'ready');
  assert.ok(Number.isFinite(badMinutes.candidates[0].weightMinutes));
});

const question = (lessonId: string, n: number, over: Partial<GeneratedQuestion> = {}): GeneratedQuestion => ({
  id: `${lessonId}-q${n}`,
  lessonId,
  format: 'mcq',
  prompt: `سؤال ${n}`,
  options: ['أ', 'ب'],
  answer: 'أ',
  generated: true,
  sourcePage: 1,
  source: 'printed',
  ...over
});

test('selection is stable for the day seed and changes with another seed', () => {
  const base = input({
    metas: [meta('arabic', [{ slug: 'a1', from: 1, to: 10, graded: 50 }])],
    sessions: [session({})],
    requestedCount: 10
  });
  const spec = buildSimulationSpec(base);
  const lessonId = spec.allocations[0].lessons[0].lessonId;
  const pool = Array.from({ length: 40 }, (_, i) => question(lessonId, i + 1));
  const first = selectSimulationQuestions(spec, new Map([[lessonId, pool]])).map(item => item.question.id);
  const again = selectSimulationQuestions(spec, new Map([[lessonId, [...pool].reverse()]])).map(
    item => item.question.id
  );
  assert.deepEqual(again, first);
  assert.equal(new Set(first).size, 10);

  const otherDay = buildSimulationSpec({ ...base, seed: 'student-1|2026-12-22' });
  const other = selectSimulationQuestions(otherDay, new Map([[lessonId, pool]])).map(item => item.question.id);
  assert.notDeepEqual(other, first);
});

test('selection takes only auto-marked questions from the allocated lesson, once each', () => {
  const spec = buildSimulationSpec(
    input({
      metas: [meta('arabic', [{ slug: 'a1', from: 1, to: 10, graded: 50 }])],
      sessions: [session({})],
      requestedCount: 10
    })
  );
  const lessonId = spec.allocations[0].lessons[0].lessonId;
  const pool = [
    ...Array.from({ length: 6 }, (_, i) => question(lessonId, i + 1)),
    question(lessonId, 1),
    question(lessonId, 99, { format: 'open', options: undefined }),
    question('g|sec-1|math|ar|m1', 7)
  ];
  const picked = selectSimulationQuestions(spec, { [lessonId]: pool });
  assert.equal(picked.length, 6);
  assert.equal(new Set(picked.map(item => item.question.id)).size, 6);
});

test('grading groups by lesson without double counting, unanswered counts wrong', () => {
  const spec = buildSimulationSpec(twoSubjects());
  const pools = new Map<string, GeneratedQuestion[]>();
  for (const subject of spec.allocations) {
    for (const lesson of subject.lessons) {
      pools.set(
        lesson.lessonId,
        Array.from({ length: 30 }, (_, i) => question(lesson.lessonId, i + 1))
      );
    }
  }
  const selected = selectSimulationQuestions(spec, pools);
  assert.equal(selected.length, 20);
  const answers: Record<string, string> = {};
  selected.slice(0, 12).forEach(item => {
    answers[item.question.id] = 'أ';
  });
  selected.slice(12, 15).forEach(item => {
    answers[item.question.id] = 'ب';
  });
  const graded = gradeSimulation(selected, answers);
  assert.equal(graded.total, 20);
  assert.equal(graded.correct, 12);
  assert.equal(
    graded.perLesson.reduce((sum, lesson) => sum + lesson.total, 0),
    20
  );
  assert.equal(
    graded.perLesson.reduce((sum, lesson) => sum + lesson.outcomes.length, 0),
    20
  );
  assert.deepEqual(
    graded.perLesson.map(lesson => lesson.subject).sort(),
    ['arabic', 'math']
  );
});

test('the student sees the score only when guardian reporting is not in the plan', () => {
  const guardian = simulationResultView({ correct: 15, total: 20, guardianReportingInPlan: true });
  assert.deepEqual(guardian, { showScore: false });
  assert.ok(!('percent' in guardian));
  assert.ok(!('correct' in guardian));

  const student = simulationResultView({ correct: 15, total: 20, guardianReportingInPlan: false });
  assert.deepEqual(student, { showScore: true, correct: 15, total: 20, percent: 75 });
});
