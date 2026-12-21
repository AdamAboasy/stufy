import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { appendQuizResult, countQuizAttempts } from '../src/lib/quizHistory.ts';
import { scrubForExport } from '../src/lib/dataExport.ts';
import { parsePackRecord, packRecordKey } from '../src/lib/offlinePacks.ts';
import { parseTimerSnapshot, restoreTimer } from '../src/lib/focus.ts';
import { analyzeReminderTiming } from '../src/lib/reminderTiming.ts';
import { rescheduleOverdue } from '../src/lib/reschedule.ts';
import { buildRescuePlan, undoRescuePlan } from '../src/lib/rescuePlan.ts';
import { buildDiagnosticPlan, undoDiagnosticPlan } from '../src/lib/diagnosticPlan.ts';
import { buildFinalRevision, undoFinalRevision } from '../src/lib/finalRevision.ts';
import { toggleSessionCompletion } from '../src/lib/spacedReview.ts';

/**
 * Testing Pass 8 — تدقيق الموقع كله: سلامة البيانات عبر ميزات الليلة،
 * الأداء، والنصوص. القواعد الثابتة: المدرس أسئلة بس وغير مرتبط
 * بالطلبة، والدرجة لولي الأمر أو الطالب حسب الباقة.
 */

const read = (path: string): string =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const TODAY = '2026-12-21';

/* ---------------- تسجيل النتائج: مصدر وعدم تكرار ---------------- */

test('recording the same attempt lesson twice does not double-count it', () => {
  const entry = {
    lessonId: 'g|physics|1',
    lessonTitle: 'الحركة',
    correct: 7,
    total: 10,
    at: '2026-12-21T18:00:00Z',
    source: 'simulation' as const,
    attemptId: 'simulation-2026-12-21T18:00:00Z-2'
  };
  const once = appendQuizResult([], entry);
  const twice = appendQuizResult(once, entry);
  assert.equal(twice.length, 1, 'same attemptId + lessonId recorded once');
  assert.equal(countQuizAttempts(twice), 1);
  // درس تاني في نفس المحاولة المختلطة بيتسجل عادي
  const other = appendQuizResult(twice, { ...entry, lessonId: 'g|physics|2' });
  assert.equal(other.length, 2);
  assert.equal(countQuizAttempts(other), 1, 'still one mixed attempt');
  // محاولة جديدة لنفس الدرس بتتسجل
  const retake = appendQuizResult(other, { ...entry, attemptId: 'simulation-later-1' });
  assert.equal(retake.length, 3);
});

test('lesson quiz results are recorded as lesson, not simulation', () => {
  const dashboard = read('src/components/student/StudentDashboardView.tsx');
  assert.ok(
    /handleQuizResult[\s\S]{0,120}'lesson'/.test(dashboard),
    'the single-lesson path passes source lesson'
  );
  assert.ok(
    !/handleQuizResult = \(result: QuizResultInput\) => handleQuizResults\(\[result\]\)/.test(dashboard),
    'lesson path must not fall through to the simulation default'
  );
});

/* ---------------- تصدير البيانات: دورات وعمق وبروتو ---------------- */

test('export scrub survives cycles, deep nesting and proto keys', () => {
  const cyclic: Record<string, unknown> = { titleAr: 'درس' };
  cyclic.self = cyclic;
  const scrubbed = scrubForExport(cyclic) as Record<string, unknown>;
  assert.equal(scrubbed.titleAr, 'درس');
  assert.ok(!('self' in scrubbed) || scrubbed.self === null, 'cycle cut, no stack overflow');
  assert.doesNotThrow(() => JSON.stringify(scrubbed));

  let deep: Record<string, unknown> = { leaf: 1 };
  for (let i = 0; i < 5000; i++) deep = { next: deep };
  assert.doesNotThrow(() => JSON.stringify(scrubForExport(deep)));

  const proto = JSON.parse('{"__proto__":{"polluted":true},"titleAr":"درس"}');
  const out = scrubForExport(proto) as Record<string, unknown>;
  assert.equal(({} as Record<string, unknown>).polluted, undefined, 'no prototype pollution');
  assert.equal(out.titleAr, 'درس');
});

