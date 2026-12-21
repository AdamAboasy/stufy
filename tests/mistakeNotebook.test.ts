import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_MISTAKES,
  activeMistakes,
  groupMistakesByLesson,
  markMistakeOutcome,
  mistakeCountsBySubject,
  mistakeDueState,
  notebookViewForAudience,
  recordQuizMistakes,
  sanitizeMistakes,
  type QuizQuestionOutcome
} from '../src/lib/mistakeNotebook.ts';
import type { MistakeEntry } from '../src/types/index.ts';

const NOW = new Date('2026-12-21T10:00:00.000Z'); // 12:00 Cairo
const TODAY = '2026-12-21';

const outcome = (id: string, correct: boolean, extra: Partial<QuizQuestionOutcome> = {}): QuizQuestionOutcome => ({
  questionId: id,
  prompt: `سؤال ${id}`,
  format: 'mcq',
  options: ['أ', 'ب', 'ج'],
  answer: 'ب',
  correct,
  ...extra
});

const record = (
  previous: MistakeEntry[] | undefined,
  outcomes: QuizQuestionOutcome[],
  now: Date = NOW,
  lessonId = 'g|sec-3|physics|ar|1'
) =>
  recordQuizMistakes(
    previous,
    { lessonId, lessonTitle: 'الحركة', subject: 'physics', outcomes },
    now
  );

test('collect: wrong answers land in the notebook, correct ones do not', () => {
  const list = record(undefined, [outcome('q1', false), outcome('q2', true), outcome('q3', false)]);
  assert.deepEqual(list.map(e => e.questionId).sort(), ['q1', 'q3']);
  const q1 = list.find(e => e.questionId === 'q1')!;
  assert.equal(q1.attempts, 1);
  assert.equal(q1.lessonTitle, 'الحركة');
  assert.equal(q1.subject, 'physics');
  assert.equal(q1.dueOn, '2026-12-24'); // +3 days
  assert.equal(q1.masteredAt, undefined);
  assert.ok(!('masteredAt' in q1), 'absent key, never undefined');
  // all correct from scratch: empty notebook, field stays absent upstream
  assert.deepEqual(record(undefined, [outcome('q9', true)]), []);
});

test('dedupe: missing the same question again bumps attempts and pushes due to +7', () => {
  const first = record(undefined, [outcome('q1', false)]);
  const again = record(first, [outcome('q1', false)], new Date('2026-12-24T10:00:00.000Z'));
  assert.equal(again.length, 1);
  assert.equal(again[0].attempts, 2);
  assert.equal(again[0].firstWrongAt, first[0].firstWrongAt);
  assert.equal(again[0].dueOn, '2026-12-31'); // +7 from the second miss
  // third miss stays on the +7 step
  const third = record(again, [outcome('q1', false)], new Date('2026-12-31T10:00:00.000Z'));
  assert.equal(third[0].attempts, 3);
  assert.equal(third[0].dueOn, '2027-01-07');
});

test('mastery: answering right later archives the entry out of the active list', () => {
  const list = record(undefined, [outcome('q1', false), outcome('q2', false)]);
  const mastered = record(list, [outcome('q1', true)], new Date('2026-12-24T10:00:00.000Z'));
  assert.equal(mastered.length, 2, 'archived, not deleted');
  assert.ok(mastered.find(e => e.questionId === 'q1')!.masteredAt);
  assert.deepEqual(activeMistakes(mastered, '2026-12-24').map(e => e.questionId), ['q2']);
  // missing it again after mastery restarts attempts and clears mastery
  const back = record(mastered, [outcome('q1', false)], new Date('2027-01-05T10:00:00.000Z'));
  const q1 = back.find(e => e.questionId === 'q1')!;
  assert.equal(q1.attempts, 1);
  assert.ok(!('masteredAt' in q1));
  assert.equal(q1.dueOn, '2027-01-08');
});

test('notebook retry: markMistakeOutcome masters on correct, reschedules on wrong', () => {
  const list = record(undefined, [outcome('q1', false), outcome('q2', false)]);
  const wrong = markMistakeOutcome(list, 'q1', false, new Date('2026-12-24T10:00:00.000Z'));
  assert.equal(wrong.find(e => e.questionId === 'q1')!.attempts, 2);
  assert.equal(wrong.find(e => e.questionId === 'q1')!.dueOn, '2026-12-31');
  const right = markMistakeOutcome(wrong, 'q1', true, new Date('2026-12-31T10:00:00.000Z'));
  assert.ok(right.find(e => e.questionId === 'q1')!.masteredAt);
  // unknown or already-mastered ids change nothing
  assert.deepEqual(markMistakeOutcome(right, 'nope', true), right);
  assert.deepEqual(markMistakeOutcome(right, 'q1', false), right);
});

test('due dates: due on the day itself, upcoming before, mastered never due', () => {
  const list = record(undefined, [outcome('q1', false)]);
  assert.equal(mistakeDueState(list[0], '2026-12-23'), 'upcoming');
  assert.equal(mistakeDueState(list[0], '2026-12-24'), 'due');
  assert.equal(mistakeDueState(list[0], '2026-12-30'), 'due');
  const mastered = markMistakeOutcome(list, 'q1', true, NOW);
  assert.equal(mistakeDueState(mastered[0], '2027-01-01'), 'mastered');
  assert.equal(mistakeDueState(list[0], 'not-a-date'), 'upcoming');
});

