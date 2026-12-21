import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPlacementSpec,
  gradePlacement,
  placementPromptState,
  placementResultView,
  sanitizePlacementState,
  selectPlacementQuestions,
  MAX_PLACEMENT_QUESTIONS,
  MIN_PLACEMENT_QUESTIONS,
  PLACEMENT_QUESTIONS_PER_SUBJECT,
  type PlacementInput
} from '../src/lib/placementDiagnostic.ts';
import { PLAN_LIMITS } from '../src/lib/plans.ts';
import type { BankMeta } from '../src/lib/questionIndex.ts';
import type { GeneratedQuestion } from '../src/lib/questions.ts';
import { emptyUsage } from '../src/lib/tierGates.ts';
import type { StudySession } from '../src/types/index.ts';

const NOW = new Date(2026, 11, 21, 10, 0, 0);

const meta = (
  subject: string,
  lessons: Array<{ slug: string; from: number; to: number; graded: number }>,
  track = 'ar'
): BankMeta => ({
  bookKey: `g|sec-1|${subject}|${track}`,
  file: `${subject}-${track}.json`,
  questions: lessons.reduce((sum, lesson) => sum + lesson.graded, 0),
  problems: 0,
  lessons: lessons.map(lesson => [
    lesson.slug,
    `درس ${lesson.slug}`,
    lesson.from,
    lesson.to,
    lesson.graded,
    0,
    lesson.graded,
    0
  ])
});

const manyLessons = (prefix: string, count: number, graded = 20) =>
  Array.from({ length: count }, (_, i) => ({
    slug: `${prefix}${i + 1}`,
    from: i * 10 + 1,
    to: i * 10 + 10,
    graded
  }));

const session = (over: Partial<StudySession>): StudySession =>
  ({
    id: 's1',
    dayIndex: 0,
    date: '2026-12-20',
    chapterTitle: 'Chapter',
    chapterTitleAr: 'باب',
    pageFrom: 1,
    pageTo: 30,
    durationMinutes: 60,
    kind: 'study',
    roundNumber: 0,
    title: 'Lesson',
    titleAr: 'درس',
    isCompleted: true,
    subjectId: 'arabic',
    ...over
  }) as StudySession;

const input = (over: Partial<PlacementInput>): PlacementInput => ({
  metas: [],
  sessions: [],
  quizResults: [],
  limits: PLAN_LIMITS.Pro,
  usage: null,
  now: NOW,
  seed: 'student-1|2026-12-21',
  ...over
});

const threeSubjects = () =>
  input({
    metas: [
      meta('arabic', manyLessons('a', 12)),
      meta('math', manyLessons('m', 12)),
      meta('english', manyLessons('e', 12))
    ]
  });

test('new student samples two questions per subject from early lessons only', () => {
  const spec = buildPlacementSpec(threeSubjects());
  assert.equal(spec.status, 'ready');
  assert.equal(spec.mode, 'exam');
  assert.equal(spec.returning, false);
  assert.equal(spec.totalQuestions, 3 * PLACEMENT_QUESTIONS_PER_SUBJECT);
  assert.equal(spec.subjectsAvailable, 3);
  for (const subject of spec.allocations) {
    assert.equal(subject.count, 2);
    assert.equal(subject.lessons.length, 2);
    for (const lesson of subject.lessons) {
      const n = Number(lesson.lessonId.split('|').at(-1)?.slice(1));
      assert.ok(n >= 1 && n <= 6, `lesson ${lesson.lessonId} is beyond the early pool`);
      assert.equal(lesson.count, 1);
      assert.equal(lesson.curriculumLessonId, undefined);
    }
  }
});

test('returning student samples before the current plan point per subject', () => {
  const spec = buildPlacementSpec(
    input({
      metas: [meta('arabic', manyLessons('a', 12)), meta('math', manyLessons('m', 12))],
      sessions: [
        session({ id: 'sa', subjectId: 'arabic', pageFrom: 81, pageTo: 100, lessonId: 'sec-1|arabic|ch|9' })
      ]
    })
  );
  assert.equal(spec.status, 'ready');
  assert.equal(spec.returning, true);
  const arabic = spec.allocations.find(subject => subject.subject === 'arabic');
  assert.ok(arabic);
  for (const lesson of arabic.lessons) {
    const n = Number(lesson.lessonId.split('|').at(-1)?.slice(1));
    assert.ok(n <= 10, `lesson ${lesson.lessonId} starts after the plan point`);
  }
  // مادة لسه ما بدأهاش بتاخد من أول دروسها بدل ما تختفي
  const math = spec.allocations.find(subject => subject.subject === 'math');
  assert.ok(math);
  for (const lesson of math.lessons) {
    const n = Number(lesson.lessonId.split('|').at(-1)?.slice(1));
    assert.ok(n <= 6);
  }
});

