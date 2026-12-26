import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collidingOptions, gradeAnswer, normalizeOption } from '../src/lib/questions';
import type { GeneratedQuestion } from '../src/lib/questions';
import { parseQuestionImport } from '../src/lib/questionImport';
import { analyzeQuestion } from '../src/lib/questionQuality';
import { checkQuestionDraft } from '../src/lib/teacherReviewQueue';

const mcqQuestion = (options: string[], answer: string): GeneratedQuestion => ({
  id: 'q1',
  prompt: 'أوجد مجال الدالة',
  format: 'mcq',
  options,
  answer
});

test('تصحيح: الإجابة اللي مش مكتوبة حرفيًا في الخيارات ما بتديش صح لاختيار تاني', () => {
  // `R - {3}` و`R - {-3}` بيتساووا بعد التطبيع، والإجابة هنا مكتوبة بصيغة
  // مش حرفية، فالطالب اللي يختار الخيار الغلط مايتحسبلوش صح.
  const question = mcqQuestion(['R - {3}', 'R - {-3}', 'R', '∅'], 'R-{-3}');
  assert.equal(normalizeOption('R - {3}'), normalizeOption('R - {-3}'));
  assert.equal(gradeAnswer(question, 'R - {3}').correct, false);
  assert.equal(gradeAnswer(question, 'R - {-3}').correct, true);
  assert.equal(gradeAnswer(question, 'R').correct, false);
});

test('تصحيح: فرق المسافات أو حالة الحرف في الإجابة ما بيكسرش التصحيح', () => {
  const question = mcqQuestion(['R - {3}', 'R - {-3}'], 'r-{-3}');
  assert.equal(gradeAnswer(question, 'R - {-3}').correct, true);
  assert.equal(gradeAnswer(question, 'R - {3}').correct, false);
});

test('تصحيح: الإجابة الحرفية بتفضل بتتصحح بمكانها زي الأول', () => {
  const question = mcqQuestion(['2.5', '25', '0.25', '250'], '2.5');
  assert.equal(gradeAnswer(question, '2.5').correct, true);
  assert.equal(gradeAnswer(question, '25').correct, false);
});

test('خيارات متصادمة: بترجع الخيارين اللي بيتساووا بعد التطبيع بس', () => {
  assert.deepEqual(collidingOptions(['R - {3}', 'R - {-3}', 'R']), ['R - {3}', 'R - {-3}']);
  assert.deepEqual(collidingOptions(['أ', 'ب', 'ج']), []);
  assert.deepEqual(collidingOptions(undefined), []);
  assert.deepEqual(collidingOptions(['x']), []);
});

test('استيراد: اختيارين الفرق بينهم إشارة بيتقبلوا والإجابة بتتحفظ بنص خيارها', () => {
  // `T1 > T2` و`T1 < T2` بيتساووا بعد التطبيع بس الرمز هو الإجابة، فمش تكرار.
  const text = [
    'أي العلاقات دي صح؟',
    'أ) T1 > T2',
    'ب) T1 < T2',
    'الإجابة: ب'
  ].join('\n');
  const result = parseQuestionImport(text, []);
  assert.equal(result.items[0].valid, true);
  assert.equal(result.items[0].draft.answer, 'T1 < T2');
});

test('استيراد: الاختيار المكرر الحقيقي لسه بيترفض', () => {
  const text = [
    'ما جمع كلمة ساحة؟',
    'أ) الساحة',
    'ب) الساحه',
    'ج) ساحات',
    'الإجابة: ج'
  ].join('\n');
  const result = parseQuestionImport(text, []);
  assert.equal(result.items[0].valid, false);
  assert.ok(result.items[0].errors.some(error => error.code === 'options-duplicate'));
});

test('علامات الجودة: الرمز اللي بيفرق بين اختيارين مش تكرار', () => {
  const codes = (options: string[], answer: string) =>
    analyzeQuestion({ prompt: 'أي العلاقات دي صح في المسألة؟', format: 'mcq', options, answer })
      .map(flag => flag.code);

  assert.equal(codes(['T1 > T2', 'T1 < T2'], 'T1 < T2').includes('options-duplicate'), false);
  assert.equal(codes(['2.5', '25'], '2.5').includes('options-duplicate'), false);
  assert.equal(codes(['R - {3}', 'R - {-3}'], 'R - {3}').includes('options-duplicate'), false);
  // التكرار الحقيقي لسه بيتعلّم
  assert.equal(codes(['الساحة', 'الساحه'], 'الساحة').includes('options-duplicate'), true);
});

test('محرر مراجعة الدرس: نفس القاعدة بالظبط زي اللصق', () => {
  const draft = (options: string[], answer: string) => ({
    prompt: 'أي العلاقات دي صح في المسألة؟',
    format: 'mcq' as const,
    options,
    answer
  });
  assert.equal(checkQuestionDraft(draft(['T1 > T2', 'T1 < T2'], 'T1 < T2'), []).errors.includes('options-duplicate'), false);
  assert.equal(checkQuestionDraft(draft(['الساحة', 'الساحه'], 'الساحة'), []).errors.includes('options-duplicate'), true);
});

test('استيراد: إجابة بتطابق أكتر من اختيار بعد التطبيع بترفض بدل ما تختار واحد', () => {
  const text = [
    'أوجد مجال الدالة',
    'أ) R - {3}',
    'ب) R - {-3}',
    'ج) R',
    'الإجابة: R{-3}'
  ].join('\n');
  const result = parseQuestionImport(text, []);
  assert.equal(result.items[0].valid, false);
  const codes = result.items[0].errors.map(error => error.code);
  assert.ok(codes.includes('answer-ambiguous'));
});

test('استيراد: المطابقة الحرفية بتسبق التطبيع لما الخيارات مش متصادمة', () => {
  const text = ['ما عاصمة فرنسا؟', 'أ) باريس', 'ب) لندن', 'الإجابة: باريس'].join('\n');
  const result = parseQuestionImport(text, []);
  assert.equal(result.items[0].valid, true);
  assert.equal(result.items[0].draft.answer, 'باريس');
});
