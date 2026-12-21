import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeBankQuestions,
  analyzeLessonQuestions,
  analyzeQuestion,
  orderQuestionsByQuality,
  orderQueueByQuality,
  QUALITY_FLAG_LABEL,
  type QualityFlagCode
} from '../src/lib/questionQuality';
import { buildLessonQueue } from '../src/lib/teacherReviewQueue';
import type { LessonView } from '../src/lib/questionIndex';
import type { GeneratedQuestion } from '../src/lib/questions';

const base: GeneratedQuestion = {
  id: 'q1',
  lessonId: 'g|sec-3|math|ar|limits',
  format: 'mcq',
  prompt: 'ما قيمة نهاية الدالة عند الاقتراب من الصفر؟',
  options: ['صفر', 'واحد', 'اثنان', 'غير موجودة'],
  answer: 'واحد',
  generated: true,
  sourcePage: 42,
  source: 'printed'
};

const codes = (question: unknown): QualityFlagCode[] =>
  analyzeQuestion(question as GeneratedQuestion).map(flag => flag.code);

test('سؤال سليم مفيهوش أي علامة', () => {
  assert.deepEqual(codes(base), []);
  assert.deepEqual(
    codes({ ...base, format: 'blank', options: undefined, prompt: 'عاصمة مصر هي ______ وهي أكبر مدينة فيها', answer: 'القاهرة' }),
    []
  );
  assert.deepEqual(
    codes({ ...base, format: 'open', options: undefined, answer: 'لأن الدالة متصلة على الفترة كلها وقابلة للاشتقاق داخلها' }),
    []
  );
});

test('نص فاضي أو قصير قوي أو طويل قوي', () => {
  assert.ok(codes({ ...base, prompt: '  ' }).includes('prompt-missing'));
  assert.ok(codes({ ...base, prompt: 'ما هي؟' }).includes('prompt-too-short'));
  assert.ok(codes({ ...base, prompt: 'اشرح '.repeat(120) }).includes('prompt-very-long'));
  // فراغ أكمل لوحده مش نص
  assert.ok(
    codes({ ...base, format: 'blank', options: undefined, prompt: '______', answer: 'القاهرة' })
      .includes('prompt-too-short')
  );
});

test('إجابة ناقصة واختيارات بايظة', () => {
  assert.ok(codes({ ...base, answer: '' }).includes('answer-missing'));
  assert.ok(codes({ ...base, options: ['واحد'] }).includes('options-few'));
  assert.ok(codes({ ...base, options: undefined }).includes('options-few'));
  assert.ok(codes({ ...base, options: ['صفر', '', 'واحد'] }).includes('option-empty'));
  // التكرار بعد التطبيع: همزة وتاء مربوطة مش اختيارين مختلفين
  assert.ok(codes({ ...base, options: ['الإجابة', 'الاجابه', 'واحد'] }).includes('options-duplicate'));
  const notIn = analyzeQuestion({ ...base, answer: 'ثلاثة' });
  assert.equal(notIn.find(flag => flag.code === 'answer-not-in-options')?.severity, 'high');
});

test('الإجابة الأطول بكتير بتتخمّن، والشارحة العادية لأ', () => {
  const guessable = {
    ...base,
    options: [
      'صفر',
      'واحد',
      'القيمة التي تقترب منها الدالة كلما اقترب المتغير من الصفر من الجهتين معًا',
      'اثنان'
    ],
    answer: 'القيمة التي تقترب منها الدالة كلما اقترب المتغير من الصفر من الجهتين معًا'
  };
  assert.ok(codes(guessable).includes('answer-longest'));
  // إجابة أطول شوية بس مش بالحد الضيّق: مفيش علامة
  const normal = {
    ...base,
    options: ['صفر', 'واحد تقريبًا', 'اثنان', 'غير موجودة'],
    answer: 'واحد تقريبًا'
  };
  assert.ok(!codes(normal).includes('answer-longest'));
});

