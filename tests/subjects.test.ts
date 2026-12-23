import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bookParts,
  languageLabel,
  subjectLabel,
  systemLabel
} from '../src/lib/subjects.ts';

test('languageLabel: نسخ ar/en/fr بلغتها، وany/غير معروف بيرجع فاضي', () => {
  assert.equal(languageLabel('ar', true), 'عربي');
  assert.equal(languageLabel('en', true), 'إنجليزي');
  assert.equal(languageLabel('fr', true), 'فرنسي');
  assert.equal(languageLabel('en', false), 'English');
  assert.equal(languageLabel('ar', false), 'Arabic');
  // البنك بلا لغة محددة مالوش شارة — العنصر بيتسقط من الواجهة
  assert.equal(languageLabel('any', true), '');
  assert.equal(languageLabel('any', false), '');
  assert.equal(languageLabel('xx', true), '');
  assert.equal(languageLabel('', true), '');
});

test('bookParts: لغة البنك هي الحقل التاني بعد المادة', () => {
  assert.deepEqual(bookParts('g|sec-2|chemistry|en'), {
    system: 'g',
    stage: 'sec-2',
    subject: 'chemistry',
    language: 'en'
  });
  assert.equal(bookParts('a|prep-1|arabic|any').language, 'any');
});

test('subjectLabel وsystemLabel زي ما هم (الإنجليزية والبكالوريا)', () => {
  assert.equal(subjectLabel('english', true), 'اللغة الإنجليزية');
  assert.equal(subjectLabel('english', false), 'English');
  assert.equal(subjectLabel('unknown-slug-xyz', true), 'unknown-slug-xyz');
  assert.equal(systemLabel('b', true), 'بكالوريا');
  assert.equal(systemLabel('zz', true), 'zz');
});
