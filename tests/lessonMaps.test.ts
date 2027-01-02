import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  LIMITS,
  minutesLabel,
  mapLinks,
  mapPointCount,
  studyRoute,
  validateLessonMap,
  validateLessonMapBook,
  type LessonMap,
  type LessonMapBook
} from '../src/lib/lessonMap.ts';

/**
 * خرائط الدروس وطرق مذاكرتها: البوابة اللي بتمنع إن الخريطة تبقى فهرس كتاب
 * أو طريقة المذاكرة تبقى كلام عام. البوابات دي هي نفسها اللي بيشغلها
 * `npm run maps:build` قبل ما يكتب المانيفست.
 */

const BOOKS_DIR = new URL('../src/data/lessonMaps/books/', import.meta.url);

const books = (): LessonMapBook[] =>
  readdirSync(BOOKS_DIR)
    .filter(name => name.endsWith('.json'))
    .map(name => JSON.parse(readFileSync(new URL(name, BOOKS_DIR), 'utf8')) as LessonMapBook);

/** خريطة سليمة، وكل اختبار بيخرّب حاجة واحدة فيها */
const valid = (): LessonMap => ({
  lessonId: 'g|sec-3|statistics|ar|0',
  index: 0,
  title: '1-1 الارتباط',
  pages: [4, 15],
  mindMap: {
    center: 'الارتباط بيوصف اتجاه العلاقة بين متغيرين وقوتها قبل أي حساب',
    branches: [
      { id: 'b1', title: 'معنى الارتباط', points: ['الارتباط بيحدد نوع العلاقة بين متغيرين', 'العلاقة الضعيفة مش بتساعد في التنبؤ'] },
      { id: 'b2', title: 'شكل الانتشار', points: ['نقط مبعترة معناها مفيش ارتباط', 'نقط على خط صاعد معناها ارتباط طردي'] },
      { id: 'b3', title: 'معامل الارتباط', points: ['محدود بين -1 و 1 ومفيش قيمة بره المدى', 'القوة بتتقاس بالقيمة المطلقة مش بالإشارة'] }
    ],
    links: [
      { from: 'b2', to: 'b3', relation: 'يدخل في' },
      { from: 'b3', to: 'b1', relation: 'يفسّر' }
    ]
  },
  study: {
    totalMinutes: 30,
    steps: [
      { minutes: 6, branch: 'b1', do: 'اقرأ مثال ضغط الدم وحدد نوع العلاقة.' },
      { minutes: 8, branch: 'b2', do: 'ارسم شكل الانتشار لكل جدول في الدرس.' },
      { minutes: 10, branch: 'b3', do: 'احسب معامل الارتباط وعوّض في القانون.' },
      { minutes: 6, branch: 'b3', do: 'راجع الغلطات وحل خمس أسئلة من البنك.' }
    ],
    memorize: [
      { text: 'ر محصور بين -1 و 1' },
      { label: 'سبيرمان', formula: 'ر = 1 - (6 مج د²) ÷ ن(ن² - 1)' }
    ],
    practice: ['احسب بيرسون وسبيرمان لنفس البيانات'],
    pitfalls: [
      { wrong: 'بيحكم على القوة بالإشارة', right: 'القوة بالقيمة المطلقة' },
      { wrong: 'بيحسب سبيرمان على القيم', right: 'سبيرمان بيشتغل على الرتب' }
    ]
  }
});

const codes = (map: LessonMap): string[] => validateLessonMap(map, 'ar').map(issue => issue.code);

test('a full lesson map passes every gate', () => {
  assert.deepEqual(codes(valid()), []);
});

test('a map whose central idea is the lesson title is refused', () => {
  const map = valid();
  map.mindMap.center = map.title;
  assert.ok(codes(map).includes('center-is-title'));
});

test('a branch that the study route never visits is refused', () => {
  const map = valid();
  map.study.steps = map.study.steps.map(step => ({ ...step, branch: 'b1' }));
  map.study.totalMinutes = 30;
  assert.ok(codes(map).includes('branch-not-in-route'));
});

test('declared minutes must equal the sum of the steps', () => {
  const map = valid();
  map.study.totalMinutes = 60;
  assert.ok(codes(map).includes('minutes-sum'));
});

test('study steps must open with an imperative, not a comment', () => {
  const map = valid();
  map.study.steps[0] = { ...map.study.steps[0], do: 'من المهم إنك تقرأ المثال الأول.' };
  const found = codes(map);
  assert.ok(found.includes('step-not-imperative'));
  assert.ok(found.includes('step-filler'));
});

