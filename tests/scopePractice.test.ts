import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  allocatePractice,
  buildPracticeTree,
  MAX_PRACTICE_BANKS,
  planPractice,
  practiceSeed,
  PRACTICE_COUNTS,
  scopeLessons,
  selectPracticeQuestions,
  type PracticeLesson
} from '../src/lib/scopePractice.ts';
import { banksForStudent } from '../src/lib/studentBanks.ts';
import { seededSort } from '../src/lib/seededOrder.ts';
import { PLAN_LIMITS } from '../src/lib/plans.ts';
import { buildPathCurriculum } from '../src/data/pathCurriculum.ts';
import type { BankMeta, Manifest } from '../src/lib/questionIndex.ts';
import type { GeneratedQuestion, QuestionBank } from '../src/lib/questions.ts';

const DIR = 'src/data/questions';
const manifest = JSON.parse(readFileSync(join(DIR, 'manifest.json'), 'utf8')) as Manifest;
const curriculum = buildPathCurriculum({
  stageId: 'sec-3',
  path: { system: 'general', languageTrack: 'arabic' } as never
});

/** بنك صناعي: الدروس بصفوف المانيفست، والأسئلة بعددها */
const bank = (bookKey: string, lessons: Array<[string, number, number]>): BankMeta => ({
  bookKey,
  file: `${bookKey.replace(/\|/g, '_')}.json`,
  questions: lessons.reduce((n, row) => n + row[1] + row[2], 0),
  problems: 0,
  lessons: lessons.map(([slug, graded, reviewed], index) => [
    slug,
    `درس ${slug}`,
    index * 10 + 1,
    index * 10 + 9,
    graded,
    reviewed,
    graded,
    0
  ]) as BankMeta['lessons']
});

const lesson = (id: string, graded: number, extra: Partial<PracticeLesson> = {}): PracticeLesson => ({
  bookKey: 'g|sec-3|chemistry|ar',
  lessonId: id,
  lessonTitle: id,
  subject: 'chemistry',
  graded,
  total: graded,
  ...extra
});

const question = (id: string, lessonId: string, format: GeneratedQuestion['format'] = 'mcq'): GeneratedQuestion => ({
  id,
  lessonId,
  format,
  prompt: `سؤال ${id}`,
  ...(format === 'mcq' ? { options: ['أ', 'ب'], answer: 'أ' } : {}),
  ...(format === 'open' ? { answer: 'إجابة نموذجية' } : {}),
  generated: true,
  sourcePage: 1,
  source: 'authored'
} as GeneratedQuestion);

const questionBank = (bookKey: string, questions: GeneratedQuestion[]): QuestionBank => ({
  bookKey,
  generated: true,
  questions,
  perLesson: []
});

test('الشجرة بتتحط على مواد الطالب بس: عربي + إنجليزي = مادتين، مش مواد المرحلة', () => {
  const metas = banksForStudent(manifest.banks, {
    stageId: 'sec-3',
    system: 'general',
    languageTrack: 'arabic',
    subjectIds: ['arabic', 'english'],
    maxSubjects: 2
  });
  const tree = buildPracticeTree({ metas, curriculum, stageId: 'sec-3' });
  assert.deepEqual(tree.subjects.map(subject => subject.id).sort(), ['arabic', 'english']);
  // المصحح آليًا بس اللي بيتحسب: المقالي (reviewed) مكانه كويز الدرس
  const graded = metas.reduce((n, meta) => n + meta.lessons.reduce((sum, row) => sum + row[4], 0), 0);
  assert.equal(tree.graded, graded);
});

test('قصّ الباقة على المواد بيمشي على الشجرة: طالب اختار ٤ وباقته مجاني بيشوف ٢', () => {
  const chosen = ['arabic', 'english', 'chemistry', 'biology'];
  const metas = banksForStudent(manifest.banks, {
    stageId: 'sec-3',
    system: 'general',
    languageTrack: 'arabic',
    subjectIds: chosen,
    maxSubjects: PLAN_LIMITS.Free.maxSubjects
  });
  const tree = buildPracticeTree({ metas, curriculum, stageId: 'sec-3' });
  assert.deepEqual(tree.subjects.map(subject => subject.id).sort(), ['arabic', 'english']);
});

