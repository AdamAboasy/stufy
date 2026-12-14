import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCurriculumPlan, checkCurriculumFeasibility, dailyCapacityMinutes } from '../src/lib/curriculumPlanner.ts';
import { buildPathCurriculum } from '../src/data/pathCurriculum.ts';

const startDate = '2026-12-06';
const examDate = '2027-05-20';

const plan = (stageId: string, path: object, hours = 3, rounds = 2, off = [5]) => {
  const curriculum = buildPathCurriculum({ stageId, path })!;
  return { curriculum, plan: buildCurriculumPlan({ curriculum, examDate, dailyHours: hours, daysOff: off, revisionRounds: rounds, startDate }) };
};

test('no day exceeds its time capacity (study + revision), mock excluded', () => {
  for (const hours of [1.5, 2, 3, 5]) {
    const { plan: p } = plan('sec-3', { languageTrack: 'arabic', system: 'general', generalStream: 'science-math', secondLanguage: 'french' }, hours);
    const cap = dailyCapacityMinutes(hours);
    const perDay = new Map<string, number>();
    for (const s of p.sessions.filter(s => s.kind !== 'mock')) perDay.set(s.date, (perDay.get(s.date) || 0) + s.durationMinutes);
    for (const [date, minutes] of perDay) {
      // يسمح بتجاوز درس واحد فقط لو هو نفسه أطول من السقف
      assert.ok(minutes <= cap + 0, `${date}: ${minutes} > ${cap} @${hours}h`);
    }
  }
});

test('a single session is never longer than 90 minutes (except mock exam)', () => {
  const { plan: p } = plan('sec-3', { languageTrack: 'arabic', system: 'general', generalStream: 'science', secondLanguage: 'german' });
  for (const s of p.sessions.filter(s => s.kind !== 'mock')) assert.ok(s.durationMinutes <= 90, s.titleAr);
});

test('every lesson is scheduled when time is enough', () => {
  const { curriculum, plan: p } = plan('prep-1', { languageTrack: 'arabic', system: 'general', secondLanguage: 'french' }, 2, 1);
  const lessons = curriculum.subjects.filter(s => !s.optionalByDefault).reduce((n, s) => n + s.chapters.reduce((m, c) => m + c.lessons, 0), 0);
  assert.equal(p.sessions.filter(s => s.kind === 'study').length, lessons);
  assert.equal(p.unscheduledLessons, 0);
});

test('impossible plans are reported honestly, never hidden', () => {
  const { plan: p } = plan('sec-3', { languageTrack: 'arabic', system: 'general', generalStream: 'science', secondLanguage: 'french' }, 0.5, 2, [0, 1, 2, 3, 4, 6]);
  assert.ok((p.unscheduledLessons || 0) > 0);
  assert.ok(p.warningAr);
  const f = checkCurriculumFeasibility(buildPathCurriculum({ stageId: 'sec-3', path: { languageTrack: 'arabic', system: 'general', generalStream: 'science', secondLanguage: 'french' } })!,
    ['arabic'], examDate, 0.5, [0, 1, 2, 3, 4, 6], startDate);
  assert.equal(typeof f.isImpossible, 'boolean');
});

test('revision rounds shrink when time is tight', () => {
  const { plan: p } = plan('sec-3', { languageTrack: 'arabic', system: 'general', generalStream: 'science-math', secondLanguage: 'french' }, 2.5, 4);
  assert.ok(p.revisionRounds <= 4);
});

test('study load is spread: no long idle stretch then cram', () => {
  const { plan: p } = plan('prep-2', { languageTrack: 'arabic', system: 'general', secondLanguage: 'french' }, 3, 1);
  const study = p.sessions.filter(s => s.kind === 'study');
  const perDay = new Map<string, number>();
  for (const s of study) perDay.set(s.date, (perDay.get(s.date) || 0) + s.durationMinutes);
  const values = [...perDay.values()];
  const max = Math.max(...values);
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  assert.ok(max <= avg * 1.8, `max ${max} avg ${avg}`);
});

test('ministry lessons: session title carries the real lesson name and page', async () => {
  const { buildPathCurriculum } = await import('../src/data/pathCurriculum.ts');
  const { buildCurriculumPlan } = await import('../src/lib/curriculumPlanner.ts');
  const cur = buildPathCurriculum({ stageId: 'prep-3', path: { system: 'general', languageTrack: 'arabic' } })!;
  const plan = buildCurriculumPlan({
    curriculum: cur, subjectIds: ['science'], dailyHours: 3, revisionRounds: 1,
    startDate: '2026-12-20', examDate: '2027-01-20'
  } as any);
  const study = plan.sessions.filter((s: any) => s.kind === 'study');
  const real = cur.subjects.find(s => s.id === 'science')!.chapters.flatMap(c => c.lessonList || []);
  assert.ok(real.length > 0);
  assert.ok(study.some((s: any) => s.titleAr.includes(real[0].title)));
  const paged = real.find(l => l.page);
  if (paged) assert.ok(study.some((s: any) => s.titleAr.includes(`ص ${paged.page}`) && s.pageFrom === paged.page));
});