/* ---------------- تخزين محلي: عزل ومسح كامل ---------------- */

test('local data wipe also clears dot-prefixed app keys', () => {
  const wipe = read('src/lib/wipeService.ts');
  assert.ok(
    wipe.includes("startsWith('ssp_')") && wipe.includes("startsWith('ssp.')"),
    'ssp.install.dismissedAt and ssp.lastError are app data too'
  );
});

test('per-student local keys encode the student id', () => {
  assert.equal(packRecordKey('a:b/c'), 'ssp_offline_pack_a%3Ab%2Fc');
  assert.equal(packRecordKey('student-1'), 'ssp_offline_pack_student-1', 'normal ids unchanged');
  const focus = read('src/components/student/FocusCard.tsx');
  assert.ok(focus.includes('encodeURIComponent(studentId)'), 'focus timer key encodes id');
  const reminder = read('src/components/student/ReminderSettings.tsx');
  assert.ok(reminder.includes('encodeURIComponent('), 'reminder dismiss key encodes id');
  const usage = read('src/lib/studentUsage.ts');
  assert.ok(usage.includes('encodeURIComponent(studentId)'), 'usage mirror key encodes id');
});

test('offline pack record caps a crafted huge url list', () => {
  const raw = JSON.stringify({
    downloadedAt: '2026-12-21T10:00:00Z',
    urls: Array.from({ length: 50000 }, (_, i) => `https://example.com/${i}.json`),
    lessonCount: 3,
    bytes: 100
  });
  const record = parsePackRecord(raw);
  assert.ok(record);
  assert.ok(record.urls.length <= 1000, `urls capped, got ${record.urls.length}`);
});

/* ---------------- مؤقت التركيز: لقطة بايظة ---------------- */

test('timer snapshot rejects absurd studied time and future saves', () => {
  const base = {
    v: 1, sessionId: 's1', phase: 'paused', mode: 'focus',
    endsAt: 0, pausedLeft: 60, totalSeconds: 1500,
    studiedMs: 60000, segmentStartedAt: null, breakMinutes: 5,
    micro: false, savedAt: 1000000
  };
  assert.ok(parseTimerSnapshot(JSON.stringify(base)));
  assert.equal(
    parseTimerSnapshot(JSON.stringify({ ...base, studiedMs: 10 ** 15 })),
    null,
    'studied time beyond a day is not a real snapshot'
  );
  const snapshot = parseTimerSnapshot(JSON.stringify(base))!;
  assert.equal(restoreTimer(snapshot, 's1', base.savedAt - 60 * 60 * 1000), null, 'future save rejected');
  assert.ok(restoreTimer(snapshot, 's1', base.savedAt + 60000));
});

/* ---------------- أداء: منسّق Intl مش بيتبني لكل طابع ---------------- */

test('reminder timing caches its Intl formatter and stays correct', () => {
  const lib = read('src/lib/reminderTiming.ts');
  const constructions = lib.match(/new Intl\.DateTimeFormat/g) || [];
  assert.equal(constructions.length, 1, 'one formatter construction site, cached by zone');
  assert.ok(/formatterCache|FORMATTERS|formatters/.test(lib), 'formatter is cached');
  const completions = Array.from({ length: 20 }, (_, i) => ({
    completedAt: new Date(Date.UTC(2026, 11, 1 + i, 16, 0)).toISOString() // 18:00 Cairo
  }));
  const out = analyzeReminderTiming({
    completions,
    restDays: [5],
    currentTime: '19:00',
    now: new Date('2026-12-21T10:00:00Z')
  });
  assert.equal(out.status, 'ready');
  assert.ok(out.suggestedTime);
});

/* ---------------- تركيب محولات الخطة بالتتابع ---------------- */

