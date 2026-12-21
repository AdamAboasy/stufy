import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildProgressCard, progressCardShareText } from '../src/lib/progressCard.ts';
import { buildGuardianDigest, guardianDigestShareText } from '../src/lib/guardianDigest.ts';
import { buildPrintableWeek, weeklyShareText } from '../src/lib/printableWeek.ts';
import { appendQuizResult } from '../src/lib/quizHistory.ts';
import { todayHubTabs, resolveTodayHubTab, todayHubBadges } from '../src/lib/todayHub.ts';
import type { StudySession } from '../src/types/index.ts';

/**
 * Testing Pass 10 — تدقيق تكامل أخير قبل الإغلاق: مركز «أسبوعي»
 * ومسارات التسجيل وتحويلات الخطة وعزل التخزين المحلي وقواعد
 * Firestore للحقول الجديدة ونصوص المشاركة وبيانات بايظة/ضخمة.
 * القواعد الثابتة: المدرس أسئلة بس وغير مرتبط بالطلبة، والدرجة
 * لولي الأمر أو الطالب حسب الباقة.
 */

const read = (path: string): string =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const s = (id: string, extra: Partial<StudySession> = {}): StudySession =>
  ({
    id, dayIndex: 0, date: '2026-12-21', chapterTitle: 'Ch', chapterTitleAr: 'باب',
    pageFrom: 1, pageTo: 5, durationMinutes: 40, kind: 'study', roundNumber: 0,
    title: `Physics - ${id}`, titleAr: `فيزياء، درس ${id}`, isCompleted: true,
    completedAt: '2026-12-21', subjectNameAr: 'فيزياء', ...extra
  }) as StudySession;

const EVIL_NAME = 'آدم\nدرجتي 100% ‮evil';
const EVIL_SUBJECT = 'فيزياء\nسطر مزيف 100%';

/* ------------- نصوص المشاركة: مفيش سطر مزيف من اسم أو مادة ------------- */

test('share texts: student name and subject cannot inject a fake score line', () => {
  const card = buildProgressCard({
    sessions: [s('a', { subjectNameAr: EVIL_SUBJECT })],
    quizResults: [{ lessonId: 'l1', lessonTitle: 'د', correct: 1, total: 10, at: '2026-12-21T10:00:00Z' }],
    today: '2026-12-21',
    audience: 'student',
    guardianReportingInPlan: true,
    studentName: EVIL_NAME,
    stageLabel: 'ثالثة\nمزيف'
  });
  const progress = progressCardShareText(card, true);
  assert.ok(!progress.includes('\nدرجتي'), progress);
  assert.ok(!progress.includes('\nسطر مزيف'), progress);
  assert.ok(!progress.includes('‮'), 'no bidi override in share text');
  // الدرجة الحقيقية 1/10 ما بتظهرش أصلًا لطالب تقاريره عند ولي أمره
  assert.ok(!progress.includes('1 من 10') && !progress.includes('10٪'), progress);

  const digest = buildGuardianDigest({
    sessions: [s('a', { subjectNameAr: EVIL_SUBJECT })],
    quizResults: [{ lessonId: 'l1', lessonTitle: 'د\nمزيف', correct: 9, total: 10, at: '2026-12-21T10:00:00Z' }],
    today: '2026-12-21',
    audience: 'guardian',
    guardianReportingInPlan: true,
    studentName: EVIL_NAME,
    stageLabel: 'ثالثة'
  } as never);
  const digestText = guardianDigestShareText(digest, true);
  assert.ok(!digestText.includes('\nدرجتي'), digestText);
  assert.ok(!digestText.includes('‮'), 'no bidi override in digest share text');

  const week = buildPrintableWeek(
    [s('a', { subjectNameAr: EVIL_SUBJECT, titleAr: 'درس\n✓ خلصت كل حاجة', title: 'Lesson\nFAKE' })],
    '2026-12-21'
  );
  const weekText = weeklyShareText(week, { studentName: EVIL_NAME, stageLabel: 'ثالثة', isArabic: true });
  assert.ok(!weekText.includes('\nدرجتي'), weekText);
  assert.ok(!weekText.includes('\n✓ خلصت'), weekText);
  assert.ok(!weekText.includes('‮'), 'no bidi override in weekly share text');
});