test('الأبواب جاية من المنهج: دروس المادة = دروس أبوابها + الدروس اللي مالهاش باب', () => {
  const metas = banksForStudent(manifest.banks, {
    stageId: 'sec-3',
    system: 'general',
    languageTrack: 'arabic',
    subjectIds: ['chemistry'],
    maxSubjects: null
  });
  const tree = buildPracticeTree({ metas, curriculum, stageId: 'sec-3' });
  const chemistry = tree.subjects.find(subject => subject.id === 'chemistry');
  assert.ok(chemistry, 'مادة الكيمياء لازم تكون في الشجرة');
  const inChapters = chemistry.chapters.reduce((n, chapter) => n + chapter.lessons.length, 0);
  assert.equal(inChapters + chemistry.loose.length, chemistry.lessons);
  assert.ok(chemistry.chapters.length > 0, 'الكيمياء ليها أبواب في منهج الوزارة');
  for (const chapter of chemistry.chapters) {
    assert.ok(chapter.titleAr.length > 0);
    assert.equal(chapter.graded, chapter.lessons.reduce((n, item) => n + item.graded, 0));
  }
});

test('النطاق «باب» بيرجّع دروس الباب بس', () => {
  const metas = banksForStudent(manifest.banks, {
    stageId: 'sec-3',
    system: 'general',
    languageTrack: 'arabic',
    subjectIds: ['chemistry'],
    maxSubjects: null
  });
  const tree = buildPracticeTree({ metas, curriculum, stageId: 'sec-3' });
  const chapter = tree.subjects.find(subject => subject.id === 'chemistry')?.chapters[0];
  assert.ok(chapter);
  const scoped = scopeLessons(tree, { kind: 'chapter', subject: 'chemistry', chapterId: chapter.id });
  assert.equal(scoped.length, chapter.lessons.length);
  assert.ok(scoped.every(item => item.chapterId === chapter.id));
});

test('المجاني: ١٠ أسئلة من كل درس، وتدريب مصحّح من غير امتحان', () => {
  const lessons = [lesson('l1', 122), lesson('l2', 5)];
  const plan = planPractice({
    lessons,
    limits: PLAN_LIMITS.Free,
    usage: null,
    requested: 30,
    now: new Date('2026-12-25T20:00:00')
  });
  assert.equal(plan.perLessonCap, 10);
  assert.equal(plan.available, 15); // ١٠ من الأول + ٥ من التاني
  assert.equal(plan.served, 15);
  // التدريب بيتصحح ويتسجل في دفتر الأخطاء، بس مش بيتحسب امتحان على الباقة
  assert.equal(plan.mode, 'practice', 'المجاني من غير امتحانات');
  assert.equal(plan.examReason, 'none-in-plan');
});

test('شاطر: حد اليوم بيقص الجلسة، والباقي بيتقال', () => {
  const lessons = [lesson('l1', 200), lesson('l2', 200)];
  const plan = planPractice({
    lessons,
    limits: PLAN_LIMITS.Basic,
    usage: { qDay: '2026-12-25', qCount: 55, examMonth: '2026-12', examMonthCount: 0, examWeek: '2026-12-19', examWeekCount: 0 },
    requested: 30,
    now: new Date('2026-12-25T20:00:00')
  });
  assert.equal(plan.dailyLeft, 5);
  assert.equal(plan.served, 5);
  assert.deepEqual(plan.cappedBy, ['daily']);
  assert.equal(plan.mode, 'exam');
});

test('حد الامتحانات خلص: الجلسة بتتحول مراجعة بدل ما تتقفل', () => {
  const plan = planPractice({
    lessons: [lesson('l1', 40)],
    limits: PLAN_LIMITS.Basic,
    usage: { qDay: '2026-12-25', qCount: 0, examMonth: '2026-12', examMonthCount: 2, examWeek: '2026-12-19', examWeekCount: 2 },
    requested: 10,
    now: new Date('2026-12-25T20:00:00')
  });
  assert.equal(plan.mode, 'review');
  assert.equal(plan.examReason, 'monthly');
  assert.equal(plan.served, 10);
});

