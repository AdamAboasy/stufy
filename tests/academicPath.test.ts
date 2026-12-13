import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finalizePath, firstMissingQuestion, patchPath, requiredQuestions, sanitizePath, systemOptions } from '../src/data/academicPath.ts';

test('baccalaureate only offered in 2nd/3rd secondary', () => {
  assert.deepEqual(systemOptions('prep-1').map(o => o.v), ['general', 'azhar']);
  assert.ok(systemOptions('sec-2').some(o => o.v === 'baccalaureate'));
  assert.ok(systemOptions('sec-3').some(o => o.v === 'baccalaureate'));
  assert.ok(!systemOptions('sec-1').some(o => o.v === 'baccalaureate'));
});

test('sec-3 general asks for a stream, then second language', () => {
  assert.deepEqual(requiredQuestions('sec-3', { system: 'general' }), ['languageTrack', 'system', 'generalStream', 'secondLanguage']);
  assert.equal(firstMissingQuestion('sec-3', { languageTrack: 'arabic', system: 'general' }), 'generalStream');
});

test('sec-2 general has only literary/science', () => {
  const p = sanitizePath('sec-2', { languageTrack: 'arabic', system: 'general', generalStream: 'science-math' });
  assert.equal(p.generalStream, undefined);
});

test('baccalaureate asks track then specialization then second language', () => {
  assert.deepEqual(requiredQuestions('sec-2', { system: 'baccalaureate' }), [
    'languageTrack', 'system', 'bacTrack', 'bacSpecialization', 'secondLanguage'
  ]);
  const p = patchPath('sec-2', { languageTrack: 'arabic', system: 'baccalaureate', bacTrack: 'business', bacSpecialization: 'accounting' }, { bacTrack: 'literature' });
  assert.equal(p.bacSpecialization, undefined);
});

test('invalid specialization for track is dropped', () => {
  const p = sanitizePath('sec-2', { system: 'baccalaureate', bacTrack: 'medicine-life', bacSpecialization: 'programming' });
  assert.equal(p.bacSpecialization, undefined);
});

test('changing system clears dependent answers', () => {
  const p = patchPath('sec-3', { system: 'general', generalStream: 'literary' }, { system: 'azhar' });
  assert.equal(p.generalStream, undefined);
});

test('second language is required for every school stage, not for university', () => {
  assert.equal(firstMissingQuestion('prep-1', { languageTrack: 'arabic', system: 'general' }), 'secondLanguage');
  assert.equal(firstMissingQuestion('university', { languageTrack: 'arabic', system: 'general' }), null);
  assert.deepEqual(finalizePath('prep-2', { languageTrack: 'languages', system: 'general', secondLanguage: 'french' }), {
    languageTrack: 'languages', system: 'general', secondLanguage: 'french'
  });
  assert.equal(finalizePath('prep-2', { languageTrack: 'languages', system: 'general' }), null);
});

test('azhar asks for the fiqh madhhab, others drop it', () => {
  assert.ok(requiredQuestions('prep-1', { system: 'azhar' }).includes('fiqhMadhhab'));
  assert.ok(!requiredQuestions('prep-1', { system: 'general' }).includes('fiqhMadhhab'));
  assert.equal(firstMissingQuestion('prep-1', { languageTrack: 'arabic', system: 'azhar', secondLanguage: 'french' }), 'fiqhMadhhab');
  const ok = finalizePath('prep-1', { languageTrack: 'arabic', system: 'azhar', secondLanguage: 'french', fiqhMadhhab: 'maliki' });
  assert.equal(ok?.fiqhMadhhab, 'maliki');
  assert.equal(sanitizePath('prep-1', { system: 'general', fiqhMadhhab: 'maliki' }).fiqhMadhhab, undefined);
  assert.equal(patchPath('prep-1', { system: 'azhar', fiqhMadhhab: 'maliki' }, { system: 'general' }).fiqhMadhhab, undefined);
});