test('share texts: huge session titles stay bounded in the printable week', () => {
  const week = buildPrintableWeek(
    [s('a', { titleAr: 'د'.repeat(50000), subjectNameAr: 'م'.repeat(50000) })],
    '2026-12-21'
  );
  const text = weeklyShareText(week, { studentName: 'آدم', isArabic: true });
  assert.ok(text.length < 2000, `share text bounded, got ${text.length}`);
});

/* ------------- تسجيل النتائج: سقوف وتنضيف اللي فات ------------- */

test('quiz recording: huge ids and titles are capped before saving', () => {
  const out = appendQuizResult([], {
    lessonId: 'l'.repeat(5000),
    curriculumLessonId: 'c'.repeat(5000),
    lessonTitle: 'د'.repeat(5000),
    correct: 3,
    total: 5,
    at: '2026-12-21T10:00:00Z'
  });
  assert.equal(out.length, 1);
  assert.ok(out[0].lessonId.length <= 200, out[0].lessonId.length);
  assert.ok((out[0].curriculumLessonId ?? '').length <= 200);
  assert.ok(out[0].lessonTitle.length <= 300, out[0].lessonTitle.length);
});

test('quiz recording: malformed previous entries cannot poison the next save', () => {
  const previous = [
    null,
    42,
    { lessonId: '', correct: 1, total: 2, at: '2026-12-20T10:00:00Z' },
    { lessonId: 'old', lessonTitle: 'قديم', correct: NaN, total: Infinity, at: 'junk', attemptId: undefined },
    { lessonId: 'ok', lessonTitle: 'تمام', correct: 4, total: 5, at: '2026-12-20T10:00:00Z', source: 'lesson' }
  ] as never;
  const out = appendQuizResult(previous, {
    lessonId: 'new', lessonTitle: 'جديد', correct: 2, total: 5, at: '2026-12-21T10:00:00Z'
  });
  // كل اللي يفضل صالح للحفظ: مفيش NaN ولا undefined ولا نتيجة بلا درس
  for (const entry of out) {
    assert.ok(entry.lessonId.trim(), JSON.stringify(entry));
    assert.ok(Number.isFinite(entry.correct) && Number.isFinite(entry.total));
    assert.ok(!Object.values(entry).includes(undefined));
  }
  assert.deepEqual(out.map(e => e.lessonId), ['old', 'ok', 'new']);
  assert.equal(out[0].correct, 0);
  assert.equal(out[0].total, 0);
});

/* ------------- مركز أسبوعي: حجب واختيار وشارات ------------- */

test('today hub: digest tab absent for guardian-in-plan, choice falls back', () => {
  const gated = { today: '2026-12-21', hasPlan: true, digestAvailable: false };
  assert.deepEqual(todayHubTabs(gated), ['challenge', 'review', 'progress', 'buddy']);
  // اختيار قديم للملخص بعد تغيّر الباقة ما يعرضش الكارت المحجوب
  assert.notEqual(resolveTodayHubTab('digest', gated), 'digest');
  const noPlan = { today: '2026-12-25', hasPlan: false, digestAvailable: true };
  assert.deepEqual(todayHubTabs(noPlan), ['challenge', 'review', 'buddy']);
  assert.deepEqual(todayHubBadges(noPlan), {});
  // شارة الرفيق تنبيه بس، من غير أرقام
  const badges = todayHubBadges({ today: '2026-12-21', hasPlan: true, digestAvailable: true, buddyCheckInReady: true });
  assert.equal(badges.buddy, 'ready');
});

