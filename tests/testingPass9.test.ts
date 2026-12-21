import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildWeeklyReview } from '../src/lib/weeklyReview.ts';
import { buildGuardianDigest } from '../src/lib/guardianDigest.ts';
import { buildOnboardingChecklist } from '../src/lib/onboardingChecklist.ts';
import { analyzeReminderTiming } from '../src/lib/reminderTiming.ts';
import { normalizeCompletedAtTime } from '../src/lib/spacedReview.ts';
import { cairoTodayIso } from '../src/lib/examCountdown.ts';
import type { StudySession } from '../src/types/index.ts';

/**
 * Testing Pass 9 — آخر الشرائح (وقت الإتمام، إكمال البداية، مراجعة
 * الأسبوع) + زحمة كروت شاشة النهاردة وترتيبها وبدائل التحميل الكسول.
 * القواعد الثابتة: المدرس أسئلة بس وغير مرتبط بالطلبة، والدرجة
 * لولي الأمر أو الطالب حسب الباقة.
 */

const read = (path: string): string =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const s = (id: string, date: string, extra: Partial<StudySession> = {}): StudySession =>
  ({
    id, dayIndex: 0, date, chapterTitle: 'Ch', chapterTitleAr: 'باب',
    pageFrom: 1, pageTo: 5, durationMinutes: 40, kind: 'study', roundNumber: 0,
    title: `Physics - ${id}`, titleAr: `فيزياء، درس ${id}`, isCompleted: false, ...extra
  }) as StudySession;

const TODAY = '2026-12-21'; // الاثنين، أسبوع المراجعة 19..25 ديسمبر

/* ------------- مراجعة الأسبوع: تكرار وبيانات بايظة وحدود ------------- */

test('weekly review: a duplicated attempt lesson does not inflate correct/total', () => {
  const q = {
    lessonId: 'l1', total: 10, correct: 5,
    at: '2026-12-20T10:00:00Z', attemptId: 'a1'
  };
  const otherLesson = { ...q, lessonId: 'l2', correct: 8 };
  const review = buildWeeklyReview({
    sessions: [s('a', '2026-12-20', { isCompleted: true, completedAt: '2026-12-20' })],
    // نفس الدرس في نفس المحاولة متكرر (بيانات بايظة) + درس تاني حقيقي
    quizResults: [q, q, otherLesson] as never,
    today: TODAY
  });
  assert.equal(review.recap.quizAttempts, 1, 'mixed attempt counted once');
  assert.equal(review.recap.quizCorrect, 13, 'duplicate lesson not scored twice');
  assert.equal(review.recap.quizTotal, 20);
});

test('guardian digest: same duplicate guard, scores stay with the guardian path', () => {
  const q = {
    lessonId: 'l1', total: 10, correct: 5,
    at: '2026-12-20T10:00:00Z', attemptId: 'a1'
  };
  const digest = buildGuardianDigest({
    sessions: [s('a', '2026-12-20', { isCompleted: true, completedAt: '2026-12-20' })],
    quizResults: [q, q] as never,
    today: TODAY,
    audience: 'guardian',
    guardianReportingInPlan: true
  } as never);
  assert.equal(digest.quiz.attempts, 1);
  assert.equal(digest.quiz.correct, 5);
  assert.equal(digest.quiz.total, 10);
});

test('weekly review: subject name truncation never splits a surrogate pair', () => {
  const review = buildWeeklyReview({
    sessions: [s('a', '2026-12-20', {
      isCompleted: true, completedAt: '2026-12-20',
      subjectNameAr: '😀'.repeat(40)
    })],
    today: TODAY
  });
  const name = review.wins.bestSubject?.nameAr ?? '';
  assert.ok(name.length > 0);
  // مفيش نصف حرف وحيد في آخر النص
  const last = name.charCodeAt(name.length - 1);
  assert.ok(!(last >= 0xd800 && last <= 0xdbff), 'no lone high surrogate');
  assert.equal([...name].length, 40, 'whole emoji kept, cap is in characters');
});

