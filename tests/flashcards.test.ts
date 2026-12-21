import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_CARD_RETURNS,
  MAX_FLASHCARDS_PER_SESSION,
  answerFlashcard,
  applyFlashcardVerdict,
  buildFlashcardDeck,
  createFlashcardSession,
  currentFlashcardId,
  flashcardProgress
} from '../src/lib/flashcards.ts';
import type { MistakeEntry } from '../src/types/index.ts';

const TODAY = '2026-12-21';
const NOW = new Date('2026-12-21T10:00:00.000Z'); // 12:00 Cairo

const entry = (id: string, extra: Partial<MistakeEntry> = {}): MistakeEntry => ({
  questionId: id,
  lessonId: `lesson-${id}`,
  lessonTitle: `درس ${id}`,
  subject: 'physics',
  prompt: `سؤال ${id}`,
  format: 'mcq',
  options: ['أ', 'ب', 'ج'],
  answer: 'ب',
  attempts: 2,
  firstWrongAt: '2026-12-10T10:00:00.000Z',
  lastWrongAt: '2026-12-18T10:00:00.000Z',
  dueOn: TODAY,
  ...extra
});

const deck = (
  mistakes: MistakeEntry[] | null | undefined,
  extra: Partial<Parameters<typeof buildFlashcardDeck>[1]> = {}
) =>
  buildFlashcardDeck(mistakes, {
    today: TODAY,
    audience: 'student',
    guardianReportingInPlan: false,
    ...extra
  });

test('deck: active mistakes only, due before upcoming, mastered out', () => {
  const built = deck([
    entry('upcoming', { dueOn: '2026-12-28' }),
    entry('due-old', { dueOn: '2026-12-19' }),
    entry('mastered', { masteredAt: '2026-12-20T10:00:00.000Z' }),
    entry('due-today', { dueOn: TODAY }),
    entry('upcoming-soon', { dueOn: '2026-12-22' })
  ]);
  assert.equal(built.activeCount, 4);
  assert.equal(built.dueCount, 2);
  assert.equal(built.upcomingCount, 2);
  assert.deepEqual(
    built.cards.map(c => c.due),
    [true, true, false, false]
  );
  assert.ok(!built.cards.some(c => c.questionId === 'mastered'));
  // question and answer are there for study, with the lesson and date
  const card = built.cards[0];
  assert.ok(card.prompt && card.answer && card.lessonTitle && card.dueOn);
});

test('deck: weak-lesson cards lead their tier only when detail is allowed', () => {
  const mistakes = [
    entry('plain-due'),
    entry('weak-due', { lessonId: 'weak-lesson' }),
    entry('plain-upcoming', { dueOn: '2026-12-28' }),
    entry('weak-upcoming', { lessonId: 'weak-lesson', dueOn: '2026-12-28' })
  ];
  const allowed = deck(mistakes, { weakLessonIds: ['weak-lesson'] });
  assert.deepEqual(
    allowed.cards.map(c => c.questionId),
    ['weak-due', 'plain-due', 'weak-upcoming', 'plain-upcoming']
  );
  assert.equal(allowed.cards[0].fromWeakLesson, true);
  assert.equal(allowed.cards[1].fromWeakLesson, false);
  assert.equal(allowed.cards[0].attempts, 2);

  // guardian reporting in plan: no weak ordering, no weak flag, no
  // attempts, no subject counts, and the cards themselves still studyable
  const gated = deck(mistakes, {
    guardianReportingInPlan: true,
    weakLessonIds: ['weak-lesson']
  });
  assert.equal(gated.detail, false);
  assert.equal(gated.countsBySubject, null);
  for (const card of gated.cards) {
    assert.ok(!('fromWeakLesson' in card), 'weak flag absent, not false');
    assert.ok(!('attempts' in card), 'attempts absent');
    assert.ok(card.prompt && card.answer, 'question and answer still shown');
  }
  assert.deepEqual(
    gated.cards.map(c => c.due),
    [true, true, false, false],
    'due still leads upcoming'
  );
  // same input without weak ids orders identically: weak ids changed nothing
  const noWeak = deck(mistakes, { guardianReportingInPlan: true });
  assert.deepEqual(
    gated.cards.map(c => c.questionId),
    noWeak.cards.map(c => c.questionId)
  );
});

