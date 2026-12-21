import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { offlineBanner, shouldShowInstall, INSTALL_COOLDOWN_MS } from '../src/lib/offline.ts';
import { computeStreak, streakMessage, studyActivityDays } from '../src/lib/streak.ts';
import { decideReminder, nextReminderAt, reminderBody } from '../src/lib/reminders.ts';
import { decideSend, hasOpenSessionToday } from '../api/send-reminders.ts';
import { buildPrintableWeek, weeklyShareText } from '../src/lib/printableWeek.ts';
import { rescheduleOverdue, overdueSessions } from '../src/lib/reschedule.ts';
import { buildRescuePlan, undoRescuePlan } from '../src/lib/rescuePlan.ts';
import { appendQuizResult } from '../src/lib/quizHistory.ts';
import { aggregateLessonWeakness, sessionsForWeakLesson } from '../src/lib/lessonWeakness.ts';
import { computeEarlyWarning, earlyWarningMessage } from '../src/lib/earlyWarning.ts';
import { buildExamCountdown } from '../src/lib/examCountdown.ts';
import { deriveStats, withDerivedStats } from '../src/lib/studentStats.ts';
import { parseSessionSourceUrl } from '../src/lib/sessionSource.ts';

/**
 * Testing Pass 5 — زوايا مختلفة عن الجولات اللي فاتت: أوفلاين وservice
 * worker، بيانات بايظة/قديمة (fuzz خفيف)، عربي/RTL وصيغ جمع، موبايل
 * ٣٦٠px ثابت، تذكير وسلسلة وإنقاذ×إعادة تخطيط، وأداء على خطط كبيرة.
 * كل bug هنا اختباره اتكتب الأول وفشل قبل الإصلاح.
 */

const read = (path: string): string =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const S = (id: string, date: string, extra: Record<string, unknown> = {}) =>
  ({
    id,
    date,
    dayIndex: 0,
    durationMinutes: 40,
    isCompleted: false,
    kind: 'study',
    title: id,
    titleAr: id,
    ...extra
  }) as never;

const planOf = (sessions: unknown[], extra: Record<string, unknown> = {}) =>
  ({
    sessions,
    dailyMinutes: 120,
    examDate: '2027-02-01',
    startDate: '2026-12-01',
    ...extra
  }) as never;

/* ---------- أوفلاين: جدول القرار كله ---------- */

test('offline banner decision table is exhaustive and honest in both languages', () => {
  const kinds = new Map<string, string | null>();
  for (const online of [false, true])
    for (const pending of [false, true])
      for (const wasOffline of [false, true])
        for (const isArabic of [false, true]) {
          const b = offlineBanner({ online, hasPendingWrites: pending, wasOffline, isArabic });
          kinds.set(`${online}/${pending}/${wasOffline}/${isArabic}`, b?.kind ?? null);
          if (!online) assert.match(b!.text, isArabic ? /أوفلاين/ : /offline/i);
          if (pending) assert.doesNotMatch(b!.text, /كل حاجة اتزامنت|everything is synced/);
          if (b?.kind === 'back-online') assert.equal(pending, false);
        }
  assert.equal(kinds.get('true/false/false/true'), null); // أونلاين عادي: صمت
  assert.equal(kinds.get('false/true/true/true'), 'offline-pending');
  assert.equal(kinds.get('true/true/false/true'), 'syncing');
  assert.equal(kinds.get('true/false/true/true'), 'back-online');
});

test('install prompt boundaries: exact cooldown shows, broken clocks never hide it forever', () => {
  const now = 1_800_000_000_000;
  const base = { hasPrompt: true, standalone: false, wizardOpen: false, dismissedAt: null, now };
  assert.equal(shouldShowInstall({ ...base, dismissedAt: now - INSTALL_COOLDOWN_MS }), true);
  assert.equal(shouldShowInstall({ ...base, dismissedAt: now - INSTALL_COOLDOWN_MS + 1 }), false);
  assert.equal(shouldShowInstall({ ...base, dismissedAt: 0 }), true);
  // ساعة بايظة (now مش رقم) ما تحبسش الشريط للأبد
  assert.equal(shouldShowInstall({ ...base, dismissedAt: now - 1000, now: Number.NaN }), true);
});

