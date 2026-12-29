import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import {
  ANSWERS_API_PATH,
  PROTECTED_QUESTION_FIELDS,
  bankHasAnswers,
  bankLeaksAnswers,
  extractBankAnswers,
  mergeBankAnswers,
  stripBankAnswers
} from '../src/lib/protectedQuestions.ts';
import { chunkAnswers } from '../api/_lib/protectedQuestions.ts';
import { BANK_KEYS } from '../src/data/questions/bankKeys.ts';
import { isValidBookKey } from '../api/_lib/entitlement.ts';
import type { QuestionBank } from '../src/lib/questions.ts';

/**
 * حماية محتوى الأسئلة
 * ====================
 * الإجابات كانت بتتنزل ساكنة مع ملف البنك في `/data/questions/` — أي حد على
 * النت كان يقدر ينزّل الـ٢٤٤ ملف ويطلع بمفتاح الإجابات كامل من غير تسجيل
 * دخول. الفحوص دي بتتأكد إن ده مش ممكن يرجع:
 *   ١) النسخة الساكنة (public + next-app) مفيهاش إجابة.
 *   ٢) الإجابة بتترجع من السيرفر بس، وبتتشال من أي نسخة ساكنة.
 *   ٣) مفاتيح البنوك المولّدة بتطابق المانيفست (السيرفر بيعتمد عليها).
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC_DIR = join(ROOT, 'src/data/questions');

const bankFiles = (dir: string): string[] => {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter(name => name.endsWith('.json') && name !== 'manifest.json')
    .sort();
};

test('النسخة الساكنة في public/ من غير إجابات', t => {
  const dir = join(ROOT, 'public/data/questions');
  const files = bankFiles(dir);
  // في CI الاختبارات بتشتغل قبل البناء، فالمجلد مش موجود لسه. الفحص الحقيقي
  // بيحصل في خطوة البناء نفسها (البناء بيفشل لو لقى إجابة في نسخة ساكنة).
  if (files.length === 0) {
    t.skip('مفيش نسخة ساكنة مبنية — شغّل npm run questions:index');
    return;
  }
  for (const file of files) {
    const bank = JSON.parse(readFileSync(join(dir, file), 'utf8')) as QuestionBank;
    assert.equal(
      bankLeaksAnswers(bank),
      false,
      `${file} فيه إجابة — النسخة الساكنة لازم تكون من غير إجابة`
    );
  }
});

test('النسخة الساكنة في next-app من غير إجابات', t => {
  const dir = join(ROOT, 'next-app/public/data/questions');
  const files = bankFiles(dir);
  if (files.length === 0) {
    t.skip('مفيش نسخة ساكنة مبنية — شغّل npm run questions:sync');
    return;
  }
  for (const file of files) {
    const bank = JSON.parse(readFileSync(join(dir, file), 'utf8')) as QuestionBank;
    assert.equal(bankLeaksAnswers(bank), false, `${file} فيه إجابة`);
  }
});

test('extractBankAnswers بيسحب الحقول المحمية بس', () => {
  const bank = {
    questions: [
      { id: 'q1', prompt: 'س', answer: 'الإجابة', answerNote: 'ملاحظة', explain: 'شرح' },
      { id: 'q2', prompt: 'س', answer: '' },
      { id: 'q3', prompt: 'س' }
    ]
  };
  const answers = extractBankAnswers(bank);
  assert.deepEqual(answers, {
    q1: { answer: 'الإجابة', answerNote: 'ملاحظة', explain: 'شرح' }
  });
  assert.equal(Object.keys(answers).length, 1);
});

test('stripBankAnswers بيشيل الحقول المحمية ويسيب الباقي', () => {
  const bank = {
    bookKey: 'g|sec-1|arabic|ar',
    questions: [
      {
        id: 'q1',
        lessonId: 'g|sec-1|arabic|ar|1',
        format: 'mcq',
        prompt: 'سؤال',
        options: ['أ', 'ب'],
        answer: 'الإجابة',
        answerNote: 'ملاحظة',
        explain: 'شرح',
        sourcePage: 3
      }
    ],
    perLesson: [],
    lessons: []
  } as unknown as QuestionBank;

  const stripped = stripBankAnswers(bank);
  assert.equal(bankLeaksAnswers(stripped), false);
  const question = stripped.questions[0] as unknown as Record<string, unknown>;
  for (const field of PROTECTED_QUESTION_FIELDS) assert.equal(field in question, false);
  assert.equal(question.prompt, 'سؤال');
  assert.equal(question.sourcePage, 3);
  // المصدر الأصلي ما اتغيّرش (المفيو immutable)
  assert.equal((bank.questions[0] as unknown as Record<string, unknown>).answer, 'الإجابة');
});

test('mergeBankAnswers بيرجّع الإجابة بس للسؤال اللي في الخريطة', () => {
  const bank = {
    questions: [
      { id: 'q1', prompt: 'س', answer: '' },
      { id: 'q2', prompt: 'س', answer: '' }
    ]
  } as unknown as QuestionBank;
  const merged = mergeBankAnswers(bank, { q1: { answer: 'صح', answerNote: 'ملاحظة' } });
  assert.equal((merged.questions[0] as unknown as Record<string, unknown>).answer, 'صح');
  assert.equal((merged.questions[1] as unknown as Record<string, unknown>).answer, '');
});

test('bankHasAnswers بيقول إن البنك كامل الإجابات بس', () => {
  assert.equal(bankHasAnswers({ questions: [{ id: 'q1', answer: 'ا' }] }), true);
  assert.equal(bankHasAnswers({ questions: [{ id: 'q1', answer: '' }] }), false);
  assert.equal(bankHasAnswers({ questions: [{ id: 'q1' }] }), false);
  assert.equal(bankHasAnswers({ questions: [] }), false);
  assert.equal(bankHasAnswers(null), false);
});

test('تقسيم الإجابات: كل جزء أصغر من الحد، والجماع رجّع الخريطة نفسها', () => {
  const answers: Record<string, { answer: string }> = {};
  for (let i = 0; i < 500; i += 1) answers[`q${i}`] = { answer: `إجابة ${i} ${'ط'.repeat(50)}` };
  const chunks = chunkAnswers(answers, 4096);
  assert.ok(chunks.length > 1, 'لازم يتقسم');
  for (const chunk of chunks) assert.ok(chunk.length <= 4096, `جزء كبير: ${chunk.length}`);
  const merged = Object.assign({}, ...chunks.map(chunk => JSON.parse(chunk))) as Record<string, unknown>;
  assert.deepEqual(merged, answers);
});

test('مفاتيح البنوك المولّدة بتطابق المانيفست', () => {
  const manifest = JSON.parse(readFileSync(join(SRC_DIR, 'manifest.json'), 'utf8')) as {
    banks: { bookKey: string }[];
  };
  const fromManifest = manifest.banks.map(bank => bank.bookKey).sort();
  assert.deepEqual([...BANK_KEYS].sort(), fromManifest);
  assert.equal(new Set(BANK_KEYS).size, BANK_KEYS.length, 'في مفتاح مكرر');
});

test('مفتاح البنك لازم يكون بأربع أجزاء', () => {
  assert.equal(isValidBookKey('g|sec-1|arabic|ar'), true);
  assert.equal(isValidBookKey('g|sec-1|arabic'), false);
  assert.equal(isValidBookKey('g|sec-1|arabic|ar|extra'), false);
  assert.equal(isValidBookKey(''), false);
  assert.equal(isValidBookKey('g|sec-1|arabic|../../etc'), false);
  assert.equal(isValidBookKey(42), false);
});

test('مسار الـAPI ثابت ومطابق لللي في الكود', () => {
  assert.equal(ANSWERS_API_PATH, '/api/question-answers');
  const route = readFileSync(join(ROOT, 'api/question-answers.ts'), 'utf8');
  assert.match(route, /verifyIdToken/);
  assert.match(route, /resolveBankAccess/);
  assert.match(route, /loadBankAnswers/);
});

test('الرد بيقصّ على حد الباقة على السيرفر، مش في الواجهة بس', () => {
  const route = readFileSync(join(ROOT, 'api/question-answers.ts'), 'utf8');
  // الباقة المحدودة بتاخد إجابات الأسئلة المسموحة بس، ومفيش رد كامل ليها
  assert.match(route, /loadLessonPool/);
  assert.match(route, /onlyPooledAnswers/);
  assert.match(route, /maxQuestionsPerLesson/);
  const entitlement = readFileSync(join(ROOT, 'api/_lib/entitlement.ts'), 'utf8');
  assert.match(entitlement, /maxQuestionsPerLesson/);
});
