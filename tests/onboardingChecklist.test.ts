import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildOnboardingChecklist,
  onboardingDismissKey,
  parseOnboardingDismissState,
  serializeOnboardingDismissState,
  type OnboardingInput
} from '../src/lib/onboardingChecklist.ts';
import type { QuizResult, StudySession } from '../src/types/index.ts';

const s = (id: string, extra: Partial<StudySession> = {}): StudySession => ({
  id, dayIndex: 0, date: '2026-12-21', chapterTitle: id, chapterTitleAr: id,
  pageFrom: 0, pageTo: 0, durationMinutes: 40, kind: 'study', roundNumber: 0,
  title: id, titleAr: id, isCompleted: false, ...extra
});

const quiz = (extra: Partial<QuizResult> = {}): QuizResult => ({
  lessonId: 'lesson-1', lessonTitle: 'درس', correct: 5, total: 5,
  at: '2026-12-21T10:00:00.000Z', ...extra
});

const stepOf = (input: OnboardingInput, id: string) =>
  buildOnboardingChecklist(input).steps.find(step => step.id === id);

const completeInput: OnboardingInput = {
  sessions: [s('a', { isCompleted: true, sourceUrl: 'https://www.youtube.com/watch?v=abc123XYZ' })],
  placement: { lastAttemptAt: '2026-12-21T09:00:00.000Z' },
  quizResults: [quiz()],
  guardianInPlan: true,
  parentInvite: { code: 'CODE-1', status: 'pending' },
  installPromptAvailable: true,
  appInstalled: true,
  reminder: { enabled: true, time: '19:00' },
  startedOn: '2026-12-21',
  today: '2026-12-21'
};

test('new student: plan is next, nothing invented, guardian and install excluded', () => {
  const r = buildOnboardingChecklist({ sessions: null, today: '2026-12-21' });
  assert.deepEqual(
    r.steps.map(step => step.id),
    ['plan', 'first-session', 'placement', 'first-quiz', 'reminder', 'source']
  );
  assert.equal(r.resolvedCount, 0);
  assert.equal(r.percent, 0);
  assert.equal(r.nextStep?.id, 'plan');
  assert.equal(r.phase, 'setup');
  assert.equal(r.visible, true);
  assert.equal(r.complete, false);
});

test('steps derive from real state in order, with progress and next step', () => {
  const r = buildOnboardingChecklist({
    sessions: [s('a', { isCompleted: true }), s('b')],
    today: '2026-12-21'
  });
  assert.equal(stepOf({ sessions: [s('a')] }, 'plan')?.state, 'done');
  assert.equal(r.steps.find(step => step.id === 'first-session')?.state, 'done');
  assert.equal(r.resolvedCount, 2);
  assert.equal(r.totalCount, 6);
  assert.equal(r.percent, 33);
  assert.equal(r.nextStep?.id, 'placement');
});

test('empty or malformed plan is not a built plan', () => {
  for (const sessions of [[], [null], ['x'], 'plan', 42] as unknown[]) {
    const r = buildOnboardingChecklist({ sessions: sessions as StudySession[] });
    assert.equal(r.steps[0].state, 'pending');
    assert.equal(r.phase, 'setup');
  }
});

test('placement: taken, skipped, not-needed after a lesson quiz, malformed pending', () => {
  assert.equal(stepOf({ placement: { lastAttemptAt: '2026-12-21T09:00:00Z' } }, 'placement')?.state, 'done');
  assert.equal(
    stepOf({ quizResults: [quiz({ source: 'placement' })] }, 'placement')?.state,
    'done'
  );
  const skipped = stepOf({ placement: { skippedAt: '2026-12-21T09:00:00Z' } }, 'placement');
  assert.equal(skipped?.state, 'skipped');
  assert.equal(skipped?.resolved, true);
  // اختبار درس موجود: كارت تحديد المستوى مش بيتعرض تاني فمش معلّقة للأبد
  assert.equal(stepOf({ quizResults: [quiz()] }, 'placement')?.state, 'not-needed');
  assert.equal(
    stepOf({ placement: { lastAttemptAt: 'not-a-date', skippedAt: '' } }, 'placement')?.state,
    'pending'
  );
  // اتأجل وبعدين اتعمل: اللي اتعمل يكسب
  assert.equal(
    stepOf(
      { placement: { skippedAt: '2026-12-20T09:00:00Z', lastAttemptAt: '2026-12-21T09:00:00Z' } },
      'placement'
    )?.state,
    'done'
  );
});