test('service worker never caches error pages, survives malformed push, and only opens same-origin urls', () => {
  const sw = read('public/sw.js');
  // صفحة خطأ من السيرفر ما تتخزنش مكان الصفحة الرئيسية
  assert.match(sw, /res\.ok[\s\S]{0,200}c\.put\('\/'/);
  // payload مش كائن (null/نص) ما يوقعش معالج الـpush
  assert.match(sw, /typeof payload !== 'object'/);
  // رابط الإشعار لازم يكون على نفس الدومين، ومقارنة الـorigin دقيقة مش startsWith
  assert.doesNotMatch(sw, /client\.url\.startsWith\(self\.location\.origin\)/);
  assert.match(sw, /new URL\(client\.url\)\.origin === self\.location\.origin/);
  assert.match(sw, /safeNotificationUrl|sameOrigin/);
  // الكاش ما يلمسش api ولا ملف البناء ولا طلبات بره الدومين
  assert.match(sw, /startsWith\('\/api\/'\)/);
  assert.match(sw, /'\/build\.json'/);
  assert.match(sw, /url\.origin !== self\.location\.origin/);
});

test('postbuild refreshes the .next copy instead of leaving a stale build behind', () => {
  const postbuild = read('scripts/postbuild.ts');
  assert.doesNotMatch(postbuild, /if \(!fs\.existsSync\('\.next'\)\)/);
});

test('pending-writes flag resets when the student subscription ends or errors', () => {
  const svc = read('src/lib/studentsService.ts');
  const body = svc.slice(svc.indexOf('subscribeStudentById'));
  // من غير ده البانر يفضل يقول «بتتزامن» للأبد بعد خروج/خطأ
  assert.match(body, /setPendingWrites\(false\)/);
});

test('install prompt survives a prompt() that throws (already-used event)', () => {
  const src = read('src/components/InstallPrompt.tsx');
  assert.match(src, /await deferred\.prompt\(\)\.catch|deferred\.prompt\(\)\.catch/);
});

/* ---------- بيانات بايظة: مكتبات نقية ما تقعش ولا تعلّق ---------- */

test('streak survives malformed sessions and daysOff', () => {
  assert.equal(computeStreak(null as never, '2026-12-21').current, 0);
  assert.equal(computeStreak('nope' as never, '2026-12-21').current, 0);
  const info = computeStreak(
    [null, S('a', '2026-12-21', { isCompleted: true }), { isCompleted: true }] as never,
    '2026-12-21',
    null as never
  );
  assert.equal(info.current, 1);
  assert.equal(studyActivityDays(undefined as never).size, 0);
});

test('reminder decision never sends on a broken clock or legacy settings', () => {
  const settings = { enabled: true, time: '19:00', restDays: [] as number[] };
  assert.equal(decideReminder({ settings, now: new Date(Number.NaN), hasSession: true }).send, false);
  assert.equal(
    decideReminder({
      settings: { enabled: true, time: '19:00' } as never,
      now: new Date(2026, 11, 21, 19, 30),
      hasSession: true
    }).send,
    true
  );
  assert.equal(decideReminder({ settings: null as never, now: new Date(), hasSession: true }).send, false);
  // المعاينة عند لحظة التذكير بالظبط ما توعدش ببكرة وهي بتتبعت دلوقتي
  const at = nextReminderAt(settings, new Date(2026, 11, 21, 19, 0, 0));
  assert.equal(at?.getDate(), 21);
  // عنوان فاضي ما يسيبش «النهاردة: » معلقة
  assert.doesNotMatch(reminderBody('   ', true), /:\s*$/);
  assert.ok(reminderBody('x'.repeat(500), false).length < 200);
});

test('reminder cron decision and session scan survive malformed stored data', () => {
  const base = {
    enabled: true, time: '19:00', restDays: [] as number[], lastSentOn: '',
    iso: '2026-12-21', minutes: 19 * 60, weekday: 1, hasSession: true
  };
  assert.equal(decideSend({ ...base, minutes: Number.NaN }).send, false);
  assert.equal(decideSend({ ...base, weekday: Number.NaN }).send, false);
  assert.equal(hasOpenSessionToday(null as never, '2026-12-21'), false);
  assert.equal(
    hasOpenSessionToday(
      { generatedPlan: { mapValue: { fields: { sessions: { arrayValue: { values: [null] } } } } } } as never,
      '2026-12-21'
    ),
    false
  );
  // إشعار الطالب الإنجليزي ما يبقاش dir rtl/lang ar
  const api = read('api/send-reminders.ts');
  assert.match(api, /dir: isArabic \? 'rtl' : 'ltr'/);
});

test('printable week survives malformed sessions, duplicate ids and infinite minutes', () => {
  assert.equal(buildPrintableWeek('nope' as never, '2026-12-21').isEmpty, true);
  assert.equal(buildPrintableWeek(null as never, 'garbage').isEmpty, true);
  const week = buildPrintableWeek(
    [
      S('a', '2026-12-21', { durationMinutes: Number.POSITIVE_INFINITY }),
      S('a', '2026-12-21'), // نفس الـid: ما تتطبعش مرتين ولا تعمل key مكرر
      S('b', '2026-12-21', { durationMinutes: -30 }),
      null,
      S('c', '2026-02-31')
    ] as never,
    '2026-12-21'
  );
  assert.equal(week.totalSessions, 2);
  assert.ok(Number.isFinite(week.totalMinutes));
  assert.ok(week.totalMinutes >= 0);
  assert.equal(weeklyShareText(null as never, { isArabic: true }).includes('خطة الأسبوع'), true);
});

test('printable week across the year boundary names both years', () => {
  // السبت ٢٠٢٦-١٢-٢٦ لحد الجمعة ٢٠٢٧-٠١-٠١
  const week = buildPrintableWeek([S('a', '2026-12-31')] as never, '2026-12-31');
  assert.equal(week.start, '2026-12-26');
  assert.equal(week.end, '2027-01-01');
  const text = weeklyShareText(week, { isArabic: true });
  assert.match(text, /٢٠٢٦|2026/);
  assert.match(text, /٢٠٢٧|2027/);
});

test('reschedule never loses a session to duplicate ids or broken numbers', () => {
  const plan = planOf([
    S('dup', '2026-12-20'), // متأجلة
    S('dup', '2026-12-22'), // جاية بنفس الـid: كانت بتختفي
    S('x', '2026-12-22')
  ]);
  const r = rescheduleOverdue(plan, '2026-12-21', { daysOff: [] });
  assert.equal(r.plan.sessions.length, 3);

  const broken = planOf(
    [
      S('a', '2026-12-20', { durationMinutes: Number.NaN }),
      S('b', '2026-12-20', { durationMinutes: -500 }),
      S('c', '2026-12-20', { durationMinutes: Number.POSITIVE_INFINITY }),
      null,
      { date: '2026-12-20', isCompleted: false },
      S('d', 'garbage')
    ],
    { dailyMinutes: Number.POSITIVE_INFINITY }
  );
  const r2 = rescheduleOverdue(broken, '2026-12-21', { daysOff: [] });
  assert.equal(r2.plan.sessions.length, 6);
  // تاريخ النهارده بايظ: الخطة ترجع زي ما هي من غير ما تقع
  assert.equal(rescheduleOverdue(plan, 'garbage', { daysOff: [] }).moved, 0);
  assert.deepEqual(overdueSessions({ sessions: null } as never, '2026-12-21'), []);
  assert.equal(rescheduleOverdue(plan, '2026-12-21', null as never).plan.sessions.length, 3);
});

test('rescue plan counts duplicate-id sessions separately and undo matches by occurrence', () => {
  const plan = planOf(
    [S('dup', '2026-12-18'), S('dup', '2026-12-19'), S('y', '2026-12-21')],
    { dailyMinutes: 60 }
  );
  const r = buildRescuePlan({ plan, today: '2026-12-21', daysOff: [] });
  // الجلستين المتأجلين كل واحدة ٤٠ دقيقة وسقف اليوم ٦٠: ما يتحطوش في يوم واحد
  // ويتحسبوا ٤٠ بس
  assert.equal(r.placed.length, 2);
  for (const day of r.days) assert.ok(day.totalMinutes <= 60, `${day.date} over cap`);
  assert.equal(r.plan.sessions.length, 3);

  const before = planOf([S('dup', '2026-12-18'), S('dup', '2026-12-19')]);
  const current = planOf([S('dup', '2026-12-21'), S('dup', '2026-12-22')]);
  const undone = undoRescuePlan(current, before);
  assert.deepEqual(
    undone.sessions.map(s => s.date).sort(),
    ['2026-12-18', '2026-12-19']
  );

  // مدخلات بايظة ما تقعش
  assert.equal(buildRescuePlan(null as never).needed, false);
  assert.equal(
    buildRescuePlan({ plan, today: '2026-12-21', daysOff: 'x' as never }).plan.sessions.length,
    3
  );
  const neg = buildRescuePlan({
    plan: planOf([S('a', '2026-12-18', { durationMinutes: -100 }), S('b', '2026-12-21')], {
      dailyMinutes: 60
    }),
    today: '2026-12-21',
    daysOff: []
  });
  for (const day of neg.days) assert.ok(day.totalMinutes >= 0);
});

test('rescue then reschedule keeps every session, off rest days and before the exam', () => {
  const sessions = [
    S('a', '2026-12-17'), S('b', '2026-12-18'), S('c', '2026-12-21'),
    S('d', '2026-12-22'), S('e', '2026-12-23'), S('f', '2026-12-24'),
    S('mock', '2026-12-30', { kind: 'mock' })
  ];
  const plan = planOf(sessions, { dailyMinutes: 80, examDate: '2027-01-05' });
  const rescue = buildRescuePlan({ plan, today: '2026-12-21', daysOff: [5] });
  const after = rescheduleOverdue(rescue.plan, '2026-12-21', { daysOff: [5] });
  assert.equal(after.plan.sessions.length, sessions.length);
  assert.deepEqual(
    after.plan.sessions.map(s => s.id).sort(),
    sessions.map(s => (s as { id: string }).id).sort()
  );
  for (const s of after.plan.sessions) {
    if (s.id === 'mock') assert.equal(s.date, '2026-12-30');
    else assert.ok(s.date < '2027-01-05', `${s.id} on/after exam`);
    // الجمعة (5) يوم راحة: مفيش جلسة متحركة تقع عليها
    const wd = new Date(`${s.date}T00:00:00Z`).getUTCDay();
    if (s.date >= '2026-12-21') assert.notEqual(wd, 5, `${s.id} on rest day`);
  }
});

test('quiz history never stores NaN/Infinity or correct above total', () => {
  const out = appendQuizResult(
    null,
    { lessonId: 'l', lessonTitle: 'x', correct: 9, total: 5 } as never,
    new Date('2026-12-21T00:00:00Z')
  );
  assert.equal(out[0].correct, 5);
  const broken = appendQuizResult(
    [],
    { lessonId: 'l', lessonTitle: 'x', correct: Number.NaN, total: Number.POSITIVE_INFINITY } as never,
    new Date(Number.NaN)
  );
  assert.ok(Number.isFinite(broken[0].correct));
  assert.ok(Number.isFinite(broken[0].total));
  assert.ok(!Number.isNaN(Date.parse(broken[0].at)));
  assert.equal(appendQuizResult([], null as never).length, 0);
});

test('lesson weakness survives a huge result list and unifies padded lesson ids', () => {
  const many = Array.from({ length: 200_000 }, () => ({
    lessonId: 'l', lessonTitle: 'درس', correct: 1, total: 5, at: '2026-12-21T00:00:00Z'
  }));
  const agg = aggregateLessonWeakness(many as never);
  assert.equal(agg.length, 1);
  assert.equal(agg[0].attempts, 200_000);
  const padded = aggregateLessonWeakness([
    { lessonId: ' l ', lessonTitle: 'درس', correct: 1, total: 5, at: '2026-12-21T00:00:00Z' },
    { lessonId: 'l', lessonTitle: 'درس', correct: 2, total: 5, at: '2026-12-21T01:00:00Z' }
  ] as never);
  assert.equal(padded.length, 1);
  assert.equal(padded[0].attempts, 2);
  assert.deepEqual(sessionsForWeakLesson(null as never, { lessonTitle: 'درس' }), []);
  assert.deepEqual(sessionsForWeakLesson([null] as never, null as never), []);
});

test('early warning counts a long stop exactly and survives malformed input', () => {
  const w = computeEarlyWarning({
    sessions: [
      S('a', '2020-01-01', { isCompleted: true, completedAt: '2020-01-01' }),
      S('b', '2026-12-21')
    ] as never,
    today: '2026-12-21',
    daysOff: []
  });
  // من ٢٠٢٠-٠١-٠٢ لحد ٢٠٢٦-١٢-٢١ شامل: أكتر بكتير من سقف الـ٤٠٠ القديم
  assert.ok(w.studyDaysSinceActivity > 2000, `got ${w.studyDaysSinceActivity}`);
  assert.equal(computeEarlyWarning(null as never).hasPlan, false);
  assert.equal(
    computeEarlyWarning({
      sessions: [S('a', '2026-12-21')] as never,
      today: '2026-12-21',
      daysOff: 'x' as never,
      activityDates: {} as never
    }).hasPlan,
    true
  );
  // جلسة بدقايق سالبة مش «أصغر خطوة»
  const step = computeEarlyWarning({
    sessions: [
      S('neg', '2026-12-21', { durationMinutes: -500 }),
      S('real', '2026-12-21', { durationMinutes: 30 })
    ] as never,
    today: '2026-12-21',
    daysOff: []
  }).nextStep;
  assert.equal(step?.sessionId, 'real');
});

test('exam countdown survives malformed input numbers and subject names', () => {
  const c = buildExamCountdown({
    today: '2026-12-21',
    examDate: '2027-01-20',
    unscheduledLessons: Number.POSITIVE_INFINITY,
    sessions: [
      S('a', '2026-12-22', { subjectId: 'm', subjectNameAr: 42 }),
      S('b', '2026-12-22', { subjectId: 'n', subjectNameAr: null })
    ] as never
  });
  assert.ok(Number.isFinite(c.unscheduledLessons));
  assert.equal(buildExamCountdown(null as never).phase, 'no-date');
});

test('session source url accepts a bare host:port and rejects non-strings', () => {
  assert.equal(parseSessionSourceUrl('example.com:8080/lesson').ok, true);
  assert.equal(parseSessionSourceUrl(42 as never).ok, false);
  assert.equal(parseSessionSourceUrl('javascript:alert(1)').ok, false);
});

/* ---------- عربي: صيغ الجمع والأرقام وbidi ---------- */

test('arabic plural forms are right at 1, 2, 3-10 and 11+', () => {
  const msg = (n: number) =>
    streakMessage(
      { current: n, activeToday: true, atRisk: false, freezeUsed: false, freezeDate: null, lastActiveDate: null },
      true
    );
  assert.match(msg(1), /يوم واحد/);
  assert.match(msg(2), /يومين/);
  assert.match(msg(5), /5 أيام/);
  assert.match(msg(11), /11 يوم\./);
  assert.doesNotMatch(msg(11), /أيام/);

  const warning = {
    status: 'stopped', severity: 'high', hasPlan: true, planCompleted: false,
    isStopped: true, isBehind: true, studyDaysSinceActivity: 11, lastActiveDate: '2026-12-10',
    neverStarted: false, overdueSessions: 11, dueSessions: 20, behindPercent: 55, nextStep: null
  } as never;
  const text = earlyWarningMessage(warning, 'student', true);
  assert.match(text, /11 يوم مذاكرة/);
  assert.match(text, /11 جلسة فايتة/);

  const week = buildPrintableWeek([S('a', '2026-12-21', { durationMinutes: 2 })] as never, '2026-12-21');
  assert.match(weeklyShareText(week, { isArabic: true }), /دقيقتين/);
});

test('tonight components: no em dashes in copy, arabic percent sign, bidi-safe titles', () => {
  const files = [
    'src/components/EarlyWarningCard.tsx',
    'src/components/LessonWeaknessCard.tsx',
    'src/components/student/ExamCountdownCard.tsx',
    'src/components/student/RescuePlanCard.tsx',
    'src/components/student/SessionSourceRow.tsx',
    'src/components/student/PrintableWeek.tsx',
    'src/components/OfflineBanner.tsx',
    'src/components/InstallPrompt.tsx'
  ];
  for (const file of files) {
    const src = read(file)
      .replace(/\/\*[\s\S]*?\*\//g, '') // التعليقات بره النص المعروض
      .replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(src, /—/, `${file} has an em dash in rendered copy`);
  }
  // علامة النسبة العربية في الفروع العربية
  assert.doesNotMatch(read('src/components/student/RescuePlanCard.tsx'), /آخر اختبار \$\{weakPercent\}%/);
  assert.match(read('src/components/LessonWeaknessCard.tsx'), /isArabic \? '٪' : '%'/);
  // عنوان جلسة إنجليزي جوّه كارت عربي ما يتقلبش
  assert.match(read('src/components/student/RescuePlanCard.tsx'), /dirProps\(isArabic \? item\.titleAr : item\.title\)/);
  // مضيف الرابط جوّه جملة عربية معزول bidi
  assert.match(read('src/components/student/SessionSourceRow.tsx'), /<bdi>/);
  // صيغة «بعد يوم/يومين» في كارت العد التنازلي
  assert.doesNotMatch(
    read('src/components/student/ExamCountdownCard.tsx'),
    /بعد \$\{c\.daysUntilFinalRevision\} يوم/
  );
  // محاولات ١١+ بصيغة المفرد
  assert.match(read('src/components/LessonWeaknessCard.tsx'), /محاولة/);
  assert.doesNotMatch(read('src/components/LessonWeaknessCard.tsx'), /: `\$\{n\} محاولات`\n/);
});

/* ---------- موبايل ٣٦٠px وإمكانية وصول (ثابت) ---------- */

test('tonight components fit 360px: no fixed wide widths, touch targets and icon labels', () => {
  const files = [
    'src/components/EarlyWarningCard.tsx',
    'src/components/LessonWeaknessCard.tsx',
    'src/components/student/ExamCountdownCard.tsx',
    'src/components/student/RescuePlanCard.tsx',
    'src/components/student/SessionSourceRow.tsx',
    'src/components/student/PrintableWeek.tsx',
    'src/components/OfflineBanner.tsx',
    'src/components/InstallPrompt.tsx'
  ];
  for (const file of files) {
    const src = read(file);
    for (const m of src.matchAll(/\bw-\[(\d+)px\]/g)) {
      assert.ok(Number(m[1]) <= 360, `${file} fixed width ${m[1]}px overflows 360px`);
    }
    for (const m of src.matchAll(/\bmin-w-\[(\d+)px\]/g)) {
      assert.ok(Number(m[1]) <= 360, `${file} min-width ${m[1]}px overflows 360px`);
    }
    // كل زرار لمسه ٤٤ على الأقل
    for (const m of src.matchAll(/<button[\s\S]*?className=\{?(?:"([^"]*)"|`([^`]*)`)/g)) {
      const cls = m[1] || m[2] || '';
      assert.match(cls, /min-h-\[44px\]|h-11|min-h-11/, `${file} button under 44px: ${cls}`);
    }
  }
  // الزرار الأيقونة الوحيد (إغلاق التثبيت) ليه اسم
  assert.match(read('src/components/InstallPrompt.tsx'), /aria-label=\{isArabic \? 'إغلاق' : 'Dismiss'\}/);
});

/* ---------- أداء: خطط كبيرة ما تجمّدش ---------- */

test('large plans stay fast enough on the pure libs', () => {
  const iso = (d: number) => new Date(Date.UTC(2026, 0, 1 + d)).toISOString().slice(0, 10);
  const sessions = Array.from({ length: 1500 }, (_, i) => S(`s${i}`, iso(i % 300)));
  const quiz = Array.from({ length: 200 }, (_, i) => ({
    lessonId: `l${i}`, lessonTitle: `درس غير موجود ${i}`, correct: 1, total: 5,
    at: '2026-12-20T00:00:00Z'
  }));
  const started = Date.now();
  const r = buildRescuePlan({
    plan: planOf(sessions, { examDate: '2027-06-01' }),
    today: '2026-12-21',
    daysOff: [5],
    quizResults: quiz as never
  });
  const elapsed = Date.now() - started;
  assert.equal(r.unmatchedWeak.length, 200);
  // قبل الإصلاح كانت ~١٠٠٠ms على الجهاز ده (تطبيع عنوان كل جلسة لكل درس)
  assert.ok(elapsed < 500, `rescue weak matching took ${elapsed}ms`);
});

/* ---------- الأخطر: تعليق لا نهائي (آخر اختبار عشان ما يوقفش اللي قبله) ---------- */

test('derived stats never hang or crash on malformed student docs', () => {
  const stats = deriveStats(
    { sessions: [S('a', 'NaN-NaN-NaN', { isCompleted: true })] } as never,
    'garbage'
  );
  assert.equal(stats.studyStreakDays, 0);
  assert.equal(deriveStats({ sessions: 'nope' } as never, '2026-12-21').totalSessions, 0);
  const mixed = deriveStats(
    {
      sessions: [
        null,
        S('a', '2026-12-21', { isCompleted: true, durationMinutes: Number.POSITIVE_INFINITY }),
        S('b', '2026-12-21', { isCompleted: true, durationMinutes: -60 })
      ]
    } as never,
    '2026-12-21'
  );
  assert.ok(Number.isFinite(mixed.totalHoursStudied));
  assert.ok(mixed.totalHoursStudied >= 0);
  assert.equal(withDerivedStats(null as never, '2026-12-21'), null);
});
