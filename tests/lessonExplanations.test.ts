import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  APPROVE_MAX_WORDS,
  APPROVE_MIN_WORDS,
  approveBlock,
  cleanSections,
  countWords,
  explanationDocKey,
  isVisibleToStudent,
  sameSections,
  sectionIssue,
  statusAfterEdit,
  type ExplanationSection
} from '../src/lib/lessonExplanations.ts';

const words = (n: number) => Array.from({ length: n }, () => 'ب').join(' ');
const section = (n: number, heading = 'عنوان'): ExplanationSection => ({ heading, body: words(n) });

test('doc key has no slashes or spaces and keeps book and lesson', () => {
  const key = explanationDocKey('g|sec-3|physics|ar', 'a/b c');
  assert.equal(key, 'g|sec-3|physics|ar~a_b_c');
  assert.ok(!/[/\s]/.test(key));
});

test('countWords counts heading and body words', () => {
  assert.equal(countWords([{ heading: 'فكرة الدرس', body: 'ثلاث كلمات هنا' }]), 5);
  assert.equal(countWords([]), 0);
});

test('sectionIssue flags empty, missing and oversized sections', () => {
  assert.equal(sectionIssue([]), 'no-sections');
  assert.equal(sectionIssue([{ heading: ' ', body: 'x' }]), 'empty-heading');
  assert.equal(sectionIssue([{ heading: 'h', body: '  ' }]), 'empty-body');
  assert.equal(sectionIssue(Array.from({ length: 9 }, () => section(1))), 'too-many-sections');
  assert.equal(sectionIssue([{ heading: 'h'.repeat(121), body: 'x' }]), 'heading-too-long');
  assert.equal(sectionIssue([{ heading: 'h', body: 'x'.repeat(2501) }]), 'body-too-long');
  assert.equal(sectionIssue([section(5), section(5)]), null);
});

test('approval needs a different editor, two sections and a sane word count', () => {
  const ok = { authorUid: 't1', sections: [section(APPROVE_MIN_WORDS / 2), section(APPROVE_MIN_WORDS / 2 + 10)] };
  assert.equal(approveBlock(ok, 't2', false), null);
  assert.equal(approveBlock(ok, 't1', false), 'own-edit');
  assert.equal(approveBlock(ok, 't1', true), null);
  assert.equal(approveBlock({ ...ok, sections: [section(APPROVE_MIN_WORDS + 50)] }, 't2', false), 'few-sections');
  assert.equal(approveBlock({ ...ok, sections: [section(50), section(50)] }, 't2', false), 'words-low');
  assert.equal(approveBlock({ ...ok, sections: [section(APPROVE_MAX_WORDS), section(50)] }, 't2', false), 'words-high');
  assert.equal(approveBlock({ ...ok, sections: [] }, 't2', false), 'bad-shape');
});

test('students only see an approved explanation for the lesson they asked for', () => {
  const base = { bookKey: 'g|sec-3|physics|ar', lessonId: 'l1' };
  assert.equal(isVisibleToStudent({ ...base, status: 'approved' }, base.bookKey, 'l1'), true);
  assert.equal(isVisibleToStudent({ ...base, status: 'draft' }, base.bookKey, 'l1'), false);
  assert.equal(isVisibleToStudent({ ...base, status: 'changes_requested' }, base.bookKey, 'l1'), false);
  assert.equal(isVisibleToStudent({ ...base, status: 'approved' }, base.bookKey, 'l2'), false);
  assert.equal(isVisibleToStudent({ ...base, status: 'approved' }, 'other', 'l1'), false);
  assert.equal(isVisibleToStudent(null, base.bookKey, 'l1'), false);
});

test('editing content withdraws an approval, an identical save keeps it', () => {
  const approved = { status: 'approved' as const, sections: [section(3)] };
  assert.equal(statusAfterEdit(approved, [section(3)]), 'approved');
  assert.equal(statusAfterEdit(approved, [section(4)]), 'draft');
  assert.equal(statusAfterEdit(null, [section(1)]), 'draft');
  assert.equal(sameSections([section(2)], [section(2)]), true);
  assert.equal(sameSections([section(2)], [section(2), section(1)]), false);
});

test('cleanSections trims both fields', () => {
  assert.deepEqual(cleanSections([{ heading: ' a ', body: '\nb  ' }]), [{ heading: 'a', body: 'b' }]);
});
