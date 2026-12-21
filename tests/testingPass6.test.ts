import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { appendQuizResult } from '../src/lib/quizHistory.ts';
import { buildDailyQuest, longestStreakDays } from '../src/lib/dailyQuest.ts';
import { buildProgressCard, progressCardShareText } from '../src/lib/progressCard.ts';
import { buildGuardianDigest, guardianDigestShareText } from '../src/lib/guardianDigest.ts';
import { buildPeriodReport } from '../src/lib/parentReport.ts';
import { buildStudentDataExport } from '../src/lib/dataExport.ts';
import { buildRescuePlan } from '../src/lib/rescuePlan.ts';
import { buildDiagnosticPlan, diagnosticViewForAudience } from '../src/lib/diagnosticPlan.ts';
import { buildFinalRevision, finalRevisionViewForAudience } from '../src/lib/finalRevision.ts';
import { buildOfflinePack } from '../src/lib/offlinePacks.ts';
import { gradeSimulation } from '../src/lib/examSimulation.ts';
import { gradePlacement } from '../src/lib/placementDiagnostic.ts';
import { recordQuizMistakes, notebookViewForAudience } from '../src/lib/mistakeNotebook.ts';
import { cairoTodayIso } from '../src/lib/examCountdown.ts';

/**
 * Testing Pass 6 — تدقيق تكامل ميزات الليلة الأخيرة: عدّ مزدوج بين
 * المحاكاة/تحديد المستوى وعدّادات الاختبارات، تركيب تحويلات الخطة
 * (إنقاذ + تشخيص + مراجعة أخيرة) بالترتيب، تسريب درجات/ضعف على
 * الأسطح الجديدة، بيانات بايظة/ضخمة، وقواعد Firestore للحقول الجديدة.
 */

const read = (path: string): string =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const TODAY = '2026-12-21';
const S = (i: number, extra: Record<string, unknown> = {}) =>
  ({
    id: `s${i}`,
    lessonId: `g|${i % 2 ? 'physics' : 'math'}|L${i}`,
    subjectId: i % 2 ? 'physics' : 'math',
    subjectNameAr: i % 2 ? 'فيزياء' : 'رياضيات',
    title: `Lesson ${i}`,
    titleAr: `درس ${i}`,
    date: new Date(Date.UTC(2026, 11, 10 + i)).toISOString().slice(0, 10),
    dayIndex: i,
    durationMinutes: 60,
    kind: 'study',
    isCompleted: i < 12,
    ...(i < 12
      ? { completedAt: new Date(Date.UTC(2026, 11, 10 + i)).toISOString().slice(0, 10) }
      : {}),
    pageFrom: i * 10 + 1,
    pageTo: i * 10 + 9,
    ...extra
  }) as never;

const sessions = Array.from({ length: 40 }, (_, i) => S(i));
const plan = {
  id: 'p1',
  startDate: '2026-12-10',
  examDate: '2027-01-15',
  dailyMinutes: 120,
  sessions,
  rounds: [],
  unscheduledLessons: 0
} as never;

const weakQuiz = Array.from({ length: 12 }, (_, i) => ({
  lessonId: `bank|g|${i % 2 ? 'physics' : 'math'}|x|L${i}`,
  curriculumLessonId: `g|${i % 2 ? 'physics' : 'math'}|L${i}`,
  lessonTitle: `درس ${i}`,
  correct: 1,
  total: 5,
  at: '2026-12-20T10:00:00.000Z'
})) as never[];

/** محاكاة واحدة: نتيجة لكل درس، كلهم بنفس هوية المحاولة */
const simResults = Array.from({ length: 10 }, (_, i) => ({
  lessonId: `L${i}`,
  lessonTitle: `درس ${i}`,
  correct: 2,
  total: 2,
  at: '2026-12-21T10:00:00.000Z',
  source: 'simulation',
  attemptId: 'sim-1'
})) as never[];

/* ---------- عدّ مزدوج: محاكاة واحدة مش ١٠ اختبارات ---------- */

test('appendQuizResult keeps a sanitized attempt identity and source', () => {
  const [entry] = appendQuizResult([], {
    lessonId: 'L1',
    lessonTitle: 't',
    correct: 1,
    total: 2,
    source: 'simulation',
    attemptId: '  sim-9  '
  } as never);
  assert.equal((entry as { attemptId?: string }).attemptId, 'sim-9');
  assert.equal((entry as { source?: string }).source, 'simulation');
  const [bad] = appendQuizResult([], {
    lessonId: 'L1',
    lessonTitle: 't',
    correct: 1,
    total: 2,
    source: 'teacher',
    attemptId: 'x'.repeat(500)
  } as never);
  assert.equal((bad as { source?: string }).source, undefined);
  assert.ok(((bad as { attemptId?: string }).attemptId ?? '').length <= 80);
});

