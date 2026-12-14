import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPathCurriculum } from '../src/data/pathCurriculum.ts';
import { EXTRA_SUBJECTS } from '../src/data/ministryCurriculum.ts';

const EXTRA = new Set(EXTRA_SUBJECTS.map(x => x.id));
/** المواد الأساسية فقط (من غير المواد الإضافية/الاختيارية) */
const ids = (c: ReturnType<typeof buildPathCurriculum>) => c!.subjects.map(s => s.id).filter(id => !EXTRA.has(id));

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
  const core = c!.subjects.filter(s => !EXTRA.has(s.id));
  assert.equal(core.length, 5);
  assert.ok(core.every(s => s.verified));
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
  const v = c.subjects.filter(s => s.verified && !EXTRA.has(s.id)).map(s => s.id);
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

test('azhar path does not get the general-system books for civil subjects', () => {
  const c = buildPathCurriculum({ stageId: 'prep-3', path: { system: 'azhar', languageTrack: 'arabic' } })!;
  for (const id of ['math', 'science', 'english', 'social']) {
    const s = c.subjects.find(x => x.id === id)!;
    assert.ok(!s.chapters.some(ch => ch.lessonList), id);
  }
});

test('azhar: prep-3 uses Azhar Arabic + religious books, fiqh follows the chosen madhhab', () => {
  const c = buildPathCurriculum({ stageId: 'prep-3', path: { system: 'azhar', languageTrack: 'arabic', fiqhMadhhab: 'shafii' } })!;
  const ids = c.subjects.map(s => s.id);
  for (const id of ['arabic', 'usul-din', 'tawhid-tafsir', 'hadith-sira', 'fiqh']) assert.ok(ids.includes(id), id);
  assert.equal(c.subjects.find(s => s.id === 'fiqh')!.nameAr, 'الفقه شافعي');
  const arabic = c.subjects.find(s => s.id === 'arabic')!;
  assert.ok(arabic.verified && arabic.chapters.every(ch => ch.lessonList && ch.lessonList.length > 0));
  // المواد المدنية بتفضل
  assert.ok(ids.includes('math') && ids.includes('science'));
});

test('azhar: no madhhab chosen means no fiqh subject (never guessed)', () => {
  const c = buildPathCurriculum({ stageId: 'sec-1', path: { system: 'azhar', languageTrack: 'arabic' } })!;
  assert.ok(!c.subjects.some(s => s.id === 'fiqh'));
  assert.ok(c.subjects.some(s => s.id === 'balagha') && c.subjects.some(s => s.id === 'tawhid'));
});

test('azhar: sec-2 replaces generic Arabic with language sciences; lessons carry page ranges in order', () => {
  const c = buildPathCurriculum({ stageId: 'sec-2', path: { system: 'azhar', languageTrack: 'arabic', fiqhMadhhab: 'hanafi' } })!;
  const ids = c.subjects.map(s => s.id);
  assert.ok(!ids.includes('arabic'));
  for (const id of ['balagha', 'nahw', 'sarf', 'mantiq', 'arud']) assert.ok(ids.includes(id), id);
  for (const s of c.subjects.filter(x => x.chapters.some(ch => ch.lessonList))) {
    const pages = s.chapters.flatMap(ch => ch.lessonList || []).map(l => l.page).filter((p): p is number => !!p);
    assert.deepEqual(pages, [...pages].sort((a, b) => a - b), `${s.id} pages ascending`);
  }
});

test('azhar: other systems never get religious subjects', () => {
  const c = buildPathCurriculum({ stageId: 'sec-1', path: { system: 'general', languageTrack: 'arabic', fiqhMadhhab: 'hanafi' } })!;
  assert.ok(!c.subjects.some(s => s.id === 'fiqh' || s.id === 'tawhid'));
});

test('extra ministry subjects: added as optional where a book exists, never for Azhar', () => {
  const prep = buildPathCurriculum({ stageId: 'prep-2', path: { system: 'general', languageTrack: 'arabic' } })!;
  const ids = prep.subjects.map(s => s.id);
  for (const id of ['religion-islamic', 'religion-christian', 'ict', 'library', 'industry-skills', 'agri-skills']) assert.ok(ids.includes(id), id);
  const rel = prep.subjects.find(s => s.id === 'religion-islamic')!;
  assert.ok(rel.optionalByDefault && rel.verified && rel.chapters.length > 0);
  // المواد الأساسية مش اختيارية
  assert.ok(!prep.subjects.find(s => s.id === 'math')!.optionalByDefault);

  const sec1 = buildPathCurriculum({ stageId: 'sec-1', path: { system: 'general', languageTrack: 'arabic' } })!;
  assert.ok(!sec1.subjects.find(s => s.id === 'arabic-grammar')!.optionalByDefault);
  assert.ok(sec1.subjects.some(s => s.id === 'philosophy'));
  const sec2 = buildPathCurriculum({ stageId: 'sec-2', path: { system: 'general', languageTrack: 'arabic', generalStream: 'science' } })!;
  assert.ok(sec2.subjects.some(s => s.id === 'arabic-grammar') && sec2.subjects.some(s => s.id === 'citizenship'));
  const bac = buildPathCurriculum({ stageId: 'sec-2', path: { system: 'baccalaureate', languageTrack: 'arabic', bacTrack: 'medicine' } as any })!;
  assert.ok(bac.subjects.some(s => s.id === 'financial-literacy'));

  const az = buildPathCurriculum({ stageId: 'prep-2', path: { system: 'azhar', languageTrack: 'arabic' } })!;
  assert.ok(!az.subjects.some(s => s.id === 'religion-islamic' || s.id === 'ict'));
});

test('extra subjects: language track gets the English ICT book', () => {
  const c = buildPathCurriculum({ stageId: 'prep-3', path: { system: 'general', languageTrack: 'languages' } })!;
  const ict = c.subjects.find(s => s.id === 'ict')!;
  const a = buildPathCurriculum({ stageId: 'prep-3', path: { system: 'general', languageTrack: 'arabic' } })!.subjects.find(s => s.id === 'ict')!;
  assert.notDeepEqual(ict.chapters.map(x => x.titleAr), a.chapters.map(x => x.titleAr));
});
