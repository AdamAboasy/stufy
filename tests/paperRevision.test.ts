import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  attachPapersToPlan,
  paperMinutes,
  paperStatus,
  paperSummary,
  papersFor,
  stageIsMapped,
  type PaperCoverage,
  type PaperMap
} from '../src/lib/paperRevision.ts';
import { buildCurriculumPlan } from '../src/lib/curriculumPlanner.ts';
import { buildPathCurriculum } from '../src/data/pathCurriculum.ts';
import type { GeneratedPlan, StudySession } from '../src/types/index.ts';

const paper = (overrides: Partial<PaperCoverage> = {}): PaperCoverage => ({
  paperId: 'g|sec-3|arabic|ext-kyan-nahw|u1-test|0',
  bankKey: 'g|sec-3|arabic|ext-kyan-nahw',
  rowSlug: 'u1-test|0',
  title: 'الوحدة الأولى — اختبار شامل على الوحدة',
  stage: 'sec-3',
  subject: 'arabic',
  bookKey: 'g|sec-3|arabic|ar',
  questions: 10,
  mappedQuestions: 10,
  unmappedQuestions: 0,
  covers: ['sec-3|arabic|sec-3-arabic-m5|1'],
  basis: 'content',
  lessonEvidence: [{ lessonId: 'sec-3|arabic|sec-3-arabic-m5|1', title: 'الوحدة الأولى: النطق والإملاء', chapterTitle: 'التدريبات اللغوية', questions: 10 }],
  unmapped: [],
  ...overrides
});

const map = (papers: PaperCoverage[]): PaperMap => ({
  version: 1,
  generatedBy: 'scripts/curriculum/paper_lessons.py',
  stages: ['sec-3'],
  papers,
  skipped: []
});

const session = (overrides: Partial<StudySession>): StudySession => ({
  id: 's1',
  dayIndex: 0,
  date: '2026-12-06',
  chapterTitle: 'chapter',
  chapterTitleAr: 'باب',
  pageFrom: 0,
  pageTo: 0,
  durationMinutes: 45,
  kind: 'study',
  roundNumber: 0,
  title: 'lesson',
  titleAr: 'درس',
  isCompleted: false,
  ...overrides
});

test('a paper with no mapped lessons is never offered', () => {
  const status = paperStatus(paper({ covers: [], basis: 'none' }), []);
  assert.equal(status.state, 'unmapped');
  assert.match(status.reasonAr!, /مش داخلة الخطة/);
});

test('a paper is locked while a lesson it covers is open, and says which', () => {
  const status = paperStatus(paper(), ['sec-3|arabic|sec-3-arabic-m2|1'], {
    'sec-3|arabic|sec-3-arabic-m5|1': 'الوحدة الأولى: النطق والإملاء'
  });
  assert.equal(status.state, 'locked');
  assert.deepEqual(status.missing, ['sec-3|arabic|sec-3-arabic-m5|1']);
  assert.match(status.reasonAr!, /النطق والإملاء/);
});

test('a paper opens once every lesson it covers is completed', () => {
  const status = paperStatus(paper(), ['sec-3|arabic|sec-3-arabic-m5|1']);
  assert.equal(status.state, 'available');
  assert.deepEqual(status.missing, []);
});

test('a chapter-level paper waits for the whole chapter', () => {
  const chapterPaper = paper({
    paperId: 'ext|sec-3|english|giants-u1u2-model-a|0',
    bankKey: 'ext|sec-3|english|giants-u1u2-model-a',
    subject: 'english',
    bookKey: 'g|sec-3|english|any',
    covers: ['sec-3|english|sec-3-english-m1|1', 'sec-3|english|sec-3-english-m1|2', 'sec-3|english|sec-3-english-m1|3'],
    basis: 'chapter'
  });
  assert.equal(paperStatus(chapterPaper, ['sec-3|english|sec-3-english-m1|1']).state, 'locked');
  assert.equal(paperStatus(chapterPaper, chapterPaper.covers).state, 'available');
});

test('only a mapped stage offers papers, and only from the student banks', () => {
  const papers = map([
    paper(),
    paper({ paperId: 'other', bankKey: 'g|prep-3|english|any', stage: 'prep-3' }),
    paper({ paperId: 'foreign', bankKey: 'g|sec-3|physics|ext-tafawwoq', subject: 'physics' })
  ]);
  assert.equal(papersFor(papers, { stageId: 'prep-3' }).length, 0);
  assert.equal(papersFor(papers, { stageId: 'sec-3' }).length, 2);
  assert.equal(papersFor(papers, { stageId: 'sec-3', subjectId: 'arabic' }).length, 1);
  assert.equal(papersFor(papers, { stageId: 'sec-3', bankKeys: ['g|sec-3|arabic|ext-kyan-nahw'] }).length, 1);
  assert.equal(stageIsMapped(papers, 'sec-2'), false);
});