test('deck: subject counts follow the notebook gate', () => {
  const mistakes = [
    entry('a', { subject: 'physics' }),
    entry('b', { subject: 'physics', dueOn: '2026-12-28' }),
    entry('c', { subject: 'chemistry' })
  ];
  const allowed = deck(mistakes);
  assert.deepEqual(allowed.countsBySubject, [
    { subject: 'physics', active: 2, due: 1 },
    { subject: 'chemistry', active: 1, due: 1 }
  ]);
  // the guardian in plan gets the detail, the student in that plan does not
  const guardian = deck(mistakes, { audience: 'guardian', guardianReportingInPlan: true });
  assert.equal(guardian.detail, true);
  assert.ok(guardian.countsBySubject);
  const studentGated = deck(mistakes, { guardianReportingInPlan: true });
  assert.equal(studentGated.countsBySubject, null);
});

test('deck: shuffle is seeded by date, stable within a day, tiers never mix', () => {
  const mistakes = Array.from({ length: 12 }, (_, i) =>
    entry(`q${i}`, { dueOn: i < 6 ? TODAY : '2026-12-28' })
  );
  const first = deck(mistakes).cards.map(c => c.questionId);
  const again = deck(mistakes).cards.map(c => c.questionId);
  assert.deepEqual(first, again, 'same day, same order');
  assert.deepEqual([...first].sort(), mistakes.map(m => m.questionId).sort(), 'nothing lost');
  assert.deepEqual(
    deck(mistakes).cards.map(c => c.due),
    [true, true, true, true, true, true, false, false, false, false, false, false]
  );
  const otherDay = buildFlashcardDeck(mistakes, {
    today: '2026-12-22',
    guardianReportingInPlan: false
  }).cards.map(c => c.questionId);
  assert.notDeepEqual(otherDay, first, 'a new day reshuffles');
});

test('deck: dedupe by question and by prompt text, session cap keeps due first', () => {
  const dupes = deck([
    entry('same'),
    entry('same', { attempts: 5 }),
    entry('other-id', { prompt: 'سؤال same' }),
    entry('blank', { format: 'blank', options: undefined, prompt: 'أكمل: العاصمة ____' })
  ]);
  assert.equal(dupes.activeCount, 2);
  assert.deepEqual(dupes.cards.map(c => c.questionId).sort(), ['blank', 'same']);
  assert.equal(dupes.cards.find(c => c.questionId === 'same')?.attempts, 5);

  const many = Array.from({ length: MAX_FLASHCARDS_PER_SESSION + 10 }, (_, i) =>
    entry(`m${i}`, { dueOn: i < 5 ? TODAY : '2026-12-28' })
  );
  const capped = deck(many);
  assert.equal(capped.cards.length, MAX_FLASHCARDS_PER_SESSION);
  assert.equal(capped.activeCount, MAX_FLASHCARDS_PER_SESSION + 10);
  assert.equal(capped.cards.filter(c => c.due).length, 5, 'every due card survives the cap');
  assert.equal(deck(many, { limit: 3 }).cards.length, 3);
  assert.equal(deck(many, { limit: 9999 }).cards.length, MAX_FLASHCARDS_PER_SESSION);
  assert.equal(deck(many, { limit: Number.NaN }).cards.length, MAX_FLASHCARDS_PER_SESSION);
});

test('deck: malformed input is safe and empty, never invented', () => {
  for (const raw of [null, undefined, [], 'nope', 42, [null, {}, { questionId: 'x' }]]) {
    const built = deck(raw as never);
    assert.deepEqual(built.cards, []);
    assert.equal(built.activeCount, 0);
  }
  const badToday = buildFlashcardDeck([entry('a')], {
    today: 'not-a-date',
    guardianReportingInPlan: false
  });
  assert.equal(badToday.cards.length, 1);
  assert.equal(badToday.cards[0].due, false, 'a broken today never marks cards due');
  const badWeak = deck([entry('a')], { weakLessonIds: 'lesson-a' as never });
  assert.equal(badWeak.cards[0].fromWeakLesson, false);
  const mixedWeak = deck([entry('a')], { weakLessonIds: [null, 7, ' lesson-a '] as never });
  assert.equal(mixedWeak.cards[0].fromWeakLesson, true);
});

