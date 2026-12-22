import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  questionSourceBook,
  validateBank,
  type GeneratedQuestion,
  type QuestionBank
} from '../src/lib/questions.ts';

const question = (extra: Partial<GeneratedQuestion> = {}): GeneratedQuestion => ({
  id: 'a|sec-1|balagha|any|1#1',
  lessonId: 'a|sec-1|balagha|any|1',
  format: 'mcq',
  prompt: 'يهتم علم البلاغة ب:',
  options: ['بنية الكلمة', 'ضبط آخر الكلمة', 'ترتيب الكلمات'],
  answer: 'ترتيب الكلمات',
  generated: true,
  sourcePage: 10,
  source: 'printed',
  ...extra
});

test('البنك القديم من غير sourceBook ما بيكسرش حاجة', () => {
  assert.equal(questionSourceBook(question(), true), '');
  assert.equal(questionSourceBook(question(), false), '');
});

test('الاسم العربي بيظهر في الواجهتين لو مفيش إنجليزي', () => {
  const q = question({ sourceBook: 'المعاصر' });
  assert.equal(questionSourceBook(q, true), 'المعاصر');
  assert.equal(questionSourceBook(q, false), 'المعاصر');
});

test('الاسم الإنجليزي بياخد مكانه في الواجهة الإنجليزية بس', () => {
  const q = question({ sourceBook: 'المعاصر', sourceBookEn: 'Al Moasser' });
  assert.equal(questionSourceBook(q, true), 'المعاصر');
  assert.equal(questionSourceBook(q, false), 'Al Moasser');
});

test('المسافات والفاضي بيتعاملوا كأن الحقل غايب', () => {
  assert.equal(questionSourceBook(question({ sourceBook: '   ' }), true), '');
  assert.equal(questionSourceBook(question({ sourceBook: '  الامتحان  ' }), true), 'الامتحان');
});

test('الحقل اختياري في التحقق: بنك بحقل وبنك من غيره الاتنين سليمين', () => {
  const withBook: QuestionBank = {
    bookKey: 'a|sec-1|balagha|any',
    generated: true,
    questions: [question({ sourceBook: 'المعاصر' })],
    perLesson: []
  };
  const without: QuestionBank = {
    bookKey: 'a|sec-1|balagha|any',
    generated: true,
    questions: [question()],
    perLesson: []
  };
  assert.deepEqual(validateBank(withBook), []);
  assert.deepEqual(validateBank(without), []);
});