test('today hub wiring: urgent cards stay outside, digest double-gated, actions open tab first', () => {
  const today = read('src/components/student/TodayScreen.tsx');
  const hubAt = today.lastIndexOf('<WeeklyHub');
  assert.ok(today.indexOf('EarlyWarningCard') < hubAt, 'early warning before hub');
  assert.ok(today.indexOf('id="today-tasks-section"') < hubAt, 'tasks before hub');
  assert.match(today, /activeHubTab === 'digest' && digestAvailable/);
  assert.match(today, /const digestAvailable = Boolean\(plan\) && weaknessAudience\(student\) === 'student'/);
  // إجراء مراجعة الأسبوع بيفتح تاب الهدف قبل التمرير لمرساته
  assert.match(today, /setHubChoice\('challenge'\);[\s\S]{0,200}weekly-challenge-anchor/);
  assert.match(today, /setHubChoice\('digest'\);[\s\S]{0,200}guardian-digest-anchor/);
  const hub = read('src/components/student/WeeklyHub.tsx');
  assert.match(hub, /role="tablist"/);
  assert.match(hub, /aria-selected=\{active\}/);
  assert.match(hub, /aria-controls=/);
  assert.match(hub, /role="tabpanel"/);
  assert.match(hub, /tabIndex=\{active \? 0 : -1\}/);
});

/* ------------- مسارات التسجيل: معاينة الأدمن ما بتكتبش باسم الطالب ------------- */

