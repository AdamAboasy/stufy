/**
 * حد الباقة على الأسئلة: نفس المجموعة في العميل والسيرفر.
 * ======================================================
 * السيرفر بيقصّ الإجابات على `capBankQuestions` (أول N لكل درس بترتيب البنك)،
 * والواجهة لازم تختار من نفس المجموعة بالحرف — وإلا الطالب هيشوف سؤال
 * إجابته مش في الرد. الاختبارات دي بتحرس الاتفاق ده.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { capBankQuestions } from '../src/lib/questionPool.ts';
import { capQuizSections, lessonQuizSections, orderQuizSections } from '../src/lib/quizSections.ts';
import { selectPracticeQuestions } from '../src/lib/scopePractice.ts';
import { onlyPooledAnswers } from '../src/lib/protectedQuestions.ts';
import { PLAN_LIMITS } from '../src/lib/plans.ts';
import type { Manifest } from '../src/lib/questionIndex.ts';
import type { GeneratedQuestion, QuestionBank } from '../src/lib/questions.ts';

const manifest = JSON.parse(readFileSync(join('src/data/questions', 'manifest.json'), 'utf8')) as Manifest;

const q = (
  id: string,
  lessonId: string,
  format: GeneratedQuestion['format'] = 'mcq',
  source: GeneratedQuestion['source'] = 'printed'
): GeneratedQuestion =>
  ({
    id,
    lessonId,
    format,
    prompt: `سؤال ${id}`,
    ...(format === 'mcq' ? { options: ['أ', 'ب'], answer: 'أ' } : {}),
    ...(format === 'open' ? { answer: 'إجابة نموذجية' } : {}),
    generated: true,
    sourcePage: 1,
    source
  }) as GeneratedQuestion;

/** بنك: ٣ دروس، كل درس فيه ٢٥ سؤال (٢٠ مصحح + ٥ مراجعة) */
const bank = (): QuestionBank => {
  const questions: GeneratedQuestion[] = [];
  for (const lessonId of ['l1', 'l2', 'l3']) {
    for (let i = 0; i < 20; i += 1) questions.push(q(`${lessonId}-g${i}`, lessonId, 'mcq', 'printed'));
    for (let i = 0; i < 5; i += 1) questions.push(q(`${lessonId}-o${i}`, lessonId, 'open', 'printed'));
  }
  return { bookKey: 'g|sec-3|chemistry|ar', generated: true, questions, perLesson: [] } as QuestionBank;
};

test('اسم ملف البنك الساكن اللي السيرفر بيقراه = اللي المانيفست بيقوله', () => {
  // السيرفر بيبني المسار من المفتاح (`api/_lib/answerPools.ts`)، فلو الباني
  // غيّر التسمية يوم، الاختبار ده هو اللي هيقف قبله.
  for (const meta of manifest.banks) {
    assert.equal(`${meta.bookKey.replace(/\|/g, '_')}.json`, meta.file, meta.bookKey);
  }
});

test('مجموعة الباقة: أول N لكل درس بترتيب البنك، ومفيش درس بياخد أكتر من حده', () => {
  const capped = capBankQuestions(bank(), PLAN_LIMITS.Free.maxQuestionsPerLesson);
  const perLesson = new Map<string, number>();
  for (const question of capped.questions) {
    perLesson.set(question.lessonId, (perLesson.get(question.lessonId) ?? 0) + 1);
  }
  assert.deepEqual([...perLesson.keys()].sort(), ['l1', 'l2', 'l3']);
  for (const count of perLesson.values()) assert.equal(count, PLAN_LIMITS.Free.maxQuestionsPerLesson);
});

test('كل سؤال بيظهر في الكويز إجابته موجودة في المجموعة (حتى بعد الترتيب اليومي)', () => {
  const source = bank();
  const pool = new Set(capBankQuestions(source, PLAN_LIMITS.Free.maxQuestionsPerLesson).questions.map(x => x.id));
  for (const seed of ['student-a|2026-12-29|l1', 'student-b|2026-12-30|l2', 'student-a|2027-01-15|l3']) {
    const lessonId = seed.split('|')[2];
    const sections = orderQuizSections(
      capQuizSections(lessonQuizSections(source, lessonId, true), PLAN_LIMITS.Free.maxQuestionsPerLesson),
      seed
    );
    const shown = sections.flatMap(section => [...section.graded, ...section.open]);
    assert.equal(shown.length, PLAN_LIMITS.Free.maxQuestionsPerLesson);
    for (const question of shown) assert.ok(pool.has(question.id), `${question.id} خارج مجموعة الباقة`);
  }
});

test('التدريب الشامل بيختار من نفس المجموعة كمان', () => {
  const source = bank();
  const pool = new Set(capBankQuestions(source, PLAN_LIMITS.Free.maxQuestionsPerLesson).questions.map(x => x.id));
  const items = selectPracticeQuestions({
    allocations: [{ lesson: { bookKey: source.bookKey, lessonId: 'l1', lessonTitle: 'l1', subject: 'chemistry', graded: 10, total: 25 } as never, count: 10 }],
    pools: new Map([[source.bookKey, source]]),
    seed: 'student-a|2026-12-29|all|3',
    perLessonCap: PLAN_LIMITS.Free.maxQuestionsPerLesson
  });
  assert.ok(items.length > 0);
  for (const item of items) assert.ok(pool.has(item.question.id), `${item.question.id} خارج مجموعة الباقة`);
});

test('السيرفر بيرجّع إجابات المجموعة بس', () => {
  const answers = Object.fromEntries(
    bank().questions.map(question => [question.id, { answer: 'أ' }])
  );
  const pool = new Set(capBankQuestions(bank(), PLAN_LIMITS.Free.maxQuestionsPerLesson).questions.map(x => x.id));
  const served = onlyPooledAnswers(answers, pool);
  assert.deepEqual(Object.keys(served).sort(), [...pool].sort());
  assert.equal(Object.keys(served).length, 30);
});

test('باقة من غير حد: المجموعة = البنك زي ما هو', () => {
  const source = bank();
  const capped = capBankQuestions(source, PLAN_LIMITS.Pro.maxQuestionsPerLesson);
  assert.equal(capped.questions.length, source.questions.length);
});