test('one simulation counts once for quest badges, progress, digest, parent report and export', () => {
  const quest = buildDailyQuest({ sessions, quizResults: simResults, today: TODAY, daysOff: [] });
  assert.equal(quest.quizzesTaken, 1);
  assert.ok(!quest.earnedBadges.some(b => b.id === 'quiz-10'));

  const card = buildProgressCard({
    sessions,
    quizResults: simResults,
    today: TODAY,
    daysOff: [],
    audience: 'student',
    guardianReportingInPlan: false
  });
  assert.equal(card.quizzes?.count, 1);
  assert.equal(card.quizzes?.total, 20);

  const digest = buildGuardianDigest({
    sessions,
    quizResults: simResults,
    today: TODAY,
    daysOff: [],
    audience: 'guardian',
    guardianReportingInPlan: true
  } as never);
  assert.equal(digest.quiz.attempts, 1);
  assert.equal(digest.quiz.total, 20);
  assert.match(guardianDigestShareText(digest, true), /اختبارات الأسبوع: 1 اختبار/);

  const report = buildPeriodReport(
    { generatedPlan: plan, quizResults: simResults } as never,
    'week',
    TODAY,
    true
  );
  assert.equal(report.quizzes?.count, 1);

  const exported = buildStudentDataExport(
    { generatedPlan: plan, quizResults: simResults } as never,
    new Date('2026-12-21T12:00:00.000Z')
  );
  assert.equal(exported.activitySummary.quizCount, 1);
});

test('dashboard records simulation and placement as one attempt in one write', () => {
  const dash = read('src/components/student/StudentDashboardView.tsx');
  assert.match(dash, /attemptId/);
  assert.match(dash, /'simulation'/);
  assert.match(dash, /'placement'/);
});

/* ---------- تركيب تحويلات الخطة بالترتيب ---------- */

test('rescue then diagnostic then final revision: no loss, duplication or cap breach', () => {
  const rescue = buildRescuePlan({ plan, today: TODAY, daysOff: [5], quizResults: weakQuiz } as never);
  const diag = buildDiagnosticPlan({ plan: rescue.plan, today: TODAY, daysOff: [5], quizResults: weakQuiz });
  const fin = buildFinalRevision({
    plan: diag.plan,
    today: TODAY,
    examDate: '2027-01-15',
    daysOff: [5],
    quizResults: weakQuiz,
    mistakeNotebook: []
  });
  // إعادة تطبيق نفس التحويلات على الناتج ما تضاعفش حاجة
  const diag2 = buildDiagnosticPlan({ plan: fin.plan, today: TODAY, daysOff: [5], quizResults: weakQuiz });
  const fin2 = buildFinalRevision({
    plan: diag2.plan,
    today: TODAY,
    examDate: '2027-01-15',
    daysOff: [5],
    quizResults: weakQuiz,
    mistakeNotebook: []
  });

  for (const p of [rescue.plan, diag.plan, fin.plan, diag2.plan, fin2.plan]) {
    const ids = p.sessions.map(s => s.id);
    assert.equal(new Set(ids).size, ids.length, 'duplicate session ids');
    assert.equal(p.sessions.filter(s => /^s\d+$/.test(s.id)).length, 40, 'original sessions lost');
    assert.equal(p.sessions.filter(s => s.isCompleted).length, 12, 'completed sessions changed');
    const load = new Map<string, number>();
    for (const s of p.sessions) {
      if (!s.isCompleted && s.date >= TODAY) load.set(s.date, (load.get(s.date) || 0) + s.durationMinutes);
    }
    for (const [day, minutes] of load) {
      assert.ok(minutes <= 120, `${day} over daily cap: ${minutes}`);
    }
  }
});