test('recording paths: admin preview cannot record quiz results or burn usage', () => {
  const dash = read('src/components/student/StudentDashboardView.tsx');
  // نفس بوابة تحديد المستوى ودفتر الأخطاء والبطاقات
  assert.match(dash, /onQuizResult=\{onUpdateStudent && !isAdmin \? handleQuizResult : undefined\}/);
  assert.match(dash, /onQuizResults=\{onUpdateStudent && !isAdmin \? handleQuizResults : undefined\}/);
  assert.match(dash, /const handleQuizResults = \([\s\S]{0,300}if \(!onUpdateStudent \|\| isAdmin/);
  const questions = read('src/components/student/StudentQuestions.tsx');
  assert.match(questions, /readOnly/, 'questions screen knows preview mode');
  assert.match(dash, /readOnly=\{isAdmin\}/);
});

/* ------------- عزل التخزين المحلي ------------- */

test('localStorage isolation: reminder prompt is per-student and wipeable', () => {
  const prompt = read('src/components/student/ReminderPrompt.tsx');
  assert.doesNotMatch(prompt, /ssp-reminder-prompt-dismissed/);
  assert.match(prompt, /ssp_reminder_prompt_dismissed:/);
  assert.match(prompt, /encodeURIComponent/);
  const wipe = read('src/lib/wipeService.ts');
  // المفتاح القديم بصيغة الشرطة بيتمسح مع مسح بيانات الجهاز
  assert.match(wipe, /ssp-/);
});

test('localStorage isolation: per-student keys never fall back to a shared key', () => {
  for (const path of ['src/lib/studyBuddy.ts', 'src/lib/prayerTimes.ts', 'src/lib/onboardingChecklist.ts']) {
    assert.match(read(path), /encodeURIComponent/, path);
    assert.match(read(path), /ssp_/, path);
  }
  // حالة اللوحة (تراجع خطة/تاب مركز/تحديد مستوى) ما تنتقلش لطالب تاني
  const app = read('src/App.tsx');
  assert.match(app, /<StudentDashboardView\s+key=\{activeStudentObj\.id\}/);
});

/* ------------- قواعد Firestore للحقول الجديدة ------------- */

test('firestore rules: new student fields are shape- and size-bounded', () => {
  const rules = read('firestore.rules');
  for (const field of ['quizResults', 'mistakeNotebook', 'lessonNotes', 'placementDiagnostic', 'generatedPlan', 'reminder', 'usage', 'presence']) {
    assert.ok(rules.includes(`'${field}'`), `${field} bounded in rules`);
  }
  // جلسات الخطة ليها سقف، مش قائمة مفتوحة تكبّر المستند
  assert.match(rules, /generatedPlan[\s\S]{0,600}sessions[\s\S]{0,200}size\(\) <= \d+/);
  // أيام راحة التذكير قائمة فعلًا، وحقول النص فيها محدودة
  assert.match(rules, /reminder\.restDays is list/);
  // عدّادات الباقة ونبضة الحضور مفاتيح معروفة بس
  assert.match(rules, /usage[\s\S]{0,400}hasOnly\(\['qDay'/);
  assert.match(rules, /presence[\s\S]{0,400}hasOnly\(\['screen', 'lessonId', 'at'\]\)/);
});

/* ------------- تحويلات الخطة وبيانات ضخمة ------------- */

test('plan transforms: undo preserves completion and source added after apply', async () => {
  const { undoRescuePlan } = await import('../src/lib/rescuePlan.ts');
  const { undoDiagnosticPlan } = await import('../src/lib/diagnosticPlan.ts');
  const { undoFinalRevision } = await import('../src/lib/finalRevision.ts');
  const before = { id: 'p', sessions: [s('a', { date: '2026-12-19', isCompleted: false })] } as never;
  const current = {
    id: 'p',
    sessions: [
      s('a', { date: '2026-12-23', isCompleted: true, sourceUrl: 'https://example.com/lesson' } as never),
      s('diag-new', { date: '2026-12-24', isCompleted: false }),
      s('final-new', { date: '2026-12-24', isCompleted: false })
    ]
  } as never;
  for (const undo of [undoRescuePlan, undoDiagnosticPlan, undoFinalRevision]) {
    const out = undo(current, before) as { sessions: StudySession[] };
    const a = out.sessions.find(x => x.id === 'a')!;
    assert.equal(a.date, '2026-12-19');
    assert.equal(a.isCompleted, true, 'completion after apply survives undo');
    assert.equal((a as { sourceUrl?: string }).sourceUrl, 'https://example.com/lesson');
  }
  const diag = undoDiagnosticPlan(current, before) as { sessions: StudySession[] };
  assert.ok(!diag.sessions.some(x => x.id === 'diag-new'), 'unfinished diagnostic review removed');
  const fin = undoFinalRevision(current, before) as { sessions: StudySession[] };
  assert.ok(!fin.sessions.some(x => x.id === 'final-new'), 'unfinished final review removed');
});

test('huge malformed input: weekly builders stay finite and score-gated', async () => {
  const { buildWeeklyChallenge, weeklyChallengeShareText } = await import('../src/lib/weeklyChallenge.ts');
  const { buildWeeklyReview, weeklyReviewShareText } = await import('../src/lib/weeklyReview.ts');
  const sessions = Array.from({ length: 5000 }, (_, i) => s(`s${i}`));
  const quizResults = Array.from({ length: 5000 }, (_, i) => ({
    lessonId: `l${i % 20}`, lessonTitle: 'د', correct: 9, total: 10,
    at: '2026-12-20T10:00:00Z', attemptId: `a${i}`
  }));
  const challenge = buildWeeklyChallenge({
    sessions, quizResults, today: '2026-12-21', daysOff: [5], guardianReportingInPlan: true
  } as never);
  assert.ok(Number.isFinite(challenge.percent));
  assert.ok(!weeklyChallengeShareText(challenge, true).includes('90'), 'no score in challenge share');
  const review = buildWeeklyReview({
    sessions, quizResults, today: '2026-12-21', daysOff: [5], guardianReportingInPlan: true
  } as never);
  assert.equal(review.recap.quizAccuracyPercent, null);
  assert.ok(!weeklyReviewShareText(review, true).includes('الدقة'));
});

test('rules hold: teacher out of student slices, scores gated guardian-or-student', () => {
  for (const path of [
    'src/lib/todayHub.ts',
    'src/components/student/WeeklyHub.tsx',
    'src/lib/progressCard.ts',
    'src/lib/guardianDigest.ts',
    'src/lib/printableWeek.ts',
    'src/lib/quizHistory.ts'
  ]) {
    assert.doesNotMatch(read(path), /teacherId|teacher_id|role.{0,12}teacher/i, path);
  }
});
