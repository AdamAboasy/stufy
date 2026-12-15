import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPathCurriculum } from '../src/data/pathCurriculum.ts';
import { BAC_TRACKS, BAC_SPECS } from '../src/data/academicPath.ts';

const paths = (stageId: string) =>
  BAC_TRACKS.flatMap(track =>
    BAC_SPECS[track.v].map(spec => ({
      stageId,
      track: track.v,
      spec: spec.v,
      curriculum: buildPathCurriculum({
        stageId,
        path: {
          system: 'baccalaureate', bacTrack: track.v, bacSpecialization: spec.v,
          languageTrack: 'arabic', secondLanguage: 'french'
        }
      })!
    }))
  );

test('every baccalaureate path builds and has lessons', () => {
  for (const stageId of ['sec-2', 'sec-3']) {
    for (const p of paths(stageId)) {
      assert.ok(p.curriculum, `${stageId} ${p.track}/${p.spec} did not build`);
      const lessons = p.curriculum.subjects.reduce((n, s) => n + s.chapters.reduce((m, c) => m + c.lessons, 0), 0);
      assert.ok(lessons > 0, `${stageId} ${p.track}/${p.spec} has no lessons`);
    }
  }
});

test('every subject in a baccalaureate path is a real subject with chapters', () => {
  for (const stageId of ['sec-2', 'sec-3']) {
    for (const p of paths(stageId)) {
      for (const s of p.curriculum.subjects) {
        assert.ok(s.id && s.name && s.nameAr, `${stageId}: subject without a name`);
        assert.ok(s.chapters.length > 0, `${stageId} ${s.id}: no chapters`);
      }
    }
  }
});

test('second-secondary baccalaureate is fully documented by ministry books', () => {
  for (const p of paths('sec-2')) {
    const missing = p.curriculum.subjects.filter(s => !s.bookSource).map(s => s.id);
    assert.deepEqual(missing, [], `${p.track}/${p.spec} has subjects without a ministry book: ${missing.join(', ')}`);
  }
});

test('third-secondary baccalaureate is labelled estimated, never filled from the general book', () => {
  for (const p of paths('sec-3')) {
    const core = p.curriculum.subjects.filter(s => ['arabic', 'english', 'biology', 'chemistry', 'math', 'physics'].includes(s.id));
    assert.ok(core.length > 0, `${p.track}/${p.spec}: expected core subjects`);
    for (const s of core) {
      assert.equal(s.bookSource, undefined, `${s.id} should be estimated at sec-3, not taken from another book`);
    }
  }
});

test('a chapter the index could not give lessons for is flagged as estimated', () => {
  const p = paths('sec-2')[0];
  const flagged = p.curriculum.subjects.flatMap(s => s.chapters.filter(c => c.lessonsEstimated));
  assert.ok(flagged.length > 0, 'expected at least one estimated chapter in sec-2 baccalaureate');
  for (const c of flagged) assert.ok(c.lessons > 0);
});