test('first quiz needs a real lesson quiz, placement alone does not count, no scores read', () => {
  assert.equal(stepOf({ quizResults: [quiz({ source: 'placement' })] }, 'first-quiz')?.state, 'pending');
  assert.equal(stepOf({ quizResults: [quiz({ source: 'lesson' })] }, 'first-quiz')?.state, 'done');
  assert.equal(stepOf({ quizResults: [quiz()] }, 'first-quiz')?.state, 'done');
  for (const bad of [
    quiz({ lessonId: '  ' }),
    quiz({ total: 0 }),
    quiz({ total: Number.NaN }),
    quiz({ at: 'junk' })
  ]) {
    assert.equal(stepOf({ quizResults: [bad] }, 'first-quiz')?.state, 'pending');
  }
  // تغيير الدرجة ما يغيّرش أي حقل في الناتج
  const low = buildOnboardingChecklist({ ...completeInput, quizResults: [quiz({ correct: 0 })] });
  const high = buildOnboardingChecklist({ ...completeInput, quizResults: [quiz({ correct: 5 })] });
  assert.deepEqual(low, high);
});

test('guardian step only when in plan, done only with a live invite code', () => {
  assert.equal(stepOf({ guardianInPlan: false, parentInvite: { code: 'X' } }, 'guardian'), undefined);
  assert.equal(stepOf({ guardianInPlan: true }, 'guardian')?.state, 'pending');
  assert.equal(stepOf({ guardianInPlan: true, parentInvite: { code: '  ' } }, 'guardian')?.state, 'pending');
  assert.equal(
    stepOf({ guardianInPlan: true, parentInvite: { code: 'X', status: 'revoked' } }, 'guardian')?.state,
    'pending'
  );
  assert.equal(
    stepOf({ guardianInPlan: true, parentInvite: { code: 'X', status: 'redeemed' } }, 'guardian')?.state,
    'done'
  );
  assert.equal(stepOf({ guardianInPlan: true, parentInvite: { code: 'X' } }, 'guardian')?.state, 'done');
});

test('install step only when prompt available or already installed', () => {
  assert.equal(stepOf({}, 'install'), undefined);
  assert.equal(stepOf({ installPromptAvailable: false }, 'install'), undefined);
  assert.equal(stepOf({ installPromptAvailable: true }, 'install')?.state, 'pending');
  assert.equal(stepOf({ appInstalled: true }, 'install')?.state, 'done');
  // قيم بايظة مش truthy بالغلط
  assert.equal(
    stepOf({ installPromptAvailable: 'yes' as unknown as boolean }, 'install'),
    undefined
  );
});

test('reminder needs enabled with a valid time, source needs a valid linked URL', () => {
  assert.equal(stepOf({ reminder: { enabled: true, time: '19:00' } }, 'reminder')?.state, 'done');
  assert.equal(stepOf({ reminder: { enabled: false, time: '19:00' } }, 'reminder')?.state, 'pending');
  assert.equal(stepOf({ reminder: { enabled: true, time: '25:99' } }, 'reminder')?.state, 'pending');
  assert.equal(stepOf({ reminder: { enabled: true, time: 19 } }, 'reminder')?.state, 'pending');

  assert.equal(
    stepOf({ sessions: [s('a', { sourceUrl: 'youtube.com/watch?v=abc123XYZ' })] }, 'source')?.state,
    'done'
  );
  for (const bad of ['javascript:alert(1)', 'not a url', '', 'https://localhost/lesson']) {
    assert.equal(stepOf({ sessions: [s('a', { sourceUrl: bad })] }, 'source')?.state, 'pending');
  }
});

test('complete checklist hides itself, dismissed hides even when incomplete', () => {
  const done = buildOnboardingChecklist(completeInput);
  assert.equal(done.complete, true);
  assert.equal(done.percent, 100);
  assert.equal(done.nextStep, null);
  assert.equal(done.visible, false);
  assert.equal(done.phase, 'complete');
  assert.equal(done.totalCount, 8);

  const dismissed = buildOnboardingChecklist({ sessions: [s('a')], dismissed: true });
  assert.equal(dismissed.visible, false);
  assert.equal(dismissed.complete, false);
  assert.equal(dismissed.dismissed, true);
});

