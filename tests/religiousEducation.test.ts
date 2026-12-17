import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  asksReligiousEducation,
  filterBanksByReligion,
  finalizePath,
  pathLabelForReport,
  sanitizePath
} from '../src/data/academicPath.ts';
import { buildPathCurriculum } from '../src/data/pathCurriculum.ts';

const bank = (bookKey: string) => ({ bookKey });

test('التربية الدينية اختيارية: التسجيل بيكمل من غيرها', () => {
  assert.equal(asksReligiousEducation('prep-2'), true);
  assert.equal(asksReligiousEducation('university'), false);
  // مفيش سؤال إلزامي جديد: المسار بيتحفظ زي الأول من غير اختيار الدين
  assert.deepEqual(finalizePath('prep-2', { languageTrack: 'arabic', system: 'general', secondLanguage: 'french' }), {
    languageTrack: 'arabic',
    system: 'general',
    secondLanguage: 'french'
  });
  assert.equal(
    finalizePath('prep-2', { languageTrack: 'arabic', system: 'general', secondLanguage: 'french', religiousEducation: 'christian' })
      ?.religiousEducation,
    'christian'
  );
});

test('التربية الدينية بتتشال لو مش منطقية للمرحلة أو القيمة غلط', () => {
  assert.equal(sanitizePath('prep-2', { religiousEducation: 'christian' }).religiousEducation, 'christian');
  assert.equal(sanitizePath('prep-2', { religiousEducation: 'buddhist' as never }).religiousEducation, undefined);
  assert.equal(sanitizePath('university', { religiousEducation: 'christian' }).religiousEducation, undefined);
});

test('البنوك: المسلم بيشوف الإسلامية بس، والمسيحي المسيحية بس، ومن غير اختيار الاتنين', () => {
  const banks = [
    bank('g|prep-2|religion-islamic|any'),
    bank('g|prep-2|religion-christian|any'),
    bank('g|prep-2|math|ar')
  ];
  assert.deepEqual(filterBanksByReligion(banks, 'islamic').map(b => b.bookKey), [
    'g|prep-2|religion-islamic|any',
    'g|prep-2|math|ar'
  ]);
  assert.deepEqual(filterBanksByReligion(banks, 'christian').map(b => b.bookKey), [
    'g|prep-2|religion-christian|any',
    'g|prep-2|math|ar'
  ]);
  assert.equal(filterBanksByReligion(banks, null).length, 3);
  assert.equal(filterBanksByReligion(banks, undefined).length, 3);
});

test('منهج المرحلة: مادة التربية الدينية بتتفلتر على الاختيار', () => {
  const base = { system: 'general', languageTrack: 'arabic' } as const;
  const none = buildPathCurriculum({ stageId: 'prep-2', path: { ...base } })!;
  const ids = none.subjects.map(s => s.id);
  assert.ok(ids.includes('religion-islamic') && ids.includes('religion-christian'));

  const islamic = buildPathCurriculum({ stageId: 'prep-2', path: { ...base, religiousEducation: 'islamic' } })!;
  assert.ok(islamic.subjects.some(s => s.id === 'religion-islamic'));
  assert.ok(!islamic.subjects.some(s => s.id === 'religion-christian'));

  const christian = buildPathCurriculum({ stageId: 'prep-2', path: { ...base, religiousEducation: 'christian' } })!;
  assert.ok(christian.subjects.some(s => s.id === 'religion-christian'));
  assert.ok(!christian.subjects.some(s => s.id === 'religion-islamic'));
});

test('نص المسار للإشعارات مش بيطلّع التربية الدينية', () => {
  const label = pathLabelForReport({ languageTrack: 'arabic', system: 'general', religiousEducation: 'christian' });
  assert.equal(label, 'languageTrack=arabic | system=general');
  assert.ok(!label.includes('religiousEducation'));
});
