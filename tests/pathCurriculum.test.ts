import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPathCurriculum } from '../src/data/pathCurriculum.ts';

const ids = (c: ReturnType<typeof buildPathCurriculum>) => c!.subjects.map(s => s.id);

test('sec-3 general streams follow the published subject lists', () => {
  const sci = buildPathCurriculum({ stageId: 'sec-3', path: { languageTrack: 'arabic', system: 'general', generalStream: 'science' } });
  assert.deepEqual(ids(sci), ['arabic', 'english', 'biology', 'chemistry', 'physics', 'geology']);
  const math = buildPathCurriculum({ stageId: 'sec-3', path: { languageTrack: 'arabic', system: 'general', generalStream: 'science-math' } });
  assert.deepEqual(ids(math), ['arabic', 'english', 'math', 'chemistry', 'physics']);
  const lit = buildPathCurriculum({ stageId: 'sec-3', path: { languageTrack: 'arabic', system: 'general', generalStream: 'literary' } });
  assert.deepEqual(ids(lit), ['arabic', 'english', 'history', 'geography', 'statistics', 'psychology']);
});

test('sec-2 general: science vs literary', () => {
  const sci = buildPathCurriculum({ stageId: 'sec-2', path: { languageTrack: 'arabic', system: 'general', generalStream: 'science' } });
  assert.deepEqual(ids(sci), ['arabic', 'english', 'math', 'biology', 'chemistry', 'physics']);
  const lit = buildPathCurriculum({ stageId: 'sec-2', path: { languageTrack: 'arabic', system: 'general', generalStream: 'literary' } });
  assert.deepEqual(ids(lit), ['arabic', 'english', 'history', 'geography', 'psychology', 'math']);
});

test('baccalaureate year 1: core + chosen specialization', () => {
  const med = buildPathCurriculum({ stageId: 'sec-2', path: { languageTrack: 'arabic', system: 'baccalaureate', bacTrack: 'medicine-life', bacSpecialization: 'physics' } });
  assert.deepEqual(ids(med), ['arabic', 'history', 'english', 'physics']);
  const eng = buildPathCurriculum({ stageId: 'sec-2', path: { languageTrack: 'arabic', system: 'baccalaureate', bacTrack: 'engineering-computer', bacSpecialization: 'programming' } });
  assert.ok(ids(eng).includes('programming') && !ids(eng).includes('chemistry'));
});

test('second language subject is added for school stages, named in its language', () => {
  const c = buildPathCurriculum({ stageId: 'prep-2', path: { languageTrack: 'arabic', system: 'general', secondLanguage: 'german' } });
  const sl = c!.subjects.find(s => s.id === 'second-language')!;
  assert.equal(sl.nameAr, 'اللغة الألمانية');
  const uni = buildPathCurriculum({ stageId: 'university', path: { languageTrack: 'arabic', system: 'general' } });
  assert.ok(!ids(uni).includes('second-language'));
});

test('languages track: science subjects are written in English', () => {
  const c = buildPathCurriculum({ stageId: 'sec-3', path: { languageTrack: 'languages', system: 'general', generalStream: 'science', secondLanguage: 'french' } })!;
  const phys = c.subjects.find(s => s.id === 'physics')!;
  assert.equal(phys.nameAr, 'Physics');
  assert.ok(phys.chapters.every(ch => ch.titleAr === ch.titleEn));
  const arabic = c.subjects.find(s => s.id === 'arabic')!;
  assert.equal(arabic.nameAr, 'اللغة العربية');
  const prep = buildPathCurriculum({ stageId: 'prep-1', path: { languageTrack: 'languages', system: 'general', secondLanguage: 'french' } })!;
  assert.equal(prep.subjects.find(s => s.id === 'math')!.nameAr, 'Math');
  assert.equal(prep.subjects.find(s => s.id === 'social')!.nameAr, 'الدراسات الاجتماعية');
});