test('week boundaries: Saturday opens, Friday closes, year and leap edges hold', () => {
  const cases: Array<[string, string, string, string]> = [
    // today, phase, recapStart, planningStart
    ['2026-12-19', 'opening', '2026-12-12', '2026-12-19'],
    ['2026-12-25', 'closing', '2026-12-19', '2026-12-26'],
    ['2026-12-26', 'opening', '2026-12-19', '2026-12-26'],
    ['2027-01-01', 'closing', '2026-12-26', '2027-01-02'],
    ['2027-01-02', 'opening', '2026-12-26', '2027-01-02'],
    ['2024-02-29', 'midweek', '2024-02-24', '2024-03-02'],
    ['2024-03-01', 'closing', '2024-02-24', '2024-03-02']
  ];
  for (const [today, phase, recapStart, planningStart] of cases) {
    const r = buildWeeklyReview({ sessions: [], today });
    assert.equal(r.phase, phase, today);
    assert.equal(r.recapStart, recapStart, today);
    assert.equal(r.planningStart, planningStart, today);
    assert.equal(r.isRitualDay, phase !== 'midweek', today);
  }
});

/* ------------- إكمال البداية: بيانات بايظة ما تخترعش إنجاز ------------- */

test('onboarding: malformed sessions and impossible dates resolve nothing', () => {
  const list = buildOnboardingChecklist({
    sessions: [{}] as never,
    quizResults: [{ lessonId: 'x', total: 5, at: '2026-02-31T10:00:00Z' }] as never,
    placement: { lastAttemptAt: 'Dec 20 2026' } as never,
    today: TODAY
  });
  const state = (id: string) => list.steps.find(step => step.id === id)?.state;
  assert.equal(state('plan'), 'pending', 'a shapeless session is not a plan');
  assert.equal(state('first-quiz'), 'pending', 'impossible quiz date is not a quiz');
  assert.equal(state('placement'), 'pending', 'free-text date is not an attempt');
});

test('onboarding: a real session and real stamps still resolve their steps', () => {
  const list = buildOnboardingChecklist({
    sessions: [s('a', TODAY, { isCompleted: true, completedAt: TODAY })],
    quizResults: [{ lessonId: 'x', total: 5, at: '2026-12-21T10:00:00.000Z' }] as never,
    placement: { skippedAt: '2026-12-20T09:00:00Z' } as never,
    today: TODAY
  });
  const state = (id: string) => list.steps.find(step => step.id === id)?.state;
  assert.equal(state('plan'), 'done');
  assert.equal(state('first-session'), 'done');
  assert.equal(state('first-quiz'), 'done');
  assert.equal(state('placement'), 'skipped');
});

/* ------------- وقت الإتمام وتوقيت التذكير ------------- */

test('completion moment: fractional seconds beyond milliseconds still normalize', () => {
  assert.equal(
    normalizeCompletedAtTime('2026-12-20T19:30:00.123456+02:00'),
    '2026-12-20T17:30:00.123Z'
  );
  assert.equal(normalizeCompletedAtTime('2026-02-31T19:30:00Z'), null);
});

test('cairo day: impossible or free-text timestamps have no day', () => {
  assert.equal(cairoTodayIso('2026-02-31T10:00:00Z'), '');
  assert.equal(cairoTodayIso('Dec 20 2026'), '');
  assert.equal(cairoTodayIso('2026-12-21T22:30:00Z'), '2026-12-22');
});

test('reminder timing: an impossible or far-off moment invents no hour', () => {
  const days = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-19', '2026-12-20'];
  const now = new Date('2026-12-21T10:00:00Z');
  const impossible = analyzeReminderTiming({
    completions: days.map(d => ({ completedAt: d, completedAtTime: '2026-02-31T17:30:00Z' })),
    now
  });
  assert.equal(impossible.timedDays, 0);
  assert.equal(impossible.datedDays, 6);
  const farOff = analyzeReminderTiming({
    completions: days.map(d => ({ completedAt: d, completedAtTime: '2027-06-01T17:30:00Z' })),
    now
  });
  assert.equal(farOff.timedDays, 0, 'a moment months from its date is malformed');
  assert.equal(farOff.datedDays, 6);
  const futureToday = analyzeReminderTiming({
    completions: days.map(d => ({ completedAt: d, completedAtTime: `${d}T17:30:00Z` })),
    now: new Date('2026-12-20T10:00:00Z')
  });
  assert.equal(futureToday.timedDays, 5, 'today evening has not happened yet at noon');
});

/* ------------- شاشة النهاردة: ترتيب وزحمة وبدائل كسولة ------------- */