test('أكمل ومقالي: فراغ وإجابة طويلة وتسريب واختيارات زيادة', () => {
  const blank = { ...base, format: 'blank' as const, options: undefined };
  assert.ok(codes({ ...blank, prompt: 'عاصمة مصر هي القاهرة', answer: 'القاهرة' }).includes('blank-no-gap'));
  assert.ok(
    codes({ ...blank, prompt: 'العاصمة هي ______', answer: 'مدينة القاهرة الكبرى عاصمة جمهورية مصر العربية كلها' })
      .includes('blank-answer-long')
  );
  assert.ok(
    codes({ ...blank, prompt: 'القاهرة هي عاصمة ______ وهي أكبر مدينة', answer: 'القاهرة' })
      .includes('answer-in-prompt')
  );
  // إجابة رقمية في النص مش تسريب
  assert.ok(
    !codes({ ...blank, prompt: 'إذا كان س يساوي 5 فإن س زائد ______ يساوي عشرة', answer: '5' })
      .includes('answer-in-prompt')
  );
  const open = { ...base, format: 'open' as const };
  assert.ok(codes({ ...open, answer: 'لأنها متصلة وقابلة للاشتقاق على الفترة' }).includes('open-with-options'));
  assert.ok(codes({ ...open, options: undefined, answer: 'نعم' }).includes('open-answer-short'));
});

test('شكل من غير صورة وصفحة ومصدر ناقصين', () => {
  assert.ok(
    codes({ ...base, prompt: 'من الشكل المقابل، ما قيمة الزاوية المجهولة في المثلث؟' })
      .includes('figure-missing-image')
  );
  assert.ok(
    !codes({
      ...base,
      prompt: 'من الشكل المقابل، ما قيمة الزاوية المجهولة في المثلث؟',
      image: '/questions/g_sec-3_math_ar/q1.webp'
    }).includes('figure-missing-image')
  );
  assert.ok(codes({ ...base, figure: 'مثلث قائم الزاوية' }).includes('figure-missing-image'));
  assert.ok(codes({ ...base, sourcePage: 0 }).includes('missing-page'));
  assert.ok(codes({ ...base, source: undefined }).includes('missing-source'));
});

test('تكرار النص بعد التطبيع العربي، والقريب قوي بدرجة أقل', () => {
  const questions: GeneratedQuestion[] = [
    { ...base, id: 'a', prompt: 'ما هي الإجابة الصحيحة عن سؤال النهايات في هذا الدرس؟' },
    { ...base, id: 'b', prompt: 'ما هي الاجابه الصحيحه عن سؤال النهايات في هذا الدرس' },
    { ...base, id: 'c', prompt: 'ما هي الإجابة الصحيحة عن سؤال النهايات في هذا الدرس اليوم؟' },
    { ...base, id: 'd', prompt: 'اشرح نظرية القيمة المتوسطة بمثال عددي كامل من الكتاب' }
  ];
  const quality = analyzeLessonQuestions(questions);
  assert.equal(quality.get('a')?.flags.find(flag => flag.code === 'duplicate-stem')?.relatedId, 'b');
  assert.ok(quality.get('b')?.flags.some(flag => flag.code === 'duplicate-stem'));
  // القريب من المكرر مش مكرر بالحرف، فعلامته أخف أو مفيش تكرار حرفي
  assert.ok(!quality.get('c')?.flags.some(flag => flag.code === 'duplicate-stem'));
  assert.ok(!quality.get('d')?.flags.some(flag => flag.code.includes('duplicate')));
});

test('تجميع الدرس والكتاب وعلامات التركيب', () => {
  const biased: GeneratedQuestion[] = Array.from({ length: 10 }, (_, index) => ({
    ...base,
    id: `b${index}`,
    prompt: `سؤال رقم ${index + 1} عن نهاية دالة مختلفة في الدرس؟`,
    options: ['الإجابة الصحيحة هنا', 'اختيار تاني', 'اختيار تالت', 'اختيار رابع'],
    answer: 'الإجابة الصحيحة هنا'
  }));
  const broken: GeneratedQuestion = { ...base, id: 'x', lessonId: 'g|sec-3|math|ar|other', answer: 'مش موجودة' };
  const bank = analyzeBankQuestions([...biased, broken]);
  const lesson = bank.get(base.lessonId);
  assert.equal(lesson?.total, 10);
  assert.ok(lesson?.lessonFlags.some(flag => flag.code === 'answer-position-bias'));
  assert.ok(lesson?.lessonFlags.some(flag => flag.code === 'single-format-lesson'));
  // علامات التركيب مش بتتحسب أسئلة محتاجة إصلاح
  assert.equal(lesson?.needsFix, 0);
  const other = bank.get(broken.lessonId);
  assert.equal(other?.needsFix, 1);
  assert.equal(other?.serious, 1);
  assert.equal(other?.byCode['answer-not-in-options'], 1);
  assert.equal(other?.worst, 'high');
});