test('دحيح: كل أسئلة الدرس، والعدد اللي طلبه الطالب هو السقف', () => {
  const plan = planPractice({
    lessons: [lesson('l1', 500), lesson('l2', 500)],
    limits: PLAN_LIMITS.Pro,
    usage: null,
    requested: 20,
    now: new Date('2026-12-25T20:00:00')
  });
  assert.equal(plan.perLessonCap, Infinity);
  assert.equal(plan.available, 1000);
  assert.equal(plan.served, 20);
});

test('التوزيع round-robin: ١٠ أسئلة على ٥ دروس = ٢ لكل درس', () => {
  const lessons = [1, 2, 3, 4, 5].map(n => lesson(`l${n}`, 50));
  const plan = planPractice({
    lessons,
    limits: PLAN_LIMITS.Pro,
    usage: null,
    requested: 10,
    now: new Date('2026-12-25T20:00:00')
  });
  const allocations = allocatePractice({ plan, lessons, seed: 'student|2026-12-25|all' });
  assert.equal(allocations.length, 5);
  assert.ok(allocations.every(item => item.count === 2), JSON.stringify(allocations));
  assert.equal(allocations.reduce((n, item) => n + item.count, 0), 10);
});

test('الدرس اللي كله مقالي مش بيدخل التوزيع', () => {
  const lessons = [lesson('open-only', 0, { total: 8 }), lesson('graded', 20)];
  const plan = planPractice({
    lessons,
    limits: PLAN_LIMITS.Pro,
    usage: null,
    requested: 10,
    now: new Date('2026-12-25T20:00:00')
  });
  assert.equal(plan.available, 20);
  const allocations = allocatePractice({ plan, lessons, seed: 's' });
  assert.deepEqual(allocations.map(item => item.lesson.lessonId), ['graded']);
});

test('الاختيار بيتغير مع البذرة ويثبت معاها', () => {
  const lessons = [1, 2, 3, 4, 5, 6].map(n => lesson(`l${n}`, 40));
  const plan = planPractice({
    lessons,
    limits: PLAN_LIMITS.Pro,
    usage: null,
    requested: 10,
    now: new Date('2026-12-25T20:00:00')
  });
  const a = allocatePractice({ plan, lessons, seed: 'same' });
  const b = allocatePractice({ plan, lessons, seed: 'same' });
  const c = allocatePractice({ plan, lessons, seed: 'other' });
  assert.deepEqual(a, b, 'نفس البذرة = نفس التوزيع');
  assert.notDeepEqual(a, c, 'بذرة تانية = توزيع مختلف');
});

test('البذرة بتتغير باليوم وبزرار «بدّل الأسئلة»', () => {
  const base = practiceSeed({ studentId: 's1', day: '2026-12-25', scope: { kind: 'all' } });
  assert.notEqual(base, practiceSeed({ studentId: 's1', day: '2026-12-26', scope: { kind: 'all' } }));
  assert.notEqual(base, practiceSeed({ studentId: 's1', day: '2026-12-25', scope: { kind: 'all' }, nonce: 1 }));
  assert.equal(
    practiceSeed({ studentId: 's1', day: '2026-12-25', scope: { kind: 'all' } }),
    practiceSeed({ studentId: 's1', day: '2026-12-25', scope: { kind: 'all' }, nonce: 0 })
  );
  assert.notEqual(
    practiceSeed({ studentId: 's1', day: '2026-12-25', scope: { kind: 'all' } }),
    practiceSeed({ studentId: 's1', day: '2026-12-25', scope: { kind: 'subject', subject: 'arabic' } })
  );
});

