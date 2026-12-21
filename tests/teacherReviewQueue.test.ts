import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLessonQueue,
  checkQuestionDraft,
  filterLessonQueue,
  inBookOrder,
  matchesQuestionFilter,
  normalizeSearchText,
  questionMatchesSearch,
  summarizeQueue,
  summarizeQuestions
} from '../src/lib/teacherReviewQueue';
import type { LessonView } from '../src/lib/questionIndex';

const lesson = (slug: string, title: string, total: number): LessonView => ({
  lessonId: `g|sec-3|math|ar|${slug}`,
  title,
  printedPage: 1,
  pageTo: 2,
  graded: total,
  reviewed: 0,
  printed: 0,
  authored: total,
  total
});

const lessons = [
  lesson('done', 'النهايات', 2),
  lesson('fresh', 'الاتصال', 10),
  lesson('started', 'المشتقة', 4),
  lesson('problem', 'التكامل', 3),
  lesson('empty', 'درس فاضي', 0)
];

const reviews = [
  { questionId: 'q1', lessonId: lessons[0].lessonId, status: 'approved' },
  { questionId: 'q2', lessonId: lessons[0].lessonId, status: 'edited' },
  { questionId: 'q3', lessonId: lessons[2].lessonId, status: 'approved' },
  { questionId: 'q4', lessonId: lessons[3].lessonId, status: 'flagged' },
  { questionId: 'q5', lessonId: lessons[3].lessonId, status: 'delete_requested' },
  { questionId: 'q6', lessonId: lessons[3].lessonId, status: 'edited', custom: true },
  { questionId: 'q7', lessonId: 'درس-مش-في-الكتاب', status: 'approved' }
];

test('الطابور: المشكلة الأول، بعدين اللي ما اتفتحش، بعدين اللي بدأ، واللي خلص تحت', () => {
  const queue = buildLessonQueue(lessons, reviews);
  assert.deepEqual(
    queue.map(item => item.lesson.title),
    ['التكامل', 'الاتصال', 'المشتقة', 'النهايات', 'درس فاضي']
  );
  assert.deepEqual(
    queue.map(item => item.state),
    ['attention', 'untouched', 'in-progress', 'done', 'empty']
  );
  assert.deepEqual(
    inBookOrder(queue).map(item => item.lesson.title),
    lessons.map(item => item.title)
  );
});

test('العدّاد: المشكلة وطلب الحذف مش تأكيد، والمضاف ما يزودش فوق الإجمالي', () => {
  const queue = buildLessonQueue(lessons, reviews);
  const problem = queue.find(item => item.lesson.title === 'التكامل')!;
  assert.equal(problem.confirmed, 0);
  assert.equal(problem.flagged, 1);
  assert.equal(problem.deleteRequested, 1);
  assert.equal(problem.customAdded, 1);
  assert.equal(problem.remaining, 3);

  const summary = summarizeQueue(queue);
  assert.equal(summary.total, 19);
  assert.equal(summary.confirmed, 3);
  assert.equal(summary.remaining, 16);
  assert.equal(summary.lessonsDone, 1);
  assert.equal(summary.lessonsAttention, 1);
  assert.equal(summary.lessonsTotal, 4);
});

test('نفس السؤال مرتين ما يتحسبش مرتين، وآخر حالة هي اللي تكسب', () => {
  const queue = buildLessonQueue(lessons, [
    { questionId: 'q1', lessonId: lessons[1].lessonId, status: 'approved' },
    { questionId: 'q1', lessonId: lessons[1].lessonId, status: 'flagged' }
  ]);
  const fresh = queue.find(item => item.lesson.title === 'الاتصال')!;
  assert.equal(fresh.confirmed, 0);
  assert.equal(fresh.flagged, 1);
  assert.equal(fresh.state, 'attention');
});

test('العدّاد ما يعديش إجمالي الدرس مهما جت مراجعات زيادة', () => {
  const many = Array.from({ length: 9 }, (_, index) => ({
    questionId: `x${index}`,
    lessonId: lessons[0].lessonId,
    status: 'approved'
  }));
  const done = buildLessonQueue(lessons, many).find(item => item.lesson.title === 'النهايات')!;
  assert.equal(done.confirmed, 2);
  assert.equal(done.percent, 100);
  assert.equal(done.remaining, 0);
});