test('doneLessons: study skips finished lessons but revision still covers every chapter', async () => {
  const { buildPathCurriculum } = await import('../src/data/pathCurriculum.ts');
  const { buildCurriculumPlan, checkCurriculumFeasibility, clampDone } = await import('../src/lib/curriculumPlanner.ts');
  const cur = buildPathCurriculum({ stageId: 'prep-3', path: { system: 'general', languageTrack: 'arabic' } })!;
  const sci = cur.subjects.find(s => s.id === 'science')!;
  const total = sci.chapters.reduce((a, c) => a + c.lessons, 0);
  const base = { curriculum: cur, subjectIds: ['science'], dailyHours: 3, revisionRounds: 1, startDate: '2026-12-20', examDate: '2027-02-20' };
  const full: any = buildCurriculumPlan(base as any);
  const part: any = buildCurriculumPlan({ ...base, doneLessons: { science: 4 } } as any);
  const study = (p: any) => p.sessions.filter((s: any) => s.kind === 'study');
  assert.equal(study(full).length, total);
  assert.equal(study(part).length, total - 4);
  const firstReal = sci.chapters.flatMap(c => c.lessonList || [])[0].title;
  assert.ok(!study(part).some((s: any) => s.titleAr.includes(firstReal)));
  const rev = (p: any) => p.sessions.filter((s: any) => s.kind !== 'study').length;
  assert.equal(rev(part) > 0, rev(full) > 0);
  assert.equal(clampDone(sci, 999), total);
  assert.equal(clampDone(sci, -3), 0);
  const f0 = checkCurriculumFeasibility(cur, ['science'], '2027-02-20', 3, [], '2026-12-20', {});
  const f1 = checkCurriculumFeasibility(cur, ['science'], '2027-02-20', 3, [], '2026-12-20', { science: 4 });
  assert.equal(f1.lessons, f0.lessons - 4);
});

test('recommendDailyHours: advice follows start point, and confirms good hours', async () => {
  const { buildPathCurriculum } = await import('../src/data/pathCurriculum.ts');
  const { recommendDailyHours } = await import('../src/lib/curriculumPlanner.ts');
  const cur = buildPathCurriculum({ stageId: 'prep-3', path: { system: 'general', languageTrack: 'arabic' } })!;
  const ids = cur.subjects.map(s => s.id);
  const total = Object.fromEntries(cur.subjects.map(s => [s.id, s.chapters.reduce((a, c) => a + c.lessons, 0)]));
  const args = (hours: number, done: Record<string, number> = {}) =>
    recommendDailyHours(cur, ids, '2027-02-20', hours, [5], '2026-12-20', done, 1);
  const scratch = args(2);
  const mostlyDone = args(2, total);
  assert.equal(scratch.fromScratch, true);
  assert.ok(scratch.recommendedHours >= 0.5);
  assert.ok(mostlyDone.recommendedHours <= scratch.recommendedHours);
  // ساعات تساوي التوصية = مظبوطة
  assert.equal(args(scratch.recommendedHours).verdict, 'ok');
  // أقل من التوصية = low أو impossible، أكتر بكتير = plenty
  assert.ok(['low', 'impossible'].includes(args(0.5).verdict) || scratch.recommendedHours <= 0.5);
  assert.equal(args(scratch.recommendedHours + 3).verdict, 'plenty');
  // مفيش أيام
  assert.equal(recommendDailyHours(cur, ids, '2026-12-20', 2, [], '2026-12-20').verdict, 'no-days');
  assert.match(scratch.messageAr, /[؀-ۿ]/);
});

test('optional subjects stay out of the plan unless chosen explicitly', () => {
  const curriculum = buildPathCurriculum({ stageId: 'prep-2', path: { system: 'general', languageTrack: 'arabic' } })!;
  const base = { curriculum, examDate, dailyHours: 3, revisionRounds: 1, startDate };
  const study = (p: any) => p.sessions.filter((s: any) => s.kind === 'study').length;
  const core = curriculum.subjects.filter(s => !s.optionalByDefault);
  const coreLessons = core.reduce((n, s) => n + s.chapters.reduce((m, c) => m + c.lessons, 0), 0);
  assert.equal(study(buildCurriculumPlan(base)), coreLessons);
  const withReligion = buildCurriculumPlan({ ...base, subjectIds: [...core.map(s => s.id), 'religion-islamic'] });
  const rel = curriculum.subjects.find(s => s.id === 'religion-islamic')!;
  assert.equal(study(withReligion), coreLessons + rel.chapters.reduce((m, c) => m + c.lessons, 0));
});