test('arabic track keeps Arabic names', () => {
  const c = buildPathCurriculum({ stageId: 'prep-1', path: { languageTrack: 'arabic', system: 'general', secondLanguage: 'french' } })!;
  assert.equal(c.subjects.find(s => s.id === 'math')!.nameAr, 'الرياضيات');
});

test('prep-3 term 1 is verified from the ministry books TOCs', async () => {
  const { buildPathCurriculum } = await import('../src/data/pathCurriculum.ts');
  const c = buildPathCurriculum({ stageId: 'prep-3' });
  assert.ok(c);
  assert.equal(c!.subjects.length, 5);
  assert.ok(c!.subjects.every(s => s.verified));
  const science = c!.subjects.find(s => s.id === 'science')!;
  assert.deepEqual(science.chapters.map(x => x.lessons), [3, 3, 2, 2]);
  const social = c!.subjects.find(s => s.id === 'social')!;
  assert.equal(social.chapters.length, 4);
});

test('math/science: Arabic track in Arabic, languages track in English (any stage)', () => {
  for (const stageId of ['prep-1', 'prep-3']) {
    const ar = buildPathCurriculum({ stageId, path: { languageTrack: 'arabic' } })!;
    const en = buildPathCurriculum({ stageId, path: { languageTrack: 'languages' } })!;
    for (const id of ['math', 'science']) {
      const a = ar.subjects.find(s => s.id === id)!;
      const e = en.subjects.find(s => s.id === id)!;
      assert.match(a.nameAr, /[؀-ۿ]/);
      assert.ok(a.chapters.every(c => /[؀-ۿ]/.test(c.titleAr)), `${stageId}/${id} Arabic titles`);
      assert.ok(!/[؀-ۿ]/.test(e.nameAr));
      assert.ok(e.chapters.every(c => !/[؀-ۿ]/.test(c.titleAr)), `${stageId}/${id} English titles`);
    }
  }
});

test('prep-1 term 1 verified subjects', () => {
  const c = buildPathCurriculum({ stageId: 'prep-1' })!;
  const v = c.subjects.filter(s => s.verified).map(s => s.id);
  assert.deepEqual(v, ['arabic', 'english', 'math', 'science', 'social']);
});

test('ministry xlsx: prep-3 science has real lessons with printed pages', () => {
  const c = buildPathCurriculum({ stageId: 'prep-3', path: { system: 'general', languageTrack: 'arabic' } })!;
  const sci = c.subjects.find(s => s.id === 'science')!;
  assert.equal(sci.chapters.length, 4);
  assert.equal(sci.chapters.reduce((a, x) => a + x.lessons, 0), 10);
  const withList = sci.chapters.filter(x => x.lessonList && x.lessonList.length);
  assert.ok(withList.length > 0);
  assert.ok(withList.every(x => x.lessonList!.every(l => l.title.length > 0 && (l.page === undefined || l.page > 0))));
});

test('ministry xlsx: units without lessons are flagged as estimated', () => {
  const c = buildPathCurriculum({ stageId: 'prep-1', path: { system: 'general', languageTrack: 'arabic' } })!;
  const en = c.subjects.find(s => s.id === 'english')!;
  assert.equal(en.chapters.length, 6);
  assert.ok(en.chapters.every(x => x.lessonsEstimated && x.lessons >= 1));
});

test('ministry xlsx: sec-1 uses Integrated Science instead of physics/chemistry/biology', () => {
  const c = buildPathCurriculum({ stageId: 'sec-1', path: { system: 'general', languageTrack: 'arabic' } })!;
  const ids = c.subjects.map(s => s.id);
  assert.ok(ids.includes('integrated-science'));
  assert.ok(!ids.includes('physics') && !ids.includes('chemistry') && !ids.includes('biology'));
});

test('azhar path is untouched by ministry data', () => {
  const c = buildPathCurriculum({ stageId: 'prep-3', path: { system: 'azhar', languageTrack: 'arabic' } })!;
  assert.ok(c.subjects.every(s => !s.chapters.some(ch => ch.lessonList)));
});