test('ترتيب الطابور: مجموعات المراجعة ثابتة والجودة ترتّب جوّاها', () => {
  const lesson = (slug: string, total: number): LessonView => ({
    lessonId: `g|sec-3|math|ar|${slug}`,
    title: slug,
    printedPage: 1,
    pageTo: 2,
    graded: total,
    reviewed: 0,
    printed: 0,
    authored: total,
    total
  });
  const lessons = [lesson('clean-fresh', 5), lesson('dirty-fresh', 5), lesson('dirty-done', 2), lesson('clean-done', 2)];
  const queue = buildLessonQueue(lessons, [
    { questionId: 'd1', lessonId: lessons[2].lessonId, status: 'approved' },
    { questionId: 'd2', lessonId: lessons[2].lessonId, status: 'approved' },
    { questionId: 'c1', lessonId: lessons[3].lessonId, status: 'approved' },
    { questionId: 'c2', lessonId: lessons[3].lessonId, status: 'approved' }
  ]);
  const quality = analyzeBankQuestions([
    { ...base, id: 'q-dirty', lessonId: lessons[1].lessonId, answer: 'مش موجودة' },
    { ...base, id: 'q-done', lessonId: lessons[2].lessonId, answer: 'مش موجودة' }
  ]);
  const ordered = orderQueueByQuality(queue, quality).map(item => item.lesson.title);
  // اللي لسه ما اتفتحش قبل اللي خلص مهما كانت جودته، وجوّه كل مجموعة الأسوأ الأول
  assert.deepEqual(ordered, ['dirty-fresh', 'clean-fresh', 'dirty-done', 'clean-done']);
  // من غير بيانات جودة الترتيب الأصلي بيفضل زي ما هو
  assert.deepEqual(
    orderQueueByQuality(queue, new Map()).map(item => item.lesson.title),
    queue.map(item => item.lesson.title)
  );
});

test('ترتيب أسئلة الدرس الأسوأ الأول والباقي ثابت', () => {
  const questions: GeneratedQuestion[] = [
    { ...base, id: 'ok1', prompt: 'سؤال سليم أول عن نهاية دالة كسرية عند الصفر؟' },
    { ...base, id: 'bad', prompt: 'سؤال إجابته برّه اختياراته عن الاشتقاق؟', answer: 'مش موجودة' },
    { ...base, id: 'ok2', prompt: 'سؤال تاني سليم عن الاتصال عند نقطة معينة؟' },
    { ...base, id: 'mild', prompt: 'ما هي؟', answer: 'واحد' }
  ];
  const quality = analyzeLessonQuestions(questions);
  assert.deepEqual(
    orderQuestionsByQuality(questions, quality).map(question => question.id),
    ['bad', 'mild', 'ok1', 'ok2']
  );
});

test('أسئلة بايظة الشكل ما توقّعش التحليل', () => {
  assert.ok(codes(null).includes('prompt-missing'));
  assert.ok(codes(undefined).includes('answer-missing'));
  assert.ok(codes({ prompt: 42, answer: ['x'], options: 'nope', format: 'mcq' }).includes('options-few'));
  assert.ok(codes({ ...base, sourcePage: '42' }).length >= 0);
  const lesson = analyzeLessonQuestions([null, undefined, { id: 'only' }, base]);
  assert.equal(lesson.size, 2);
  assert.ok(lesson.get('only')?.needsFix);
  assert.equal(analyzeBankQuestions([null, { id: 'no-lesson' }]).size, 0);
});

test('كل علامة لها سبب بالمصري وبالإنجليزي', () => {
  for (const label of Object.values(QUALITY_FLAG_LABEL)) {
    assert.ok(label.ar.trim().length > 3);
    assert.ok(label.en.trim().length > 3);
  }
});