test('session: know leaves, learning requeues to the end, progress counts cards', () => {
  let session = createFlashcardSession(deck([entry('a'), entry('b'), entry('c')]).cards);
  assert.equal(session.total, 3);
  const first = currentFlashcardId(session)!;
  session = answerFlashcard(session, first, 'learning');
  assert.notEqual(currentFlashcardId(session), first, 'learning card went to the back');
  assert.deepEqual(flashcardProgress(session), {
    total: 3,
    done: 0,
    remaining: 3,
    known: 0,
    learning: 1,
    finished: false
  });
  // verdicts for a card that is not current change nothing
  assert.equal(answerFlashcard(session, first, 'know'), session);

  while (currentFlashcardId(session)) {
    session = answerFlashcard(session, currentFlashcardId(session)!, 'know');
  }
  const progress = flashcardProgress(session);
  assert.equal(progress.finished, true);
  assert.equal(progress.done, 3);
  assert.equal(progress.known, 3);
  assert.equal(progress.learning, 0, 'known later clears the learning mark');
});

test('session: learning returns are capped so a round always ends', () => {
  let session = createFlashcardSession([{ questionId: 'only' }]);
  for (let i = 0; i < MAX_CARD_RETURNS; i += 1) {
    session = answerFlashcard(session, 'only', 'learning');
    assert.equal(currentFlashcardId(session), 'only', 'single card stays while returns remain');
  }
  session = answerFlashcard(session, 'only', 'learning');
  assert.equal(currentFlashcardId(session), null);
  assert.deepEqual(flashcardProgress(session), {
    total: 1,
    done: 1,
    remaining: 0,
    known: 0,
    learning: 1,
    finished: true
  });
  // malformed sessions and cards stay safe
  assert.deepEqual(createFlashcardSession(null).queue, []);
  assert.deepEqual(
    createFlashcardSession([{ questionId: 'a' }, { questionId: 'a' }, { questionId: ' ' }]).queue,
    ['a']
  );
  assert.equal(flashcardProgress(createFlashcardSession([])).finished, false);
});

test('verdict: know after reveal is a review, never mastery, notebook untouched', () => {
  const before = [entry('a', { dueOn: '2026-12-28' }), entry('b')];
  const result = applyFlashcardVerdict(before, 'a', 'know', NOW);
  assert.equal(result.rescheduledTo, null);
  assert.deepEqual(result.mistakes, before);
  assert.ok(!result.mistakes[0].masteredAt, 'seeing the answer does not master the question');
});

test('verdict: still learning pulls the date to tomorrow without a graded miss', () => {
  const before = [entry('a', { dueOn: '2026-12-28', attempts: 2 })];
  const result = applyFlashcardVerdict(before, 'a', 'learning', NOW);
  assert.equal(result.rescheduledTo, '2026-12-22');
  assert.equal(result.mistakes[0].dueOn, '2026-12-22');
  assert.equal(result.mistakes[0].attempts, 2, 'no answer was marked, attempts unchanged');
  assert.equal(result.mistakes[0].lastWrongAt, before[0].lastWrongAt);
  // idempotent inside the same round: already tomorrow, nothing to save
  const again = applyFlashcardVerdict(result.mistakes, 'a', 'learning', NOW);
  assert.equal(again.rescheduledTo, null);
  assert.deepEqual(again.mistakes, result.mistakes);
});

test('verdict: due or overdue cards stay due, mastered and unknown are untouched', () => {
  for (const dueOn of ['2026-12-19', TODAY, '2026-12-22']) {
    const result = applyFlashcardVerdict([entry('a', { dueOn })], 'a', 'learning', NOW);
    assert.equal(result.rescheduledTo, null, `dueOn ${dueOn} is already soon enough`);
    assert.equal(result.mistakes[0].dueOn, dueOn);
  }
  const mastered = [entry('a', { masteredAt: '2026-12-20T10:00:00.000Z', dueOn: '2026-12-28' })];
  assert.equal(applyFlashcardVerdict(mastered, 'a', 'learning', NOW).rescheduledTo, null);
  assert.equal(applyFlashcardVerdict(mastered, 'missing', 'learning', NOW).rescheduledTo, null);
  assert.deepEqual(applyFlashcardVerdict(null, 'a', 'learning', NOW), {
    mistakes: [],
    rescheduledTo: null
  });
  const badNow = applyFlashcardVerdict(
    [entry('a', { dueOn: '2999-01-01' })],
    'a',
    'learning',
    new Date('broken')
  );
  assert.ok(badNow.rescheduledTo, 'a broken clock falls back to now, still sooner');
});
