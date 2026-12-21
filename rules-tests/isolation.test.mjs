// حارس العزل بين ملفات اختبار القواعد (Issue #116) — بيشتغل من غير emulator.
//
// الفلِيكي الأصلي: ملفات الاختبار بتشتغل بالتوازي على emulator واحد، ولما
// كانت بتشارك نفس الـprojectId كان `clearFirestore()` في ملف بيمسح بيانات
// ملف تاني في نص اختباره، فتستات مختلفة بتفشل من run لـrun على نفس الكود.
// الإصلاح إن كل ملف ياخد projectId فريد عبر createRulesEnv(import.meta.url).
// الاختبار ده بيفشل لو حد رجّع projectId ثابت/مشترك أو عمل تصادم بين ملفين،
// قبل ما الفلِيكي يوصل للـCI تاني.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { projectIdFor } from './harness/project-id.mjs';

const here = new URL('.', import.meta.url);
const self = basename(new URL(import.meta.url).pathname);
const siblings = readdirSync(here)
  .filter((name) => name.endsWith('.test.mjs') && name !== self)
  .sort();

test('every rules-test file gets its own emulator projectId (no shared clearFirestore)', () => {
  assert.ok(siblings.length >= 2, `expected several rules-test files, found: ${siblings.join(', ')}`);
  const ids = siblings.map((name) => projectIdFor(new URL(name, here).href));
  assert.equal(
    new Set(ids).size,
    ids.length,
    `projectId collision between rules-test files: ${siblings.map((n, i) => `${n}=${ids[i]}`).join(', ')}`
  );
  for (const id of ids) {
    assert.match(id, /^demo-[a-z0-9-]+$/, `projectId must be a demo- id: ${id}`);
    assert.ok(id.length <= 30, `projectId exceeds 30 chars: ${id}`);
  }
});

test('every rules-test file builds its env via createRulesEnv(import.meta.url)', () => {
  for (const name of siblings) {
    const source = readFileSync(new URL(name, here), 'utf8');
    assert.match(
      source,
      /createRulesEnv\(\s*import\.meta\.url\s*\)/,
      `${name} must call createRulesEnv(import.meta.url) so its projectId is unique`
    );
    assert.doesNotMatch(
      source,
      /initializeTestEnvironment\s*\(/,
      `${name} must not call initializeTestEnvironment directly (shared/hard-coded projectId risk)`
    );
    assert.doesNotMatch(
      source,
      /projectId\s*:/,
      `${name} must not hard-code a projectId`
    );
  }
});

test('projectIdFor is deterministic and separates same-name / punctuation-only files', () => {
  const a = 'file:///repo/rules-tests/foo.test.mjs';
  assert.equal(projectIdFor(a), projectIdFor(a));
  assert.notEqual(projectIdFor(a), projectIdFor('file:///repo/other/foo.test.mjs'));
  assert.notEqual(
    projectIdFor('file:///repo/rules-tests/a-b.test.mjs'),
    projectIdFor('file:///repo/rules-tests/a_b.test.mjs')
  );
  assert.ok(projectIdFor('file:///repo/rules-tests/a-very-long-test-file-name.test.mjs').length <= 30);
});