test('today screen: every lazy card sits behind its own error boundary', () => {
  const today = read('src/components/student/TodayScreen.tsx');
  const lazyCount = (today.match(/React\.lazy\(/g) || []).length;
  const boundaryCount = (today.match(/<LazyCardBoundary/g) || []).length;
  assert.ok(lazyCount >= 8, `expected the lazy cards, saw ${lazyCount}`);
  assert.equal(boundaryCount, lazyCount, 'one boundary per lazy card');
  const suspenseCount = (today.match(/<React\.Suspense/g) || []).length;
  assert.equal(suspenseCount, lazyCount, 'one Suspense per lazy card');
});

test('today screen: core work comes before gamification cards', () => {
  const today = read('src/components/student/TodayScreen.tsx');
  const planBranch = today.slice(today.indexOf('<FocusCard'));
  const at = (needle: string) => {
    const i = planBranch.indexOf(needle);
    assert.ok(i >= 0, `missing ${needle}`);
    return i;
  };
  // جلسة التركيز، بعدها التنبيهات العاجلة ومهام النهاردة، وبعدها الكروت
  assert.ok(at('{noteLine}') < at('<DailyQuestCard'), 'urgent note before quest');
  assert.ok(at('id="today-tasks-section"') < at('<DailyQuestCard'), 'today tasks before quest');
  assert.ok(at('id="today-tasks-section"') < at('<WeeklyChallengeCard'), 'tasks before challenge');
  assert.ok(at('id="today-tasks-section"') < at('{weeklyReviewCard}'), 'tasks before weekly review');
  assert.ok(at('id="today-tasks-section"') < at('{studyBuddyCard}'), 'tasks before study buddy');
});

test('today screen: overdue banner does not duplicate warning or rescue', () => {
  const today = read('src/components/student/TodayScreen.tsx');
  assert.match(today, /overdueCount > 0 && !showStudentWarning && !showRescue/);
});

test('today screen: heavy previews are memoized and days-off is one stable list', () => {
  const today = read('src/components/student/TodayScreen.tsx');
  assert.match(today, /useMemo/);
  for (const builder of [
    'computeEarlyWarning', 'buildRescuePlan', 'buildDiagnosticPlan',
    'buildExamCountdown', 'buildFinalRevision'
  ]) {
    assert.match(
      today,
      new RegExp(`useMemo\\(\\s*\\(\\) => ${builder}\\(`),
      `${builder} memoized`
    );
  }
  // قائمة أيام راحة واحدة ثابتة لكل الكروت، مش مصفوفة جديدة كل render
  assert.doesNotMatch(today, /daysOff=\{student\.studyProfile\?\.daysOff \?\? student\.reminder\?\.restDays \?\? \[\]\}/);
  assert.match(today, /<WeekRhythm[^>]*daysOff=\{daysOff\}/);
});

test('today screen: open sessions are shown before completed ones', () => {
  const today = read('src/components/student/TodayScreen.tsx');
  assert.match(today, /shownTasks = \[\.\.\.openToday, \.\.\.todaySessions\.filter\(s => s\.isCompleted\)\]\.slice\(0, 4\)/);
});

test('today screen: onboarding and review actions never scroll to a missing anchor', () => {
  const today = read('src/components/student/TodayScreen.tsx');
  // من غير خطة مفيش مراسي جلسات/تحديد مستوى: الفعل بيروح للإعداد بدل زرار ميت
  assert.match(today, /if \(!plan\) \{[\s\S]{0,200}else onRebuild\(\);/);
  assert.match(today, /scrollToAnchor = \(id: string\): boolean/);
});

test('rules hold in the audited slices: teacher out, scores gated', () => {
  for (const path of [
    'src/lib/weeklyReview.ts',
    'src/lib/onboardingChecklist.ts',
    'src/components/student/TodayScreen.tsx'
  ]) {
    // مفيش ربط مدرس بطالب: لا معرّف مدرس ولا دور مدرس في الشرائح دي
    // (كلمة teacher في نص «منصة مدرسك» رابط مصدر الطالب نفسه)
    assert.doesNotMatch(read(path), /teacherId|teacher_id|role.{0,12}teacher/i, path);
  }
  const review = buildWeeklyReview({
    sessions: [s('a', '2026-12-20', { isCompleted: true, completedAt: '2026-12-20' })],
    quizResults: [{ lessonId: 'l1', total: 10, correct: 9, at: '2026-12-20T10:00:00Z' }] as never,
    today: TODAY,
    guardianReportingInPlan: true
  });
  assert.equal(review.recap.quizAccuracyPercent, null);
  assert.equal(review.recap.quizCorrect, null);
});