test('applying a plan transform clears the other undo snapshots', () => {
  // التراجع خارج الترتيب كان بيرجّع تواريخ تحويل تاني اتطبق بعده
  const dash = read('src/components/student/StudentDashboardView.tsx');
  for (const apply of ['handleApplyRescue', 'handleApplyDiagnostic', 'handleApplyFinalRevision']) {
    const body = dash.slice(dash.indexOf(`const ${apply}`), dash.indexOf('};', dash.indexOf(`const ${apply}`)));
    const clears = (body.match(/set\w+UndoPlan\(null\)/g) || []).length;
    assert.ok(clears >= 2, `${apply} clears ${clears} other undo snapshots`);
  }
});

/* ---------- تسريب الدرجات/الضعف على الأسطح الجديدة ---------- */

test('student surfaces carry no scores when guardian reporting is in the plan', () => {
  const card = buildProgressCard({
    sessions,
    quizResults: simResults,
    today: TODAY,
    daysOff: [],
    audience: 'student',
    guardianReportingInPlan: true
  });
  assert.equal(card.quizzes, null);
  assert.ok(!progressCardShareText(card, true).includes('20'));

  const digest = buildGuardianDigest({
    sessions,
    quizResults: simResults,
    today: TODAY,
    daysOff: [],
    audience: 'student',
    guardianReportingInPlan: true
  } as never);
  assert.equal(digest.status, 'not-allowed');
  assert.ok(!guardianDigestShareText(digest, true).includes('100'));

  const diag = buildDiagnosticPlan({ plan, today: TODAY, daysOff: [5], quizResults: weakQuiz });
  const diagView = diagnosticViewForAudience(diag, false);
  assert.ok(diagView.subjects.every(s => s.accuracyPercent === null && s.weakLessonCount === 0));
  assert.ok(diagView.proposal.every(p => p.weakPercent === undefined));
  assert.equal(diagView.unmatchedWeak.length, 0);

  const fin = buildFinalRevision({
    plan,
    today: TODAY,
    examDate: '2027-01-15',
    daysOff: [5],
    quizResults: weakQuiz,
    mistakeNotebook: []
  });
  const finView = finalRevisionViewForAudience(fin, false);
  assert.ok(finView.subjects.every(s => s.weakLessonCount === 0 && s.weightMinutes === 0));
  assert.ok(finView.blocks.every(b => b.weakPercent === undefined && b.mistakeCount === undefined));

  const notebook = notebookViewForAudience(
    [
      {
        questionId: 'q1',
        lessonId: 'L1',
        lessonTitle: 'درس',
        subject: 'math',
        prompt: 'p',
        format: 'mcq',
        options: ['a', 'b'],
        answer: 'a',
        attempts: 3,
        firstWrongAt: '2026-12-18T10:00:00.000Z',
        lastWrongAt: '2026-12-20T10:00:00.000Z',
        dueOn: TODAY
      }
    ] as never,
    TODAY,
    'student',
    true
  );
  assert.equal(notebook.countsBySubject, null);
  assert.ok(notebook.groups[0].entries.every(e => e.attempts === undefined));
});

test('teacher surfaces and search/assistant read no student results', () => {
  for (const path of [
    'src/components/teacher/TeacherWorkspace.tsx',
    'src/components/teacher/TeacherLessonReview.tsx',
    'src/lib/teacherReviewQueue.ts',
    'src/lib/questionQuality.ts',
    'src/lib/lessonSearch.ts',
    'src/lib/bookAssistant.ts'
  ]) {
    const src = read(path);
    assert.ok(
      !/quizResults|mistakeNotebook|placementDiagnostic/.test(src),
      `${path} reads student results`
    );
  }
});

test('offline pack excludes weak lessons unless the student owns the detail', () => {
  const pack = buildOfflinePack({
    metas: [],
    sessions: [],
    mistakes: [],
    quizResults: weakQuiz,
    includeWeakLessons: false,
    today: TODAY
  });
  assert.equal(pack.sourceCounts.weak, 0);
});

/* ---------- بيانات بايظة/ضخمة ---------- */

test('offline pack survives null params and absurd caps', () => {
  assert.doesNotThrow(() => buildOfflinePack(null as never));
  const pack = buildOfflinePack({ metas: [], today: TODAY, windowDays: 1e9 } as never);
  assert.ok(pack.windowEnd <= '2027-02-01', `windowEnd ${pack.windowEnd}`);
  assert.doesNotThrow(() =>
    buildOfflinePack({ metas: [], today: TODAY, windowDays: Infinity, maxFiles: Infinity } as never)
  );
});

