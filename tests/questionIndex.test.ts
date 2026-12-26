import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  lessonForPages,
  lessonQuestionCounts,
  lessonsWithAnyQuestions,
  type QuestionBank
} from '../src/lib/questions.ts';
import {
  hiddenCountsFrom,
  lessonForPagesIn,
  lessonViews,
  lessonsWithQuestions,
  visibleCounts,
  type Manifest
} from '../src/lib/questionIndex.ts';

const DIR = 'src/data/questions';
const manifest = JSON.parse(readFileSync(join(DIR, 'manifest.json'), 'utf8')) as Manifest;
const files = readdirSync(DIR).filter(name => name.endsWith('.json') && name !== 'manifest.json');
const readBank = (file: string): QuestionBank => JSON.parse(readFileSync(join(DIR, file), 'utf8')) as QuestionBank;

test('المانيفست بيغطي كل بنك على القرص', () => {
  assert.equal(manifest.banks.length, files.length);
  const byFile = new Set(manifest.banks.map(bank => bank.file));
  for (const file of files) assert.ok(byFile.has(file), `bank missing from the manifest: ${file}`);
});

test('عدادات المانيفست مطابقة للبنك نفسه، درس بدرس', () => {
  for (const meta of manifest.banks) {
    const bank = readBank(meta.file);
    // الأسئلة المعلّمة `hidden` مش بتتقدم للطالب ومش بتتعد في الفهرس
    const served: QuestionBank = { ...bank, questions: bank.questions.filter(q => !q.hidden) };
    assert.equal(meta.bookKey, bank.bookKey);
    assert.equal(meta.questions, served.questions.length, `question count: ${meta.bookKey}`);
    const views = lessonViews(meta);
    const expectedLessons = new Set([
      ...(bank.lessons ?? []).map(lesson => lesson.lessonId),
      ...bank.perLesson.map(lesson => lesson.lessonId)
    ]);
    assert.equal(views.length, expectedLessons.size, `lesson count: ${meta.bookKey}`);
    for (const view of views) {
      const counts = lessonQuestionCounts(served, view.lessonId);
      assert.deepEqual(
        { graded: view.graded, reviewed: view.reviewed },
        counts,
        `counts for ${view.lessonId}`
      );
      assert.equal(view.total, served.questions.filter(q => q.lessonId === view.lessonId).length);
    }
  }
});

test('اختيار الدرس من نطاق الصفحات بيدي نفس نتيجة البنك', () => {
  for (const meta of manifest.banks.slice(0, 40)) {
    const bank = readBank(meta.file);
    for (const range of (bank.lessons ?? []).slice(0, 3)) {
      const fromBank = lessonForPages(bank, range.printedPage, range.pageTo);
      const fromIndex = lessonForPagesIn(meta, range.printedPage, range.pageTo);
      assert.equal(fromIndex?.lessonId, fromBank?.lessonId, `page range ${range.printedPage}-${range.pageTo} in ${meta.bookKey}`);
      // نطاق أوسع شوية: الاختيار لازم يفضل واحد في الاتنين
      const wideBank = lessonForPages(bank, range.printedPage - 2, range.pageTo + 2);
      const wideIndex = lessonForPagesIn(meta, range.printedPage - 2, range.pageTo + 2);
      assert.equal(wideIndex?.lessonId, wideBank?.lessonId, `wide range in ${meta.bookKey}`);
    }
  }
});

test('قايمة الدروس اللي عندها أسئلة مطابقة للبنك', () => {
  for (const meta of manifest.banks.slice(0, 40)) {
    const bank = readBank(meta.file);
    const fromIndex = lessonsWithQuestions(meta).map(lesson => lesson.lessonId);
    const fromBank = lessonsWithAnyQuestions(bank).map(lesson => lesson.lessonId);
    assert.deepEqual(fromIndex, fromBank, `lessons with questions: ${meta.bookKey}`);
  }
});

test('الأسئلة المشالة بتنقص من عدّاد درسها بالظبط', () => {
  const meta = manifest.banks.find(bank => lessonViews(bank).some(lesson => lesson.graded > 1 && lesson.reviewed > 0));
  assert.ok(meta, 'محتاجين بنك فيه درس مختلط');
  const bank = readBank(meta.file);
  const lesson = lessonViews(meta).find(view => view.graded > 1 && view.reviewed > 0)!;
  const questions = bank.questions.filter(q => q.lessonId === lesson.lessonId);
  const graded = questions.filter(q => q.format !== 'open');
  const reviewed = questions.filter(q => q.format === 'open');

  const oneGraded = hiddenCountsFrom([{ lessonId: lesson.lessonId, format: graded[0].format }]);
  assert.deepEqual(visibleCounts(lesson, oneGraded), {
    graded: lesson.graded - 1,
    reviewed: lesson.reviewed,
    total: lesson.total - 1
  });

  const oneReviewed = hiddenCountsFrom([{ lessonId: lesson.lessonId, format: 'open' }]);
  assert.deepEqual(visibleCounts(lesson, oneReviewed), {
    graded: lesson.graded,
    reviewed: lesson.reviewed - 1,
    total: lesson.total - 1
  });

  const all = hiddenCountsFrom([
    ...graded.map(q => ({ lessonId: q.lessonId, format: q.format })),
    ...reviewed.map(q => ({ lessonId: q.lessonId, format: q.format }))
  ]);
  assert.deepEqual(visibleCounts(lesson, all), { graded: 0, reviewed: 0, total: 0 });
  assert.ok(
    !lessonsWithQuestions(meta, all).some(view => view.lessonId === lesson.lessonId),
    'الدرس اللي كل أسئلته اتشالت مش بيظهر في القايمة'
  );
});

test('المستند القديم اللي من غير نوع: الإجمالي دقيق والتقسيم ميقفلش بالسالب', () => {
  const lesson = lessonViews(manifest.banks[0])[0];
  const legacy = hiddenCountsFrom([{ lessonId: lesson.lessonId }, { lessonId: lesson.lessonId }]);
  const counts = visibleCounts(lesson, legacy);
  assert.equal(counts.total, Math.max(0, lesson.total - 2));
  assert.ok(counts.graded >= 0 && counts.reviewed >= 0);
  assert.ok(counts.graded + counts.reviewed <= Math.max(0, lesson.total - 2));
});

test('مستند من غير lessonId بيتجاهل', () => {
  assert.equal(hiddenCountsFrom([{}]).size, 0);
});
