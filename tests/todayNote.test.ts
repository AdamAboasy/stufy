import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTodayNote } from '../src/lib/todayNote.ts';
import { buildPathCurriculum } from '../src/data/pathCurriculum.ts';
import { buildCurriculumPlan } from '../src/lib/curriculumPlanner.ts';

const curriculum = buildPathCurriculum({ stageId: 'sec-3', path: { languageTrack: 'arabic', system: 'general', generalStream: 'science-math', secondLanguage: 'french' } })!;
const subjectIds = curriculum.subjects.map(s => s.id);

const studentWith = (examDate: string, dailyHours: number) => ({
  studyProfile: {
    stageId: 'sec-3', academicYear: '3rd Secondary', academicYearAr: 'الثالث الثانوي',
    dailyHours, daysOff: [5], revisionRounds: 1, examDate, subjectIds, routineNotes: '', updatedAt: '2026-12-01T00:00:00.000Z'
  },
  preferredDailyHours: dailyHours
}) as never;

const planWith = (examDate: string, dailyHours: number) =>
  buildCurriculumPlan({ curriculum, examDate, dailyHours, daysOff: [5], revisionRounds: 1, startDate: '2026-12-06' });

test('a comfortable plan gets a calm sentence with no warning tone', () => {
  const examDate = '2027-05-20';
  const plan = planWith(examDate, 3);
  const note = buildTodayNote({ curriculum, student: studentWith(examDate, 3), plan, isArabic: true })!;
  assert.equal(note.tone, 'ok');
  assert.equal(note.suggestedHours, null);
  assert.match(note.sentence, /الوقت مريح/);
  assert.doesNotMatch(note.sentence, /مش كافي/);
});

test('an exam that is too close makes the note warn, with a concrete number', () => {
  const examDate = '2026-12-20';
  const plan = planWith(examDate, 1);
  const note = buildTodayNote({ curriculum, student: studentWith(examDate, 1), plan, isArabic: true })!;
  assert.notEqual(note.tone, 'ok');
  assert.match(note.sentence, /مش كافي|مضغوط/);
  if (note.tone === 'bad') assert.ok(note.suggestedHours === null || note.suggestedHours > 1);
});

test('unplaced lessons are a precise count, not a vague phrase', () => {
  const examDate = '2026-12-20';
  const plan = planWith(examDate, 1);
  const note = buildTodayNote({ curriculum, student: studentWith(examDate, 1), plan, isArabic: true })!;
  assert.equal(typeof note.unplaced, 'number');
  if (plan.unscheduledLessons && plan.unscheduledLessons > 0) {
    assert.equal(note.unplaced, plan.unscheduledLessons);
    assert.equal(note.tone, 'bad');
  }
});

test('no study profile means no note at all, never a guessed one', () => {
  const plan = planWith('2027-05-20', 3);
  const note = buildTodayNote({ curriculum, student: { preferredDailyHours: 3 } as never, plan, isArabic: true });
  assert.equal(note, null);
});

test('the English sentence says the same thing as the Arabic one', () => {
  const examDate = '2027-05-20';
  const plan = planWith(examDate, 3);
  const ar = buildTodayNote({ curriculum, student: studentWith(examDate, 3), plan, isArabic: true })!;
  const en = buildTodayNote({ curriculum, student: studentWith(examDate, 3), plan, isArabic: false })!;
  assert.equal(ar.tone, en.tone);
  assert.match(en.sentence, /Comfortable/);
});
