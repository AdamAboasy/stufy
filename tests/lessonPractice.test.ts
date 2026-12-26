import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLAN_LIMITS } from '../src/lib/plans.ts';
import {
  emptyUsage,
  examAllowance,
  lessonAttemptMode,
  withExam,
  withQuizAttempt
} from '../src/lib/tierGates.ts';

/**
 * المجاني مفيهوش امتحانات (`maxExamsPerMonth: 0`) فكان تدريب الدرس بيتحوّل
 * مراجعة من غير تصحيح، ودفتر الأخطاء مصدره التصحيح، يعني الطالب المجاني ما
 * كانش بيشوف الدفتر خالص. المطلوب: التصحيح يشتغل في تدريب الدرس للمجاني،
 * والامتحانات تفضل مقفولة، والباقات المدفوعة سلوكها ما يتغيّرش.
 */

const NOW = new Date(2026, 11, 26, 11, 0, 0);

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('المجاني: تدريب الدرس مصحّح، مش مراجعة', () => {
  const mode = lessonAttemptMode(examAllowance(PLAN_LIMITS.Free, emptyUsage(NOW), NOW));
  assert.equal(mode, 'practice');
});

test('المجاني: محاولة التدريب ما بتاكلش من عدّاد الامتحانات', () => {
  const after = withQuizAttempt(emptyUsage(NOW), 10, 'practice', NOW);
  assert.equal(after.qCount, 10, 'الأسئلة لازم تتعد');
  assert.equal(after.examMonthCount, 0);
  assert.equal(after.examWeekCount, 0);
});

test('المدفوع زي ما هو: امتحان لحد الحد، وبعد كده مراجعة', () => {
  const fresh = examAllowance(PLAN_LIMITS.Basic, emptyUsage(NOW), NOW);
  assert.equal(lessonAttemptMode(fresh), 'exam');
  const first = withQuizAttempt(emptyUsage(NOW), 10, 'exam', NOW);
  assert.equal(first.examMonthCount, 1, 'امتحان الباقة لسه بيتحسب');
  assert.equal(lessonAttemptMode(examAllowance(PLAN_LIMITS.Basic, first, NOW)), 'exam', 'Basic فيها امتحانين في الشهر');
  const second = withQuizAttempt(first, 10, 'exam', NOW);
  assert.equal(second.examMonthCount, 2);
  const spent = examAllowance(PLAN_LIMITS.Basic, second, NOW);
  assert.equal(spent.reason, 'monthly');
  assert.equal(lessonAttemptMode(spent), 'review', 'الباقة اللي حدها خلص تفضل مراجعة');
  const reviewAfter = withQuizAttempt(second, 10, 'review', NOW);
  assert.equal(reviewAfter.examMonthCount, 2, 'المراجعة ما بتزيدش عدّاد الامتحانات');
  assert.equal(reviewAfter.qCount, 30, 'الأسئلة بتتعد في المراجعة');
});

test('الحد الأسبوعي للمدفوع زي ما هو', () => {
  const proUsed = withExam(emptyUsage(NOW), NOW);
  assert.equal(lessonAttemptMode(examAllowance(PLAN_LIMITS.Pro, proUsed, NOW)), 'review');
});

test('جدول الباقات ما اتغيّرش: امتحانات المجاني صفر، وحدود المواد والأسئلة زي ما هي', () => {
  assert.equal(PLAN_LIMITS.Free.maxExamsPerMonth, 0);
  assert.equal(PLAN_LIMITS.Free.maxExamsPerWeek, 0);
  assert.equal(PLAN_LIMITS.Free.maxSubjects, 2);
  assert.equal(PLAN_LIMITS.Free.maxQuestionsPerLesson, 10);
  assert.equal(PLAN_LIMITS.Basic.maxExamsPerMonth, 2);
  assert.equal(PLAN_LIMITS.Pro.maxExamsPerWeek, 1);
  assert.equal(PLAN_LIMITS.Elite.maxExamsPerWeek, 3);
});

test('محاكاة الامتحان وتحديد المستوى لسه بيقفلوا في المجاني', () => {
  // المسارين دول امتحانات فعلاً: البوابة عندهم بتفضل ترفض، ومش بياخدوا وضع التدريب
  for (const path of ['src/lib/examSimulation.ts', 'src/lib/placementDiagnostic.ts']) {
    const source = read(path);
    assert.match(source, /examAllowance\(/, `${path}: بوابة الامتحان اتشالت`);
    assert.doesNotMatch(source, /lessonAttemptMode/, `${path}: مسار امتحان مايصحّحش ياخد وضع التدريب`);
  }
});

test('التدريب الشامل بيمشي على نفس قاعدة تدريب الدرس', () => {
  const source = read('src/lib/scopePractice.ts');
  assert.match(source, /lessonAttemptMode\(exams\)/, 'التدريب الشامل لازم ياخد وضع المحاولة من نفس البوابة');
});

test('الكويز بيتصحيح في كل وضع إلا المراجعة، والشاشة بتمرّر وضع التدريب', () => {
  const quiz = read('src/components/student/LessonQuiz.tsx');
  assert.match(quiz, /export type QuizMode = 'exam' \| 'practice' \| 'review';/);
  assert.match(quiz, /const review = mode === 'review';/, 'المراجعة بس هي اللي من غير تصحيح');

  const screen = read('src/components/student/StudentQuestions.tsx');
  assert.match(screen, /lessonAttemptMode\(exams\)/, 'وضع المحاولة لازم ييجي من البوابة');
  assert.match(screen, /withQuizAttempt\(base, count, open\.mode, now\)/, 'عدّاد المحاولة لازم يعدّي على withQuizAttempt');
});
