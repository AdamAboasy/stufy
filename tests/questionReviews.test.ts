import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPatch,
  applyReviews,
  hasPatch,
  patchFromQuestion,
  reviewSummary,
  type QuestionReview
} from '../src/lib/reviewMerge.ts';
import { bookParts, subjectLabel, subjectOfBook } from '../src/lib/subjects.ts';
import type { GeneratedQuestion, QuestionBank } from '../src/lib/questions.ts';

const question = (over: Partial<GeneratedQuestion> = {}): GeneratedQuestion => ({
  id: 'g|sec-3|ict|ar|2#1',
  lessonId: 'g|sec-3|ict|ar|2',
  format: 'mcq',
  prompt: 'أساس النظام العددي العشري هو:',
  options: ['10', '2', '16'],
  answer: '10',
  generated: true,
  sourcePage: 8,
  source: 'authored',
  ...over
});

const bank = (questions: GeneratedQuestion[] = [question()]): QuestionBank => ({
  bookKey: 'g|sec-3|ict|ar',
  generated: true,
  questions,
  perLesson: [{ lessonId: 'g|sec-3|ict|ar|2', title: 'الأنظمة العددية', count: questions.length }]
});

const review = (over: Partial<QuestionReview> = {}): QuestionReview => ({
  questionId: 'g|sec-3|ict|ar|2#1',
  bookKey: 'g|sec-3|ict|ar',
  subject: 'ict',
  lessonId: 'g|sec-3|ict|ar|2',
  status: 'approved',
  version: 1,
  teacherUid: 't1',
  teacherName: 'مستر أحمد',
  reviewedAt: '2026-12-20T00:00:00.000Z',
  updatedAt: '2026-12-20T00:00:00.000Z',
  ...over
});

test('التعديل بيغيّر الحقول اللي فيه بس', () => {
  const original = question();
  const patched = applyPatch(original, { answer: '16' });
  assert.equal(patched.answer, '16');
  assert.equal(patched.prompt, original.prompt);
  assert.deepEqual(patched.options, original.options);
  assert.equal(original.answer, '10', 'البنك الأصلي ما بيتغيّرش');
});

test('التعديل الفاضي مش بيغيّر الإجابة لنص فاضي', () => {
  const original = question();
  const patched = applyPatch(original, { answer: '   ', prompt: '' });
  assert.equal(patched.answer, original.answer);
  assert.equal(patched.prompt, original.prompt);
});

test('applyReviews بيطبّق التعديل على السؤال الصح وبيسيب الباقي', () => {
  const second = question({ id: 'g|sec-3|ict|ar|2#2', prompt: 'سؤال تاني', answer: '2' });
  const reviewed = applyReviews(bank([question(), second]), [review({ patch: { answer: '16' } })]);
  assert.equal(reviewed.questions[0].answer, '16');
  assert.equal(reviewed.questions[1].answer, '2');
});

test('السؤال الجديد بيتضاف في آخر البنك بنفس الدرس', () => {
  const added = question({
    id: 'g|sec-3|ict|ar|2#custom-1',
    prompt: 'سؤال المدرس',
    answer: '7'
  });
  const reviewed = applyReviews(bank(), [
    review({ questionId: added.id, status: 'edited', custom: true, question: added })
  ]);
  assert.equal(reviewed.questions.length, 2);
  assert.equal(reviewed.questions[1].id, added.id);
  assert.equal(reviewed.questions[1].lessonId, 'g|sec-3|ict|ar|2');
});

test('طلب الحذف مش بيخفي السؤال من الطلبة', () => {
  const reviewed = applyReviews(bank(), [review({ status: 'delete_requested' })]);
  assert.equal(reviewed.questions.length, 1);
  assert.equal(reviewed.questions[0].answer, '10');
});

test('مراجعة على سؤال مش موجود في البنك مش بتزوّد حاجة', () => {
  const reviewed = applyReviews(bank(), [review({ questionId: 'مش-موجود', patch: { answer: '1' } })]);
  assert.equal(reviewed.questions.length, 1);
  assert.equal(reviewed.questions[0].answer, '10');
});

test('patchFromQuestion بيسجّل الحقول اللي اتغيّرت بس', () => {
  const original = question();
  const edited = { ...original, answer: '16', options: ['16', '2', '10'] };
  const patch = patchFromQuestion(original, edited);
  assert.deepEqual(patch, { options: ['16', '2', '10'], answer: '16' });
  assert.equal(hasPatch(patch), true);
  assert.equal(hasPatch(patchFromQuestion(original, original)), false);
});

test('reviewSummary بيعدّ الحالات مرة واحدة لكل سؤال', () => {
  const summary = reviewSummary([
    review(),
    review({ questionId: 'b', status: 'edited' }),
    review({ questionId: 'c', status: 'flagged' }),
    review({ questionId: 'd', status: 'delete_requested' }),
    review({ questionId: 'e', status: 'edited', custom: true })
  ]);
  assert.deepEqual(summary, { approved: 1, edited: 2, flagged: 1, deleteRequested: 1, custom: 1 });
});

test('مفتاح البنك بيتفكّ لأجزاء معروفة', () => {
  assert.deepEqual(bookParts('g|sec-3|ict|ar'), { system: 'g', stage: 'sec-3', subject: 'ict', language: 'ar' });
  assert.equal(subjectOfBook('b|sec-2|math-pure|en'), 'math-pure');
  assert.equal(subjectLabel('ict', true), 'الكمبيوتر وتكنولوجيا المعلومات');
  assert.equal(subjectLabel('unknown-slug', true), 'unknown-slug');
});