test('grading dedupes a question repeated across lessons and survives null items', () => {
  const item = (lessonId: string) =>
    ({
      question: { id: 'q1', lessonId, prompt: 'p', format: 'mcq', options: ['a', 'b'], answer: 'a' },
      lessonId,
      lessonTitle: lessonId,
      subject: 'math',
      bookKey: 'k'
    }) as never;
  const graded = gradeSimulation([item('L1'), item('L2'), null as never], { q1: 'b' });
  assert.equal(graded.total, 1);
  assert.equal(graded.perLesson.length, 1);
  assert.equal(gradePlacement([null as never], {}).total, 0);
});

test('mistake notebook counts a duplicated outcome in one batch once', () => {
  const outcome = {
    questionId: 'q1',
    prompt: 'p',
    format: 'mcq' as const,
    options: ['a', 'b'],
    answer: 'a',
    correct: false
  };
  const list = recordQuizMistakes(
    [],
    { lessonId: 'L1', lessonTitle: 't', outcomes: [outcome, outcome] },
    new Date('2026-12-21T10:00:00.000Z')
  );
  assert.equal(list.length, 1);
  assert.equal(list[0].attempts, 1);
  assert.equal(list[0].dueOn, '2026-12-24');
});

test('longest streak over a millennia gap is arithmetic, not a day loop', () => {
  const started = Date.now();
  const best = longestStreakDays(
    [
      S(1, { isCompleted: true, completedAt: '2000-01-01' }),
      S(2, { isCompleted: true, completedAt: '9999-12-31' })
    ] as never,
    []
  );
  assert.equal(best, 1);
  assert.ok(Date.now() - started < 1000, 'gap loop too slow');
});

test('cairo day conversion stays correct across the year boundary', () => {
  assert.equal(cairoTodayIso('2026-12-31T22:30:00.000Z'), '2027-01-01');
  assert.equal(cairoTodayIso('2026-12-21T21:30:00.000Z'), '2026-12-21');
  assert.equal(cairoTodayIso('not-a-date'), '');
});

/* ---------- قواعد Firestore للحقول الجديدة ---------- */

test('firestore rules cap placement strings and the mistake notebook list', () => {
  const rules = read('firestore.rules');
  assert.match(rules, /mistakeNotebook[\s\S]{0,300}size\(\) <= 200/);
  assert.match(rules, /placementDiagnostic[\s\S]{0,500}lastAttemptAt[\s\S]{0,120}size\(\) <= 40/);
  assert.match(rules, /placementDiagnostic[\s\S]{0,700}skippedAt[\s\S]{0,120}size\(\) <= 40/);
  const rulesTests = read('rules-tests/security-regressions.test.mjs');
  assert.match(rulesTests, /mistakeNotebook/);
  assert.match(rulesTests, /placementDiagnostic/);
});

/* ---------- PWA shortcuts وأسطح جديدة ثابتة ---------- */

test('manifest shortcuts match the deep-link parser exactly', () => {
  const manifest = JSON.parse(read('public/manifest.webmanifest'));
  const urls = manifest.shortcuts.map((s: { url: string }) => s.url);
  assert.deepEqual(urls, ['/?tab=today', '/?tab=focus', '/?tab=plan', '/?tab=questions']);
  const deep = read('src/lib/deepLinks.ts');
  for (const tab of ['today', 'focus', 'plan', 'questions']) assert.ok(deep.includes(`'${tab}'`));
});

test('new cards keep touch targets and labelled controls', () => {
  for (const path of [
    'src/components/student/DailyQuestCard.tsx',
    'src/components/student/DiagnosticPlanCard.tsx',
    'src/components/student/ExamSimulationCard.tsx',
    'src/components/student/FinalRevisionCard.tsx',
    'src/components/student/MistakeNotebookCard.tsx',
    'src/components/student/OfflinePackCard.tsx',
    'src/components/student/PlacementDiagnosticCard.tsx',
    'src/components/student/BookAssistantPanel.tsx',
    'src/components/ProgressCardPanel.tsx',
    'src/components/GuardianDigestCard.tsx'
  ]) {
    const src = read(path);
    assert.ok(!/<button(?![^>]*min-h-\[44px\])(?![^>]*className=\{`[^`]*min-h)/.test(src.replace(/\n/g, ' ')) || src.includes('min-h-[44px]'), path);
    for (const img of src.match(/<img[^>]*>/g) || []) assert.match(img, /alt=/, `${path} img alt`);
    for (const input of src.match(/<input[^>]*>/g) || []) {
      assert.match(input, /aria-label=|id=/, `${path} input label`);
    }
  }
});