test('language variants of one subject count once, Arabic book first', () => {
  const spec = buildPlacementSpec(
    input({
      metas: [
        meta('chemistry', manyLessons('c', 8), 'en'),
        meta('chemistry', manyLessons('c', 8), 'ar'),
        meta('biology', manyLessons('b', 8))
      ]
    })
  );
  assert.equal(spec.subjectsAvailable, 2);
  assert.equal(spec.totalQuestions, 4);
  const chemistry = spec.allocations.find(subject => subject.subject === 'chemistry');
  assert.ok(chemistry?.lessons.every(lesson => lesson.bookKey.endsWith('|ar')));
});

test('total cap spreads across subjects and says so', () => {
  const metas = Array.from({ length: 14 }, (_, i) => meta(`subject${i}`, manyLessons(`s${i}-`, 4)));
  const spec = buildPlacementSpec(input({ metas }));
  assert.equal(spec.status, 'ready');
  assert.equal(spec.totalQuestions, MAX_PLACEMENT_QUESTIONS);
  // سؤال من كل مادة الأول: السقف بيقص السؤال التاني مش مواد كاملة
  assert.equal(spec.allocations.length, 14);
  assert.equal(spec.subjectsAvailable, 14);
  assert.ok(spec.cappedBy.includes('total'));
  assert.deepEqual(
    spec.allocations.map(subject => subject.count).sort(),
    [1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2]
  );
});

test('daily cap trims depth before dropping subjects', () => {
  const usage = { ...emptyUsage(NOW), qCount: 55 };
  const spec = buildPlacementSpec({ ...threeSubjects(), limits: PLAN_LIMITS.Basic, usage });
  assert.equal(spec.status, 'ready');
  assert.equal(spec.totalQuestions, 5);
  assert.equal(spec.allocations.length, 3);
  assert.deepEqual(
    spec.allocations.map(subject => subject.count).sort(),
    [1, 2, 2]
  );
  assert.ok(spec.cappedBy.includes('daily'));
  assert.equal(spec.dailyLeft, 5);
});

test('free plan and spent exam allowance fall back to review mode, not a fake exam', () => {
  const free = buildPlacementSpec({ ...threeSubjects(), limits: PLAN_LIMITS.Free });
  assert.equal(free.status, 'ready');
  assert.equal(free.mode, 'review');
  assert.equal(free.limitReason, 'none-in-plan');
  assert.equal(free.totalQuestions, 6);

  const usage = { ...emptyUsage(NOW), examWeekCount: 1 };
  const spent = buildPlacementSpec({ ...threeSubjects(), limits: PLAN_LIMITS.Pro, usage });
  assert.equal(spent.status, 'ready');
  assert.equal(spent.mode, 'review');
  assert.equal(spent.limitReason, 'weekly');
});

test('daily limit spent blocks serving, tiny bank is insufficient, no bank is empty', () => {
  const usage = { ...emptyUsage(NOW), qCount: 60 };
  const blocked = buildPlacementSpec({ ...threeSubjects(), limits: PLAN_LIMITS.Basic, usage });
  assert.equal(blocked.status, 'daily-blocked');
  assert.equal(blocked.limitReason, 'daily-cap');
  assert.equal(blocked.totalQuestions, 0);

  const tiny = buildPlacementSpec(
    input({ metas: [meta('arabic', [{ slug: 'a1', from: 1, to: 10, graded: 3 }])] })
  );
  assert.equal(tiny.status, 'insufficient');
  assert.equal(tiny.totalQuestions, 0);
  assert.ok(MIN_PLACEMENT_QUESTIONS > 2);

  const empty = buildPlacementSpec(input({ metas: [] }));
  assert.equal(empty.status, 'empty');
  assert.equal(empty.subjectsAvailable, 0);
});

test('single lesson subject takes both questions from it, per-lesson cap respected', () => {
  const spec = buildPlacementSpec(
    input({
      metas: [
        meta('arabic', [{ slug: 'a1', from: 1, to: 10, graded: 30 }]),
        meta('math', manyLessons('m', 4)),
        meta('english', manyLessons('e', 4))
      ],
      limits: { ...PLAN_LIMITS.Pro, maxQuestionsPerLesson: 1 }
    })
  );
  assert.equal(spec.status, 'ready');
  const arabic = spec.allocations.find(subject => subject.subject === 'arabic');
  assert.equal(arabic?.count, 1);
  assert.ok(spec.cappedBy.includes('per-lesson'));
  assert.ok(spec.cappedBy.includes('bank'));
});

const question = (lessonId: string, n: number): GeneratedQuestion => ({
  id: `${lessonId}-q${n}`,
  lessonId,
  format: 'mcq',
  prompt: `سؤال ${n}`,
  options: ['أ', 'ب'],
  answer: 'أ',
  generated: true,
  sourcePage: 1,
  source: 'printed'
});