test('الأسئلة: المصحح بس، من غير تكرار، وبالعدد الموزع', () => {
  const lessons = [lesson('l1', 20), lesson('l2', 20)];
  const plan = planPractice({
    lessons,
    limits: PLAN_LIMITS.Pro,
    usage: null,
    requested: 10,
    now: new Date('2026-12-25T20:00:00')
  });
  const allocations = allocatePractice({ plan, lessons, seed: 'x' });
  const pools = new Map<string, QuestionBank>([
    [
      'g|sec-3|chemistry|ar',
      questionBank('g|sec-3|chemistry|ar', [
        ...Array.from({ length: 20 }, (_, i) => question(`l1#${i}`, 'l1')),
        ...Array.from({ length: 20 }, (_, i) => question(`l2#${i}`, 'l2')),
        question('open1', 'l1', 'open')
      ])
    ]
  ]);
  const picked = selectPracticeQuestions({ allocations, pools, seed: 'x' });
  assert.equal(picked.length, 10);
  assert.equal(new Set(picked.map(item => item.question.id)).size, 10);
  assert.ok(picked.every(item => item.question.format !== 'open'), 'المقالي مش داخل الجلسة المختلطة');
  assert.deepEqual([...new Set(picked.map(item => item.lessonId))].sort(), ['l1', 'l2']);
  // كل سؤال شايل اسم درسه، عشان الشاشة تكتبه تحته
  assert.ok(picked.every(item => item.lessonTitle === item.lessonId));
});

test('بنك مش محمّل بيشيل دروسه بهدوء بدل ما يكسر الجلسة', () => {
  const lessons = [lesson('l1', 10, { bookKey: 'g|sec-3|chemistry|ar' }), lesson('l2', 10, { bookKey: 'g|sec-3|physics|ar', subject: 'physics' })];
  const plan = planPractice({
    lessons,
    limits: PLAN_LIMITS.Pro,
    usage: null,
    requested: 10,
    now: new Date('2026-12-25T20:00:00')
  });
  const allocations = allocatePractice({ plan, lessons, seed: 'x' });
  const pools = new Map<string, QuestionBank>([
    ['g|sec-3|chemistry|ar', questionBank('g|sec-3|chemistry|ar', Array.from({ length: 10 }, (_, i) => question(`l1#${i}`, 'l1')))]
  ]);
  const picked = selectPracticeQuestions({ allocations, pools, seed: 'x' });
  assert.ok(picked.length > 0);
  assert.ok(picked.every(item => item.bookKey === 'g|sec-3|chemistry|ar'));
});

test('«المنهج كله» بياخد من كل المواد مش من أول مادة، وبعدد بنوك محدود', () => {
  const metas = banksForStudent(manifest.banks, {
    stageId: 'sec-3',
    system: 'general',
    languageTrack: 'arabic',
    subjectIds: ['arabic', 'english', 'chemistry', 'biology', 'physics'],
    maxSubjects: null
  });
  const tree = buildPracticeTree({ metas, curriculum, stageId: 'sec-3' });
  const lessons = scopeLessons(tree, { kind: 'all' });
  const plan = planPractice({
    lessons,
    limits: PLAN_LIMITS.Pro,
    usage: null,
    requested: 30,
    now: new Date('2026-12-25T20:00:00')
  });
  assert.equal(plan.served, 30);
  const allocations = allocatePractice({ plan, lessons, seed: 'curriculum' });
  const books = new Set(allocations.map(item => item.lesson.bookKey));
  const subjects = new Set(allocations.map(item => item.lesson.subject));
  assert.ok(books.size <= MAX_PRACTICE_BANKS, `بنوك ${books.size}`);
  assert.ok(subjects.size >= 3, `مواد ${[...subjects].join(',')}`);
});

test('الشجرة بتتجاهل الدرس اللي كل أسئلته متشالة', () => {
  const metas = [bank('g|sec-3|chemistry|ar', [['l1', 12, 0], ['l2', 8, 0]])];
  const hidden = new Map([['g|sec-3|chemistry|ar|l1', { graded: 12, reviewed: 0, unknown: 0 }]]);
  const tree = buildPracticeTree({ metas, hiddenByLesson: hidden, curriculum: null });
  assert.equal(tree.lessons, 1);
  assert.equal(tree.graded, 8);
});