test('first-week guidance day and phase from real start date, malformed safe', () => {
  const day3 = buildOnboardingChecklist({
    sessions: [s('a')], startedOn: '2026-12-21', today: '2026-12-23'
  });
  assert.equal(day3.firstWeekDay, 3);
  assert.equal(day3.phase, 'first-week');

  const later = buildOnboardingChecklist({
    sessions: [s('a')], startedOn: '2026-12-21', today: '2026-12-28'
  });
  assert.equal(later.firstWeekDay, null);
  assert.equal(later.phase, 'settling');
  // لسه ظاهر بعد أول أسبوع لحد ما يكمل أو يختفي بقرار الطالب
  assert.equal(later.visible, true);

  for (const [startedOn, today] of [
    ['2026-02-31', '2026-12-21'],
    ['2026-12-22', '2026-12-21'],
    ['junk', '2026-12-21'],
    [null, null]
  ] as const) {
    const r = buildOnboardingChecklist({ sessions: [s('a')], startedOn, today });
    assert.equal(r.firstWeekDay, null);
    assert.equal(r.phase, 'settling');
  }
});

test('malformed input never throws and never invents progress', () => {
  for (const bad of [null, undefined, 42, 'x', [], { sessions: 'x', quizResults: {}, reminder: [] }]) {
    const r = buildOnboardingChecklist(bad as OnboardingInput);
    assert.equal(r.resolvedCount, 0);
    assert.equal(r.nextStep?.id, 'plan');
    assert.equal(r.visible, true);
  }
});

test('dismiss storage: per-student key, round trip, malformed reads as visible', () => {
  assert.equal(onboardingDismissKey('stu-1'), 'ssp_onboarding_checklist_v1:stu-1');
  assert.notEqual(onboardingDismissKey('a:b'), onboardingDismissKey('a'));
  assert.equal(onboardingDismissKey(''), null);
  assert.equal(onboardingDismissKey(null), null);
  assert.equal(onboardingDismissKey(42), null);

  const state = { version: 1 as const, dismissedAt: '2026-12-21T10:00:00.000Z' };
  assert.deepEqual(parseOnboardingDismissState(serializeOnboardingDismissState(state)), state);
  for (const bad of ['', 'junk', '{broken', '[]', '{"dismissedAt":"junk"}', null, 42]) {
    assert.equal(parseOnboardingDismissState(bad).dismissedAt, '');
  }
  assert.equal(
    serializeOnboardingDismissState({ version: 1, dismissedAt: 'junk' }),
    '{"version":1,"dismissedAt":""}'
  );
});

test('every step action points at an existing flow', () => {
  const r = buildOnboardingChecklist({ ...completeInput, appInstalled: false });
  assert.deepEqual(
    r.steps.map(step => [step.id, step.action]),
    [
      ['plan', 'setup'],
      ['first-session', 'today-tasks'],
      ['placement', 'placement'],
      ['first-quiz', 'questions'],
      ['guardian', 'settings'],
      ['install', 'install'],
      ['reminder', 'settings'],
      ['source', 'today-tasks']
    ]
  );
});

test('UI wiring: Today card in both states, real tabs, anchors, install prompt, no scores', () => {
  const today = readFileSync('src/components/student/TodayScreen.tsx', 'utf8');
  const card = readFileSync('src/components/student/OnboardingChecklistCard.tsx', 'utf8');
  const dashboard = readFileSync('src/components/student/StudentDashboardView.tsx', 'utf8');
  const lib = readFileSync('src/lib/onboardingChecklist.ts', 'utf8');

  // الكارت في حالة مفيش خطة وحالة الخطة، وولي الأمر من قاعدة الباقة نفسها
  assert.equal(today.match(/\{onboardingChecklist\}/g)?.length, 2);
  assert.match(today, /guardianInPlan=\{weaknessAudience\(student\) === 'guardian'\}/);
  assert.match(today, /id="today-tasks-section"/);
  assert.match(today, /id="placement-checklist-anchor"/);
  assert.match(dashboard, /onOpenQuestions=\{\(\) => setActiveSubTab\('questions'\)\}/);
  assert.match(dashboard, /onOpenSettings=\{\(\) => setActiveSubTab\('settings'\)\}/);

  // التثبيت من حدث المتصفح الحقيقي، والإخفاء محلي لكل طالب
  assert.match(card, /beforeinstallprompt/);
  assert.match(card, /appinstalled/);
  assert.match(card, /onboardingDismissKey\(student\.id\)/);
  assert.match(card, /role="progressbar"/);
  assert.match(card, /min-h-\[44px\]/);

  // مفيش درجة بتتقرا في المكتبة ولا الكارت، والمدرس مش طرف
  assert.doesNotMatch(lib, /\.correct\b/);
  assert.doesNotMatch(card, /\.correct\b/);
  assert.doesNotMatch(card, /teacher/i);
});
