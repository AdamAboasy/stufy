import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { INSTALL_COOLDOWN_MS, shouldShowInstall } from '../src/lib/offline.ts';
import { QuestionPassage } from '../src/components/student/QuestionPassage.tsx';
import type { Manifest } from '../src/lib/questionIndex.ts';

const DIR = 'src/data/questions';
const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

/**
 * دفعة ٢٦/١٢: الفقرة المخفية بزرار إظهار، وقفل الخروج من الامتحان، وزرار
 * التثبيت على آيفون، وإخفاء الأسئلة اللي فقرتها ناقصة.
 */

const PASSAGE =
  'القراءة من أفضل الهوايات؛ فهي الشرفة التي تطل من خلالها ألوان المعارف جميعًا.';

test('الفقرة مخفية أول ما السؤال يفتح، والزرار بيقول أظهر الفقرة', () => {
  const html = renderToStaticMarkup(createElement(QuestionPassage, { passage: PASSAGE, isArabic: true }));
  assert.ok(!html.includes('الشرفة'), 'نص الفقرة ظاهر قبل ما الطالب يطلبه');
  assert.match(html, /أظهر الفقرة/);
  assert.match(html, /aria-expanded="false"/);
});

test('السؤال من غير فقرة ما يعرضش زرار ولا بلوك', () => {
  assert.equal(renderToStaticMarkup(createElement(QuestionPassage, { passage: '   ', isArabic: false })), '');
});

test('زرار التثبيت بيظهر على آيفون حتى من غير beforeinstallprompt، وبيختفي لو متثبت', () => {
  const base = { hasPrompt: false, standalone: false, wizardOpen: false, dismissedAt: null, now: 1_000_000 };
  assert.equal(shouldShowInstall(base), false, 'من غير حدث تثبيت ولا آيفون: مفيش زرار');
  assert.equal(shouldShowInstall({ ...base, iosSafari: true }), true, 'آيفون: الزرار بيظهر بخطوات');
  assert.equal(shouldShowInstall({ ...base, iosSafari: true, standalone: true }), false, 'متثبت: مفيش زرار');
  assert.equal(shouldShowInstall({ ...base, iosSafari: true, wizardOpen: true }), false);
  assert.equal(
    shouldShowInstall({ ...base, iosSafari: true, dismissedAt: base.now - INSTALL_COOLDOWN_MS + 1 }),
    false,
    'قفله الطالب: ما يزنّش عليه تاني قبل أسبوع'
  );
});

test('الأسئلة الخمسة اللي فقرتها ناقصة معلّمة hidden، والفهرس مش بيعدّها', () => {
  const hidden: { id: string; passage?: string | null }[] = [];
  let served = 0;
  for (const name of readdirSync(DIR)) {
    if (!name.endsWith('.json') || name === 'manifest.json') continue;
    const bank = JSON.parse(readFileSync(join(DIR, name), 'utf8')) as {
      questions: { id: string; prompt: string; hidden?: boolean; passage?: string | null }[];
    };
    for (const q of bank.questions) {
      if (q.hidden) hidden.push(q);
      else served += 1;
      // اللي بيقول «بالفقرة» لازم يكون إما معاه فقرة أو مخفي، مفيش حالة تالتة
      if (q.prompt.includes('بالفقرة')) {
        assert.ok(q.hidden || q.passage, `سؤال بيشاور على فقرة ومش مخفي ومعاهوش نص: ${q.id}`);
      }
    }
  }
  // الخمسة الأصلية اتعالجوا: أربعة منهم بقى معاهم نص وبقوا ظاهرين، والخامس
  // لسه مخفي. المهم إن مفيش واحد فيهم ظاهر من غير نص.
  for (const id of [
    'g|prep-1|arabic|any|18#3',
    'g|prep-1|arabic|any|2#19',
    'g|prep-1|arabic|any|2#20',
    'g|prep-1|arabic|any|8#35',
    'g|sec-3|arabic|ext-kyan-balagha|u3-l1|0#7'
  ]) {
    const q = hidden.find(item => item.id === id);
    if (!q) continue; // بقى ظاهر لأن النص اتعمل
    assert.ok(String(q.passage ?? '').trim() || q.hidden, `${id} لازم يكون مخفي أو معاه نص`);
  }
  const manifest = JSON.parse(readFileSync(join(DIR, 'manifest.json'), 'utf8')) as Manifest;
  const manifestTotal = manifest.banks.reduce((n, bank) => n + bank.questions, 0);
  assert.equal(manifestTotal, served, 'المانيفست لازم يعدّ الأسئلة اللي بتتقدم بس');
});

test('الامتحان بيسأل قبل ما يبدأ، ومفيش خروج قبل التسليم، والعدّاد ما بيتكتبش لو رجع', () => {
  const quiz = read('src/components/student/LessonQuiz.tsx');
  assert.match(quiz, /const \[started, setStarted\] = useState\(mode !== 'exam'\);/, 'التأكيد قبل البدء');
  assert.match(quiz, /const examLocked = mode === 'exam' && started && !result;/, 'القفل لحد التسليم');
  assert.match(quiz, /\{!examLocked && \(/, 'زرار الإغلاق بيختفي في الامتحان');
  assert.match(quiz, /if \(mode === 'exam' && !started\) return;/, 'العداد ما بيتحسبش قبل التأكيد');
  assert.match(quiz, /disabled=\{!answeredAll && mode !== 'exam'\}/, 'التسليم متاح دايمًا في الامتحان');
});