test('البنك اللي مالهوش أسئلة مصححة خالص مابيبنيش شجرة', () => {
  const metas = [bank('g|sec-3|philosophy|ar', [['l1', 0, 12]])];
  const tree = buildPracticeTree({ metas, curriculum: null });
  assert.equal(tree.graded, 0);
  const plan = planPractice({
    lessons: scopeLessons(tree, { kind: 'all' }),
    limits: PLAN_LIMITS.Free,
    usage: null,
    requested: 10,
    now: new Date('2026-12-25T20:00:00')
  });
  assert.equal(plan.served, 0);
  assert.deepEqual(plan.cappedBy, ['scope']);
});

test('أعداد الطلب المتاحة هي اللي الشاشة بتعرضها', () => {
  assert.deepEqual([...PRACTICE_COUNTS], [10, 20, 30]);
});

test('كتاب إنجليزي مع منهج عربي: الأبواب بتتوصل برقم الباب', () => {
  const path = { system: 'general', languageTrack: 'languages', studyLanguage: 'english' } as never;
  const englishCurriculum = buildPathCurriculum({ stageId: 'sec-3', path });
  const metas = banksForStudent(manifest.banks, {
    stageId: 'sec-3',
    system: 'general',
    languageTrack: 'languages',
    studyLanguage: 'english',
    subjectIds: ['chemistry'],
    maxSubjects: null
  });
  const tree = buildPracticeTree({ metas, curriculum: englishCurriculum, stageId: 'sec-3' });
  const chemistry = tree.subjects.find(subject => subject.id === 'chemistry');
  assert.ok(chemistry);
  assert.equal(chemistry.chapters.length, 5, 'خمسة أبواب من المنهج العربي');
  assert.ok(
    chemistry.chapters.every(chapter => chapter.lessons.length > 0),
    'كل باب لازم ياخد دروسه من الكتاب الإنجليزي'
  );
  const inChapters = chemistry.chapters.reduce((n, chapter) => n + chapter.lessons.length, 0);
  assert.equal(inChapters + chemistry.loose.length, chemistry.lessons);
});

test('كتابين لنفس المادة بيدخلوا نفس الباب، مش باب مكرر', () => {
  const metas = banksForStudent(manifest.banks, {
    stageId: 'sec-3',
    system: 'general',
    languageTrack: 'arabic',
    subjectIds: ['chemistry'],
    maxSubjects: null
  });
  assert.ok(metas.length >= 2, 'فيه أكتر من كتاب كيمياء للطالب ده');
  const tree = buildPracticeTree({ metas, curriculum, stageId: 'sec-3' });
  const chemistry = tree.subjects.find(subject => subject.id === 'chemistry');
  assert.ok(chemistry);
  const ids = chemistry.chapters.map(chapter => chapter.id);
  assert.equal(new Set(ids).size, ids.length, 'مفيش باب مكرر');
});

test('ترتيب الأسئلة ببذرة: ثابت في نفس اليوم، ومختلف بين يوم ويوم', () => {
  const questions = Array.from({ length: 30 }, (_, i) => question(`q${i}`, 'l1'));
  const today = seededSort(questions, 'student|2026-12-25|l1', q => q.id);
  const again = seededSort(questions, 'student|2026-12-25|l1', q => q.id);
  const tomorrow = seededSort(questions, 'student|2026-12-26|l1', q => q.id);
  assert.deepEqual(today.map(q => q.id), again.map(q => q.id), 'نفس اليوم = نفس الترتيب');
  assert.notDeepEqual(today.map(q => q.id), tomorrow.map(q => q.id), 'يوم تاني = ترتيب تاني');
  assert.equal(new Set(today.map(q => q.id)).size, questions.length, 'مفيش سؤال ضايع ولا مكرر');
  assert.notDeepEqual(today.slice(0, 10).map(q => q.id), questions.slice(0, 10).map(q => q.id), 'مش نفس أول ١٠ بترتيب البنك');
});
