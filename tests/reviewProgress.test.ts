import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildReviewProgress, progressFromCounts, isConfirmedStatus, stagePercent } from '../src/lib/reviewProgress';
import type { Manifest } from '../src/lib/questionIndex';

const manifest: Manifest = {
  version: 1,
  banks: [
    { bookKey: 'g|sec-3|math|ar', file: 'a.json', questions: 100, problems: 0, lessons: [] },
    { bookKey: 'g|sec-3|physics|ar', file: 'b.json', questions: 50, problems: 0, lessons: [] },
    { bookKey: 'g|sec-2|math|ar', file: 'c.json', questions: 40, problems: 0, lessons: [] },
    { bookKey: 'g|sec-1|arabic|ar', file: 'd.json', questions: 0, problems: 0, lessons: [] }
  ]
};

test('السؤال اتأكد = approved أو edited — مش مشكلة ولا طلب حذف', () => {
  assert.equal(isConfirmedStatus('approved'), true);
  assert.equal(isConfirmedStatus('edited'), true);
  assert.equal(isConfirmedStatus('flagged'), false);
  assert.equal(isConfirmedStatus('delete_requested'), false);
});

test('العداد: النسبة من المانيفست، والسؤالات المخصصة ما تدخلش', () => {
  const rows = [
    { bookKey: 'g|sec-3|math|ar', status: 'approved' },
    { bookKey: 'g|sec-3|math|ar', status: 'edited' },
    { bookKey: 'g|sec-3|math|ar', status: 'flagged' },
    { bookKey: 'g|sec-3|math|ar', status: 'approved', custom: true },
    { bookKey: 'كتاب-قديم-مش-في-المانيفست', status: 'approved' }
  ];
  const progress = buildReviewProgress(manifest, rows);
  assert.equal(progress.confirmed, 2);
  assert.equal(progress.total, 190);
  assert.equal(progress.percent, 1); // round(2/190*100)
  const math = progress.books.find(b => b.bookKey === 'g|sec-3|math|ar')!;
  assert.equal(math.confirmed, 2);
  assert.equal(math.remaining, 98);
  assert.equal(math.percent, 2);
});

test('العداد مايعديش فوق إجمالي الكتاب', () => {
  const counts = new Map([
    ['g|sec-3|math|ar', 500],
    ['g|sec-3|physics|ar', 25]
  ]);
  const progress = progressFromCounts(manifest, counts);
  const math = progress.books.find(b => b.bookKey === 'g|sec-3|math|ar')!;
  assert.equal(math.confirmed, 100);
  assert.equal(math.percent, 100);
  const physics = progress.books.find(b => b.bookKey === 'g|sec-3|physics|ar')!;
  assert.equal(physics.percent, 50);
  assert.equal(progress.booksDone, 1);
});

test('نسبة المرحلة الثالثة للمقياس: 100% قبل أي دفع إعلاني', () => {
  const counts = new Map([
    ['g|sec-3|math|ar', 100],
    ['g|sec-3|physics|ar', 50],
    ['g|sec-2|math|ar', 40]
  ]);
  const progress = progressFromCounts(manifest, counts);
  const sec3 = stagePercent(progress, 'sec-3');
  assert.equal(sec3.total, 150);
  assert.equal(sec3.confirmed, 150);
  assert.equal(sec3.percent, 100);
  const sec2 = stagePercent(progress, 'sec-2');
  assert.equal(sec2.percent, 100);
});