test('a paper is placed after its lesson, as revision, never as study', () => {
  const plan: GeneratedPlan = {
    id: 'p',
    bookId: 'b',
    bookTitle: 'b',
    subject: 'arabic',
    totalPages: 0,
    chapters: [],
    examDate: '2027-01-30',
    revisionRounds: 1,
    dailyMinutes: 180,
    startDate: '2026-12-06',
    firstPassEndDate: '2026-12-20',
    createdAt: '2026-12-01',
    sessions: [
      session({ id: 'a', date: '2026-12-06', dayIndex: 0, lessonId: 'sec-3|arabic|sec-3-arabic-m5|1', isCompleted: true }),
      session({ id: 'b', date: '2026-12-07', dayIndex: 1, lessonId: 'sec-3|arabic|sec-3-arabic-m5|2', isCompleted: true })
    ],
    rounds: []
  };
  const { plan: withPapers, placed } = attachPapersToPlan(plan, [paper()], ['sec-3|arabic|sec-3-arabic-m5|1']);
  assert.equal(placed.length, 1);
  const added = withPapers.sessions.find(s => s.paper)!;
  assert.equal(added.kind, 'revision');
  assert.equal(added.roundNumber, 0);
  assert.equal(added.lessonId, undefined);
  assert.equal(added.date, '2026-12-06');
  assert.deepEqual(added.paper!.covers, ['sec-3|arabic|sec-3-arabic-m5|1']);
  assert.equal(added.durationMinutes, paperMinutes(10));
});

test('a paper whose lesson is not completed yet waits, and says why', () => {
  const plan: GeneratedPlan = {
    id: 'p', bookId: 'b', bookTitle: 'b', subject: 'arabic', totalPages: 0, chapters: [],
    examDate: '2027-01-30', revisionRounds: 1, dailyMinutes: 180, startDate: '2026-12-06',
    firstPassEndDate: '2026-12-20', createdAt: '2026-12-01',
    sessions: [session({ id: 'a', lessonId: 'sec-3|arabic|sec-3-arabic-m5|1', isCompleted: false })],
    rounds: []
  };
  const { plan: withPapers, placed, notPlaced } = attachPapersToPlan(plan, [paper()], []);
  assert.equal(placed.length, 0);
  assert.equal(withPapers.sessions.length, 1);
  assert.match(notPlaced[0].reason, /waiting on 1 lesson/);
});

test('the same paper is not added twice, and a finished one stays put', () => {
  const base: GeneratedPlan = {
    id: 'p', bookId: 'b', bookTitle: 'b', subject: 'arabic', totalPages: 0, chapters: [],
    examDate: '2027-01-30', revisionRounds: 1, dailyMinutes: 180, startDate: '2026-12-06',
    firstPassEndDate: '2026-12-20', createdAt: '2026-12-01',
    sessions: [session({ id: 'a', lessonId: 'sec-3|arabic|sec-3-arabic-m5|1', isCompleted: true })],
    rounds: []
  };
  const once = attachPapersToPlan(base, [paper()], ['sec-3|arabic|sec-3-arabic-m5|1']).plan;
  const twice = attachPapersToPlan(once, [paper()], ['sec-3|arabic|sec-3-arabic-m5|1']).plan;
  assert.equal(twice.sessions.filter(s => s.paper).length, 1);
});

test('a full day pushes the paper to the next day with room', () => {
  const plan: GeneratedPlan = {
    id: 'p', bookId: 'b', bookTitle: 'b', subject: 'arabic', totalPages: 0, chapters: [],
    examDate: '2027-01-30', revisionRounds: 1, dailyMinutes: 120, startDate: '2026-12-06',
    firstPassEndDate: '2026-12-20', createdAt: '2026-12-01',
    sessions: [
      session({ id: 'a', date: '2026-12-06', dayIndex: 0, lessonId: 'sec-3|arabic|sec-3-arabic-m5|1', isCompleted: true, durationMinutes: 110 }),
      session({ id: 'b', date: '2026-12-07', dayIndex: 1, durationMinutes: 30 })
    ],
    rounds: []
  };
  const { plan: withPapers } = attachPapersToPlan(plan, [paper({ questions: 40 })], ['sec-3|arabic|sec-3-arabic-m5|1']);
  const added = withPapers.sessions.find(s => s.paper)!;
  assert.equal(added.date, '2026-12-07');
  assert.equal(added.durationMinutes, 80);
});

test('paperSummary counts what the student can open now and what waits', () => {
  const summary = paperSummary([paper(), paper({ paperId: 'x', covers: ['sec-3|arabic|sec-3-arabic-m2|1'] }), paper({ paperId: 'y', covers: [] })], ['sec-3|arabic|sec-3-arabic-m5|1']);
  assert.equal(summary.available, 1);
  assert.equal(summary.locked, 1);
  assert.equal(summary.unmapped, 1);
});

test('the real plan for a third-secondary student gets the papers it earned', () => {
  const curriculum = buildPathCurriculum({
    stageId: 'sec-3',
    path: { languageTrack: 'arabic', system: 'general', generalStream: 'science', secondLanguage: 'french' }
  })!;
  const plan = buildCurriculumPlan({
    curriculum,
    examDate: '2027-05-20',
    dailyHours: 3,
    daysOff: [5],
    revisionRounds: 1,
    startDate: '2026-12-06'
  });
  const arabic = plan.sessions.filter(s => s.subjectId === 'arabic' && s.lessonId);
  assert.ok(arabic.length > 0);
  const first = arabic[0];
  const realPaper = paper({
    covers: [first.lessonId!],
    lessonEvidence: [{ lessonId: first.lessonId!, title: 'درس', chapterTitle: 'باب', questions: 10 }]
  });
  const { placed } = attachPapersToPlan(plan, [realPaper], [first.lessonId!]);
  assert.equal(placed.length, 1);
  assert.ok(placed[0].session.date >= first.date);
});