test('links must point at branches that exist and use a known relation', () => {
  const map = valid();
  map.mindMap.links = [
    { from: 'b2', to: 'b9', relation: 'يدخل في' },
    { from: 'b1', to: 'b1', relation: 'يربط' }
  ];
  const found = codes(map);
  assert.ok(found.includes('link-unknown-branch'));
  assert.ok(found.includes('link-self'));
  assert.ok(found.includes('link-relation'));
});

test('copy gates: no em dash and no stray latin words in an Arabic map', () => {
  const map = valid();
  map.mindMap.branches[0].points[0] = 'الارتباط بيحدد نوع العلاقة — مش سببهما';
  map.mindMap.branches[1].points[0] = 'نقط مبعترة معناها مفيش correlation بين المتغيرين';
  const found = codes(map);
  assert.ok(found.includes('em-dash'));
  assert.ok(found.includes('latin'));
});

test('a branch with too few points is refused', () => {
  const map = valid();
  map.mindMap.branches[2].points = ['نقطة واحدة بس'];
  assert.ok(codes(map).includes('points-few'));
});

test('the book check reports missing and extra lessons against the ministry index', () => {
  const book: LessonMapBook = {
    bookKey: 'g|sec-3|statistics|ar',
    bookTitleAr: 'الإحصاء',
    lang: 'ar',
    lessons: [valid(), { ...valid(), lessonId: 'g|sec-3|statistics|ar|9', index: 9, title: 'درس زيادة' }]
  };
  const issues = validateLessonMapBook(book, {
    lessons: [
      { lessonId: 'g|sec-3|statistics|ar|0', title: '1-1 الارتباط', pages: [4, 15] },
      { lessonId: 'g|sec-3|statistics|ar|1', title: '2-1 الانحدار', pages: [16, 27] }
    ]
  });
  const found = issues.map(issue => issue.code);
  assert.ok(found.includes('missing-lesson'));
  assert.ok(found.includes('extra-lesson'));
});

test('title and pages must match the ministry index exactly', () => {
  const book: LessonMapBook = {
    bookKey: 'g|sec-3|statistics|ar',
    bookTitleAr: 'الإحصاء',
    lang: 'ar',
    lessons: [{ ...valid(), pages: [5, 15] }]
  };
  const issues = validateLessonMapBook(book, {
    lessons: [{ lessonId: 'g|sec-3|statistics|ar|0', title: '1-1 الارتباط', pages: [4, 15] }]
  });
  assert.deepEqual(issues.map(issue => issue.code), ['pages-mismatch']);
});

test('every shipped book covers the whole index and passes the gates', () => {
  const all = books();
  assert.ok(all.length > 0, 'at least one book ships with maps');
  for (const book of all) {
    assert.equal(validateLessonMapBook(book, null).length, 0, `${book.bookKey} has issues`);
    const ids = book.lessons.map(lesson => lesson.lessonId);
    assert.equal(new Set(ids).size, ids.length, `${book.bookKey}: duplicate lesson ids`);
    for (const lesson of book.lessons) {
      assert.ok(lesson.study.totalMinutes >= LIMITS.totalMinutesMin, `${lesson.lessonId}: too short`);
      assert.ok(lesson.study.totalMinutes <= LIMITS.totalMinutesMax, `${lesson.lessonId}: too long`);
      assert.ok(lesson.mindMap.branches.length >= LIMITS.branchesMin, `${lesson.lessonId}: few branches`);
    }
  }
});

test('studyRoute resolves branch titles and mapPointCount counts every point', () => {
  const map = valid();
  const route = studyRoute(map);
  assert.equal(route.length, 4);
  assert.equal(route[1].branchTitle, 'شكل الانتشار');
  assert.equal(mapPointCount(map), 6);
  assert.equal(mapLinks(map)[1].fromTitle, 'معامل الارتباط');
});

test('minutesLabel uses the right Arabic form', () => {
  assert.equal(minutesLabel(1, true), 'دقيقة واحدة');
  assert.equal(minutesLabel(2, true), 'دقيقتين');
  assert.equal(minutesLabel(6, true), '6 دقايق');
  assert.equal(minutesLabel(45, true), '45 دقيقة');
  assert.equal(minutesLabel(45, false), '45 min');
});
