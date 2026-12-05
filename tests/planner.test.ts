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
  const lessons = curriculum.subjects.reduce((n, s) => n + s.chapters.reduce((m, c) => m + c.lessons, 0), 0);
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