test('seed is stable for the attempt date and selection reuses simulation picking', () => {
  const first = buildPlacementSpec(threeSubjects());
  const again = buildPlacementSpec(threeSubjects());
  assert.deepEqual(again.allocations, first.allocations);

  const pools = new Map<string, GeneratedQuestion[]>();
  for (const subject of first.allocations) {
    for (const lesson of subject.lessons) {
      pools.set(
        lesson.lessonId,
        Array.from({ length: 20 }, (_, i) => question(lesson.lessonId, i + 1))
      );
    }
  }
  const picked = selectPlacementQuestions(first, pools);
  assert.equal(picked.length, first.totalQuestions);
  assert.equal(new Set(picked.map(item => item.question.id)).size, picked.length);
  assert.deepEqual(
    selectPlacementQuestions(first, pools).map(item => item.question.id),
    picked.map(item => item.question.id)
  );

  const graded = gradePlacement(picked, { [picked[0].question.id]: 'أ' });
  assert.equal(graded.total, picked.length);
  assert.equal(graded.correct, 1);
  assert.equal(
    graded.perLesson.reduce((sum, lesson) => sum + lesson.total, 0),
    picked.length
  );
  assert.ok(graded.perLesson.every(lesson => lesson.outcomes.length === lesson.total));
});

test('prompt shows for no quiz data, hides after skip or attempt, retakes after a month', () => {
  const todayIso = '2026-12-21';
  assert.equal(
    placementPromptState({ quizResults: [], placement: undefined, todayIso }),
    'prompt'
  );
  assert.equal(
    placementPromptState({
      quizResults: [{ lessonId: 'x', lessonTitle: 'درس', correct: 1, total: 2, at: '2026-12-20T10:00:00Z' }],
      placement: undefined,
      todayIso
    }),
    'hidden'
  );
  assert.equal(
    placementPromptState({
      quizResults: [],
      placement: { skippedAt: '2026-12-01T10:00:00Z' },
      todayIso
    }),
    'hidden'
  );
  assert.equal(
    placementPromptState({
      quizResults: [],
      placement: { skippedAt: '2026-11-01T10:00:00Z' },
      todayIso
    }),
    'prompt'
  );
  assert.equal(
    placementPromptState({
      quizResults: [{ lessonId: 'x', lessonTitle: 'درس', correct: 1, total: 2, at: '2026-12-01T10:00:00Z' }],
      placement: { lastAttemptAt: '2026-12-01T10:00:00Z' },
      todayIso
    }),
    'hidden'
  );
  assert.equal(
    placementPromptState({
      quizResults: [{ lessonId: 'x', lessonTitle: 'درس', correct: 1, total: 2, at: '2026-11-01T10:00:00Z' }],
      placement: { lastAttemptAt: '2026-11-01T10:00:00Z' },
      todayIso
    }),
    'retake'
  );
});

test('result view strips score and subject detail when guardian reporting is in plan', () => {
  const results = {
    correct: 3,
    total: 6,
    perLesson: [
      { lessonId: 'a', lessonTitle: 'درس', subject: 'arabic', correct: 2, total: 2, outcomes: [] },
      { lessonId: 'm', lessonTitle: 'درس', subject: 'math', correct: 1, total: 4, outcomes: [] }
    ]
  };
  const guardian = placementResultView({ results, guardianReportingInPlan: true });
  assert.deepEqual(guardian, { showScore: false });
  assert.equal('percent' in guardian, false);
  assert.equal('subjects' in guardian, false);

  const student = placementResultView({ results, guardianReportingInPlan: false });
  assert.equal(student.showScore, true);
  assert.equal(student.percent, 50);
  assert.deepEqual(student.subjects, [
    { subject: 'arabic', correct: 2, total: 2 },
    { subject: 'math', correct: 1, total: 4 }
  ]);
});

test('malformed input does not throw and state sanitizing drops junk keys', () => {
  const spec = buildPlacementSpec(
    input({
      metas: [null, { bookKey: 7 }, meta('arabic', manyLessons('a', 4))] as never,
      sessions: [null, { isCompleted: true }] as never,
      quizResults: [null, { lessonId: '', total: 'x' }] as never,
      seed: ''
    })
  );
  assert.equal(spec.status, 'insufficient');
  assert.equal(spec.returning, false);

  assert.deepEqual(sanitizePlacementState(null), {});
  assert.deepEqual(sanitizePlacementState('junk'), {});
  assert.deepEqual(
    sanitizePlacementState({
      lastAttemptAt: '2026-12-21T10:00:00Z',
      skippedAt: 'not a date',
      percent: 90
    }),
    { lastAttemptAt: '2026-12-21T10:00:00Z' }
  );
  assert.equal(
    placementPromptState({
      quizResults: null,
      placement: { lastAttemptAt: 'junk' } as never,
      todayIso: '2026-12-21'
    }),
    'prompt'
  );
});