test('cap: notebook never exceeds 200 and mastered entries leave first', () => {
  const many = Array.from({ length: 260 }, (_, i) => outcome(`q${i}`, false));
  const list = record(undefined, many);
  assert.equal(list.length, MAX_MISTAKES);
  // oldest misses evicted, newest kept
  assert.ok(!list.some(e => e.questionId === 'q0'));
  assert.ok(list.some(e => e.questionId === 'q259'));

  // a mastered entry is evicted before an active one at the cap
  const base = record(undefined, Array.from({ length: MAX_MISTAKES }, (_, i) => outcome(`a${i}`, false)));
  const withMastered = markMistakeOutcome(base, 'a199', true, NOW);
  const grown = record(withMastered, [outcome('new', false)], new Date('2026-12-22T10:00:00.000Z'));
  assert.equal(grown.length, MAX_MISTAKES);
  assert.ok(grown.some(e => e.questionId === 'new'));
  assert.ok(grown.some(e => e.questionId === 'a0'), 'active oldest survives over mastered');
  assert.ok(!grown.some(e => e.questionId === 'a199'), 'mastered evicted first');
});

test('malformed: junk entries drop, duplicates merge, nothing undefined survives', () => {
  const raw = [
    null,
    'junk',
    { questionId: 'x' },
    { questionId: 'q1', lessonId: 'l1', prompt: 'س', answer: 'ب', format: 'mcq', options: ['أ'], attempts: 1 },
    {
      questionId: 'q2', lessonId: 'l1', lessonTitle: 'درس', prompt: 'سؤال', answer: 'ب',
      format: 'mcq', options: ['أ', 'ب'], attempts: 'many', firstWrongAt: 'bad',
      lastWrongAt: '2026-12-20T10:00:00.000Z', dueOn: 'garbage', masteredAt: undefined
    },
    {
      questionId: 'q2', lessonId: 'l1', lessonTitle: 'درس', prompt: 'سؤال', answer: 'ب',
      format: 'mcq', options: ['أ', 'ب'], attempts: 3,
      firstWrongAt: '2026-12-18T10:00:00.000Z', lastWrongAt: '2026-12-20T10:00:00.000Z',
      dueOn: '2026-12-27'
    }
  ];
  const list = sanitizeMistakes(raw);
  assert.equal(list.length, 1);
  assert.equal(list[0].questionId, 'q2');
  assert.equal(list[0].attempts, 3);
  assert.equal(list[0].firstWrongAt, '2026-12-18T10:00:00.000Z');
  assert.ok(!JSON.stringify(list).includes('undefined'));
  assert.deepEqual(sanitizeMistakes(undefined), []);
  assert.deepEqual(sanitizeMistakes('nope'), []);
  // broken outcomes never record
  assert.deepEqual(record(undefined, [outcome('', false), outcome('q5', false, { prompt: ' ' })]), []);
  assert.deepEqual(recordQuizMistakes(undefined, { lessonId: '', lessonTitle: '', outcomes: [outcome('q1', false)] }, NOW), []);
});

test('grouping: active mistakes group by lesson with due counts, due lessons first', () => {
  let list = record(undefined, [outcome('q1', false)]);
  list = recordQuizMistakes(
    list,
    { lessonId: 'g|sec-3|chemistry|ar|2', lessonTitle: 'الاتزان', subject: 'chemistry', outcomes: [outcome('c1', false)] },
    new Date('2026-12-20T10:00:00.000Z')
  );
  const groups = groupMistakesByLesson(list, '2026-12-24');
  assert.equal(groups.length, 2);
  assert.equal(groups[0].lessonTitle, 'الاتزان'); // due 23rd, physics due 24th: both due, title order
  assert.equal(groups.reduce((n, g) => n + g.dueCount, 0), 2);
  const early = groupMistakesByLesson(list, TODAY);
  assert.equal(early.reduce((n, g) => n + g.dueCount, 0), 0);
});

test('audience gating: subject counts and attempts follow the guardian rule', () => {
  const list = record(undefined, [outcome('q1', false), outcome('q2', false)]);

  // guardian reporting in plan: student gets questions only, no counts/attempts
  const studentGated = notebookViewForAudience(list, TODAY, 'student', true);
  assert.equal(studentGated.detail, false);
  assert.equal(studentGated.countsBySubject, null);
  assert.equal(studentGated.activeCount, 2);
  const gatedEntry = studentGated.groups[0].entries[0];
  assert.equal(gatedEntry.attempts, undefined);
  assert.equal(gatedEntry.lastWrongAt, undefined);
  assert.ok(gatedEntry.prompt && gatedEntry.answer && gatedEntry.dueOn, 'retry material stays');
  assert.equal(mistakeCountsBySubject(list, TODAY, 'student', true), null);

  // guardian with reporting in plan sees the detail
  const guardian = notebookViewForAudience(list, TODAY, 'guardian', true);
  assert.equal(guardian.detail, true);
  assert.deepEqual(guardian.countsBySubject, [{ subject: 'physics', active: 2, due: 0 }]);
  assert.equal(guardian.groups[0].entries[0].attempts, 1);

  // no guardian reporting in plan: detail belongs to the student
  const student = notebookViewForAudience(list, TODAY, 'student', false);
  assert.equal(student.detail, true);
  assert.deepEqual(student.countsBySubject, [{ subject: 'physics', active: 2, due: 0 }]);
  // and a guardian outside the plan gets nothing detailed
  assert.equal(notebookViewForAudience(list, TODAY, 'guardian', false).countsBySubject, null);

  // no scores or percents anywhere in any view
  for (const view of [studentGated, guardian, student]) {
    const json = JSON.stringify(view);
    assert.ok(!json.includes('percent') && !json.includes('correct') && !json.includes('total'));
  }
});