const mkSession = (i: number, date: string, extra: Record<string, unknown> = {}) => ({
  id: `s${i}`,
  lessonId: `g|physics|${i}`,
  subjectId: i % 2 ? 'arabic' : 'physics',
  subjectNameAr: i % 2 ? 'عربي' : 'فيزياء',
  title: `L${i}`,
  titleAr: `درس ${i}`,
  date,
  dayIndex: i,
  durationMinutes: 45,
  kind: 'study',
  roundNumber: 0,
  chapterTitle: 'c',
  chapterTitleAr: 'باب',
  pageFrom: 1,
  pageTo: 3,
  isCompleted: false,
  ...extra
});

test('plan transforms compose, are idempotent, and undo in reverse', () => {
  const sessions: ReturnType<typeof mkSession>[] = [];
  for (let i = 0; i < 12; i++) {
    sessions.push(mkSession(i, `2026-12-${String(10 + i).padStart(2, '0')}`,
      i < 3 ? { isCompleted: true, completedAt: `2026-12-1${i}` } : {}));
  }
  for (let i = 12; i < 40; i++) {
    const d = new Date(Date.UTC(2026, 11, 21 + (i - 12)));
    sessions.push(mkSession(i, d.toISOString().slice(0, 10)));
  }
  let plan: never = {
    id: 'p', examDate: '2027-01-18', dailyMinutes: 180,
    startDate: '2026-12-10', sessions
  } as never;
  const quiz = [0, 1, 2, 3].map(i => ({
    lessonId: `g|physics|${i}`, lessonTitle: `درس ${i}`,
    correct: 3, total: 10, at: '2026-12-20T18:00:00Z'
  })) as never[];
  const mistakes = [{
    questionId: 'q1', lessonId: 'g|physics|0', lessonTitle: 'درس 0',
    subject: 'physics', prompt: 'س', format: 'mcq', options: ['أ', 'ب'],
    answer: 'أ', attempts: 1, firstWrongAt: '2026-12-18T10:00:00Z',
    lastWrongAt: '2026-12-18T10:00:00Z', dueOn: TODAY
  }] as never[];

  const idsDates = (p: { sessions: { id: string; date: string }[] }) =>
    p.sessions.map(s => [s.id, s.date]);
  const assertSound = (p: { sessions: { id: string; date: string; isCompleted: boolean }[] }, label: string) => {
    const ids = p.sessions.map(s => s.id);
    assert.equal(new Set(ids).size, ids.length, `${label}: no duplicate session ids`);
    for (const doneId of ['s0', 's1', 's2']) {
      const done = p.sessions.find(s => s.id === doneId)!;
      assert.ok(done.isCompleted, `${label}: completed stays completed`);
    }
  };

  plan = rescheduleOverdue(plan, TODAY, { daysOff: [5] }).plan as never;
  assertSound(plan, 'reschedule');
  assert.equal(rescheduleOverdue(plan, TODAY, { daysOff: [5] }).moved, 0, 'reschedule idempotent');

  const beforeRescue = plan;
  plan = buildRescuePlan({ plan, today: TODAY, daysOff: [5], quizResults: quiz }).plan as never;
  assertSound(plan, 'rescue');
  assert.equal(
    buildRescuePlan({ plan, today: TODAY, daysOff: [5], quizResults: quiz }).changed,
    false, 'rescue idempotent'
  );

  const beforeDiag = plan;
  plan = buildDiagnosticPlan({ plan, today: TODAY, daysOff: [5], quizResults: quiz }).plan as never;
  assertSound(plan, 'diagnostic');
  assert.equal(
    buildDiagnosticPlan({ plan, today: TODAY, daysOff: [5], quizResults: quiz }).changed,
    false, 'diagnostic idempotent'
  );

  const beforeFinal = plan;
  plan = buildFinalRevision({
    plan, today: TODAY, daysOff: [5], quizResults: quiz, mistakeNotebook: mistakes
  }).plan as never;
  assertSound(plan, 'final revision');
  assert.equal(
    buildFinalRevision({ plan, today: TODAY, daysOff: [5], quizResults: quiz, mistakeNotebook: mistakes }).changed,
    false, 'final revision idempotent'
  );

  // تبديل إتمام ورجوعه ما يسيبش مراجعات يتيمة
  const target = (plan as { sessions: { id: string; isCompleted: boolean; kind: string }[] })
    .sessions.find(s => !s.isCompleted && s.kind === 'study')!;
  const on = toggleSessionCompletion(plan, target.id, TODAY, [5]);
  const off = toggleSessionCompletion(on.plan, target.id, TODAY, [5]);
  assert.deepEqual(idsDates(off.plan as never), idsDates(plan), 'toggle round-trip restores plan');

  const undoFinal = undoFinalRevision(plan, beforeFinal);
  assert.deepEqual(idsDates(undoFinal as never), idsDates(beforeFinal), 'undo final restores');
  const undoDiag = undoDiagnosticPlan(undoFinal as never, beforeDiag);
  assert.deepEqual(idsDates(undoDiag as never), idsDates(beforeDiag), 'undo diagnostic restores');
  const undoRescue = undoRescuePlan(undoDiag as never, beforeRescue);
  assert.deepEqual(idsDates(undoRescue as never), idsDates(beforeRescue), 'undo rescue restores');
});

