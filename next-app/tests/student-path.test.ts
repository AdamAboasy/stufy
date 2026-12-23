import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanNextPath, previewPath, studentPathPatch } from '../app/_lib/student-path';

test('the stage and path are saved together without an old optional selection', () => {
  const change = studentPathPatch('sec-1', {
    languageTrack: 'arabic', system: 'general', generalStream: 'science', secondLanguage: 'french', religiousEducation: undefined
  });
  assert.deepEqual(change, {
    curriculumStageId: 'sec-1', academicYear: '1st Secondary', academicYearAr: 'الصف الأول الثانوي',
    academicPath: { system: 'general', languageTrack: 'arabic', secondLanguage: 'french' }
  });
});

test('Baccalaureate non-literature paths do not carry a second language', () => {
  const draft = { languageTrack: 'arabic', system: 'baccalaureate', bacTrack: 'medicine-life', bacSpecialization: 'math', secondLanguage: 'french' } as const;
  assert.equal(cleanNextPath('sec-2', draft).secondLanguage, undefined);
  assert.ok(studentPathPatch('sec-2', draft));
  assert.equal(studentPathPatch('sec-2', { ...draft, bacSpecialization: 'not-a-choice' }), null);
});

test('invalid preview query values never become selections', () => {
  const path = previewPath(new URLSearchParams('stage=invalid&system=invalid&religion=invalid'));
  assert.equal(path.stageId, 'sec-3');
  assert.equal(path.draft.system, 'general');
  assert.equal(path.draft.religiousEducation, undefined);
});

test('طالب «لغات» ما يقدرش يحفظ مساره من غير لغة الدراسة', () => {
  const draft = { languageTrack: 'languages', system: 'general', generalStream: 'science', secondLanguage: 'english' } as const;
  assert.equal(studentPathPatch('sec-2', draft), null);
  assert.ok(studentPathPatch('sec-2', { ...draft, studyLanguage: 'french' }));

  // قيمة مش من الخيارين بتتشال
  const cleaned = cleanNextPath('sec-2', { ...draft, studyLanguage: 'german' } as never);
  assert.equal(cleaned.studyLanguage, undefined);

  // طالب «عربي» مش بيتسأل، والحقل بيتشال منه
  const arabic = cleanNextPath('sec-2', {
    languageTrack: 'arabic', system: 'general', generalStream: 'science', secondLanguage: 'english', studyLanguage: 'french'
  } as never);
  assert.equal(arabic.studyLanguage, undefined);
});