test('فلترة وبحث الدروس بالتطبيع العربي', () => {
  const queue = buildLessonQueue(lessons, reviews);
  assert.deepEqual(
    filterLessonQueue(queue, 'remaining', '').map(item => item.lesson.title),
    ['التكامل', 'الاتصال', 'المشتقة']
  );
  assert.deepEqual(
    filterLessonQueue(queue, 'attention', '').map(item => item.lesson.title),
    ['التكامل']
  );
  assert.deepEqual(
    filterLessonQueue(queue, 'done', '').map(item => item.lesson.title),
    ['النهايات']
  );
  assert.deepEqual(
    filterLessonQueue(queue, 'all', 'المشتقه').map(item => item.lesson.title),
    ['المشتقة']
  );
  assert.equal(normalizeSearchText('الإجابةُ على درس ٣'), 'الاجابه علي درس 3');
});

test('عدّادات الدرس وفلترة أسئلته', () => {
  const summary = summarizeQuestions(['approved', 'edited', 'flagged', 'delete_requested', undefined]);
  assert.deepEqual(summary, {
    total: 5,
    confirmed: 2,
    unreviewed: 1,
    flagged: 1,
    deleteRequested: 1,
    percent: 40
  });
  assert.equal(matchesQuestionFilter(undefined, 'unreviewed'), true);
  assert.equal(matchesQuestionFilter('edited', 'confirmed'), true);
  assert.equal(matchesQuestionFilter('flagged', 'confirmed'), false);
  assert.equal(questionMatchesSearch({ prompt: 'ما قيمة النهاية؟', answer: '٥' }, 'النهايه'), true);
  assert.equal(questionMatchesSearch({ prompt: 'سؤال', answer: '5' }, 'تكامل'), false);
});

const existing = [
  { id: 'a', prompt: 'ما قيمة مشتقة الدالة س تربيع عند النقطة واحد؟' },
  { id: 'b', prompt: 'اذكر شرط اتصال الدالة عند نقطة.' }
];

test('إضافة سؤال اختيار: الإجابة لازم تكون واحدة من الاختيارات', () => {
  const bad = checkQuestionDraft(
    { format: 'mcq', prompt: 'ما ناتج اثنين زائد اثنين؟', options: ['ثلاثة', 'أربعة'], answer: 'خمسة' },
    existing
  );
  assert.deepEqual(bad.errors, ['answer-not-in-options']);

  const good = checkQuestionDraft(
    { format: 'mcq', prompt: 'ما ناتج اثنين زائد اثنين؟', options: ['ثلاثة', 'أربعة'], answer: 'اربعه' },
    existing
  );
  assert.deepEqual(good.errors, []);
});

test('اختيارات مكررة أو أقل من اتنين بتتمنع', () => {
  assert.deepEqual(
    checkQuestionDraft(
      { format: 'mcq', prompt: 'سؤال صحيح النص هنا؟', options: ['أربعة', 'اربعه'], answer: 'أربعة' },
      existing
    ).errors,
    ['options-duplicate']
  );
  assert.deepEqual(
    checkQuestionDraft(
      { format: 'mcq', prompt: 'سؤال صحيح النص هنا؟', options: ['واحد', ' '], answer: 'واحد' },
      existing
    ).errors,
    ['options-few']
  );
});

test('نص قصير أو إجابة فاضية بتتمنع في كل الأنواع', () => {
  assert.deepEqual(
    checkQuestionDraft({ format: 'blank', prompt: 'ليه؟', answer: '' }, existing).errors,
    ['prompt-short', 'answer-empty']
  );
  assert.deepEqual(
    checkQuestionDraft({ format: 'open', prompt: 'اشرح سبب حدوث الظاهرة بالتفصيل.', answer: 'لأن...' }, existing).errors,
    []
  );
});

test('نفس نص سؤال موجود بيتمنع، والقريب منه تنبيه بس', () => {
  const duplicate = checkQuestionDraft(
    { format: 'open', prompt: 'ما قيمه مشتقه الداله س تربيع عند النقطه واحد', answer: 'اثنان' },
    existing
  );
  assert.deepEqual(duplicate.errors, ['duplicate-prompt']);
  assert.equal(duplicate.similarToId, null);

  const similar = checkQuestionDraft(
    { format: 'open', prompt: 'ما قيمة مشتقة الدالة س تربيع عند النقطة اثنين؟', answer: 'أربعة' },
    existing
  );
  assert.deepEqual(similar.errors, []);
  assert.equal(similar.similarToId, 'a');

  // تعديل السؤال نفسه ما يعتبرش تكرار
  const selfEdit = checkQuestionDraft(
    { format: 'open', prompt: existing[0].prompt, answer: 'اثنان' },
    existing,
    'a'
  );
  assert.deepEqual(selfEdit.errors, []);
});