/* ---------------- قواعد Firestore: سقف نتائج الاختبارات ---------------- */

test('firestore rules cap quizResults like the app does', () => {
  const rules = read('firestore.rules');
  assert.ok(rules.includes("hasAny(['quizResults'])"), 'quizResults guarded on student update');
  assert.ok(/quizResults', \[\]\)\.size\(\) <= 200/.test(rules), 'cap mirrors MAX_QUIZ_RESULTS');
  // المدرس مالوش مسار لمستندات الطلبة
  const studentsBlock = rules.slice(rules.indexOf('match /students/'), rules.indexOf('match /events/'));
  assert.ok(!/teacher/i.test(studentsBlock), 'no teacher access to student docs');
});

/* ---------------- نصوص وإمكانية وصول ثابتة للكروت الجديدة ---------------- */

test('new cards: no placeholder copy, labelled controls, no div buttons', () => {
  const cards = [
    'src/components/GuardianDigestCard.tsx',
    'src/components/ProgressCardPanel.tsx',
    'src/components/admin/AdminInsightsPanel.tsx',
    'src/components/student/BookAssistantPanel.tsx',
    'src/components/student/CalendarExportCard.tsx',
    'src/components/student/DailyQuestCard.tsx',
    'src/components/student/DiagnosticPlanCard.tsx',
    'src/components/student/ExamSimulationCard.tsx',
    'src/components/student/FinalRevisionCard.tsx',
    'src/components/student/FlashcardsCard.tsx',
    'src/components/student/LessonNotes.tsx',
    'src/components/student/MistakeNotebookCard.tsx',
    'src/components/student/OfflinePackCard.tsx',
    'src/components/student/PlacementDiagnosticCard.tsx',
    'src/components/student/PrayerBreaks.tsx',
    'src/components/student/StudyBuddyCard.tsx',
    'src/components/student/WeeklyChallengeCard.tsx'
  ];
  for (const card of cards) {
    const src = read(card);
    assert.ok(!/lorem|TODO|coming soon/i.test(src), `${card}: no placeholder copy`);
    assert.ok(!/<div[^>]*onClick/.test(src), `${card}: no clickable div`);
    assert.ok(!/<span[^>]*onClick/.test(src), `${card}: no clickable span`);
    assert.ok(!/dangerouslySetInnerHTML/.test(src), `${card}: no raw HTML injection`);
    const imgs = src.match(/<img(?![^>]*alt=)/g) || [];
    assert.equal(imgs.length, 0, `${card}: every img has alt`);
  }
});
