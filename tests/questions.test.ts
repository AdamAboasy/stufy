import test from 'node:test';
import assert from 'node:assert/strict';
import {
  gradeAnswer,
  gradeQuiz,
  isAutoMarkable,
  normalizeAnswer,
  questionsForLesson,
  validateBank,
  type GeneratedQuestion,
  type QuestionBank
} from '../src/lib/questions.ts';

const q = (over: Partial<GeneratedQuestion> = {}): GeneratedQuestion => ({
  id: 'l1#1',
  lessonId: 'l1',
  format: 'blank',
  prompt: 'أكمل: الذكاء ______ هو القدرة على حل المشكلات.',
  answer: 'الواحد',
  generated: true,
  sourcePage: 5,
  ...over
});

test('تطبيع الإجابة بيتجاهل الهمزات والتاء المربوطة والتشكيل', () => {
  assert.equal(normalizeAnswer('أسئلة'), normalizeAnswer('اسئله'));
  assert.equal(normalizeAnswer('مُتَعَدِّد'), normalizeAnswer('متعدد'));
  assert.equal(normalizeAnswer(' الواحد '), normalizeAnswer('الواحد'));
});

test('الإجابة الصح بتتصحح صح حتى لو الطالب كتبها بهمزة مختلفة', () => {
  assert.equal(gradeAnswer(q(), 'الواحد').correct, true);
  assert.equal(gradeAnswer(q({ answer: 'الأسئلة' }), 'الاسئله').correct, true);
});

test('الإجابة الغلط بتتصحح غلط', () => {
  const g = gradeAnswer(q(), 'الثاني');
  assert.equal(g.correct, false);
  assert.equal(g.expected, 'الواحد');
});

test('الاختيار من متعدد لازم يختار خيار موجود، مش نص حر', () => {
  const mcq = q({ format: 'mcq', options: ['الواحد', 'الثاني', 'الثالث'], prompt: 'اختر: ______' });
  assert.equal(gradeAnswer(mcq, 'الثاني').correct, false);
  assert.equal(gradeAnswer(mcq, 'الواحد').correct, true);
  assert.equal(gradeAnswer(mcq, 'كلام من عندي').correct, false);
});

test('كل الأسئلة في البنك لازم تكون قابلة للتصحيح الآلي', () => {
  assert.equal(isAutoMarkable(q()), true);
  assert.equal(isAutoMarkable(q({ answer: '   ' })), false);
});

test('البنك الناقص بيترفض: سؤال من غير إجابة أو اختيار من متعدد بإجابة مش من خياراته', () => {
  const bank: QuestionBank = {
    bookKey: 'b',
    generated: true,
    perLesson: [{ lessonId: 'l1', title: 'درس', count: 3 }],
    questions: [
      q(),
      q({ id: 'l1#2', answer: '' }),
      q({ id: 'l1#3', format: 'mcq', options: ['أ', 'ب'], answer: 'ج', prompt: 'اختر ______' })
    ]
  };
  const problems = validateBank(bank);
  assert.equal(problems.length, 2);
  assert.ok(problems.some(p => p.includes('l1#2')));
  assert.ok(problems.some(p => p.includes('l1#3')));
});

test('التصحيح الجماعي بيرجّع النتيجة والأسئلة الغلط', () => {
  const qs = [q({ id: 'a' }), q({ id: 'b', answer: 'الثاني' })];
  const r = gradeQuiz(qs, { a: 'الواحد', b: 'الثالث' });
  assert.equal(r.total, 2);
  assert.equal(r.correct, 1);
  assert.equal(r.wrong.length, 1);
  assert.equal(r.wrong[0].question.id, 'b');
});

test('أسئلة الدرس بتيجي بترتيب ثابت ومحدش بيتكرر', () => {
  const bank: QuestionBank = {
    bookKey: 'b',
    generated: true,
    perLesson: [],
    questions: [q({ id: '1' }), q({ id: '2' }), q({ id: '3', lessonId: 'l2' })]
  };
  assert.deepEqual(questionsForLesson(bank, 'l1').map(x => x.id), ['1', '2']);
  assert.deepEqual(questionsForLesson(bank, 'l1').map(x => x.id), ['1', '2']);
});
