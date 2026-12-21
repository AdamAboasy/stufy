import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offlineBanner, shouldShowInstall, INSTALL_COOLDOWN_MS } from '../src/lib/offline.ts';
import { cleanPhone, emptyDraft, firstStepError, parseRegStep } from '../src/lib/registration.ts';
import { cleanPhone as parentCleanPhone, isValidPhone as parentPhoneOk } from '../src/lib/parentAccount.ts';
import { codeExpiry, codeStatusIssue } from '../src/lib/plans.ts';
import { limitNotice, questionAllowance } from '../src/lib/tierGates.ts';
import { PLAN_LIMITS } from '../src/lib/plans.ts';
import { validatePaymentRequest } from '../src/lib/paymentRequests.ts';
import { nextReminderAt } from '../src/lib/reminders.ts';
import { buildPeriodReport, formatMinutes } from '../src/lib/parentReport.ts';
import { decideSend, hasOpenSessionToday, localParts } from '../api/send-reminders.ts';

/**
 * Item J: offline/install resilience + testing pass 2.
 * Each test pins a real gap found by auditing the signup, activation,
 * plans, parent, reminder and payment flows plus the PWA offline story.
 */

/* ---------- offline banner honesty ---------- */

test('offline banner says the cached plan stays and writes queue, never that they synced', () => {
  const b = offlineBanner({ online: false, hasPendingWrites: true, wasOffline: true, isArabic: true });
  assert.equal(b?.kind, 'offline-pending');
  assert.match(b!.text, /أوفلاين/);
  assert.match(b!.text, /هيتزامن|تتزامن/);
  assert.doesNotMatch(b!.text, /اتزامن خلاص|تمت المزامنة/);
});

test('offline without pending writes still explains the cached view', () => {
  const b = offlineBanner({ online: false, hasPendingWrites: false, wasOffline: false, isArabic: true });
  assert.equal(b?.kind, 'offline');
  assert.match(b!.text, /أوفلاين/);
});

test('back online with pending writes says syncing, not synced', () => {
  const b = offlineBanner({ online: true, hasPendingWrites: true, wasOffline: true, isArabic: true });
  assert.equal(b?.kind, 'syncing');
  assert.doesNotMatch(b!.text, /كل حاجة اتزامنت/);
});

test('back online and nothing pending is the only synced claim; steady online is silent', () => {
  assert.equal(
    offlineBanner({ online: true, hasPendingWrites: false, wasOffline: true, isArabic: true })?.kind,
    'back-online'
  );
  assert.equal(offlineBanner({ online: true, hasPendingWrites: false, wasOffline: false, isArabic: true }), null);
  // A pending write while online from the start is still shown honestly.
  assert.equal(
    offlineBanner({ online: true, hasPendingWrites: true, wasOffline: false, isArabic: false })?.kind,
    'syncing'
  );
});

/* ---------- install prompt timing ---------- */

test('install prompt respects dismissal cooldown, standalone and the signup wizard', () => {
  const now = 1_800_000_000_000;
  const base = { hasPrompt: true, standalone: false, wizardOpen: false, dismissedAt: null, now };
  assert.equal(shouldShowInstall(base), true);
  assert.equal(shouldShowInstall({ ...base, hasPrompt: false }), false);
  assert.equal(shouldShowInstall({ ...base, standalone: true }), false);
  assert.equal(shouldShowInstall({ ...base, wizardOpen: true }), false);
  assert.equal(shouldShowInstall({ ...base, dismissedAt: now - 1000 }), false);
  assert.equal(shouldShowInstall({ ...base, dismissedAt: now - INSTALL_COOLDOWN_MS - 1 }), true);
  // A dismissal timestamp from the future (clock moved) does not hide it forever.
  assert.equal(shouldShowInstall({ ...base, dismissedAt: now + INSTALL_COOLDOWN_MS * 2 }), true);
});

/* ---------- signup wizard ---------- */

test('wizard step parsing rejects fractional and out-of-range steps', () => {
  assert.equal(parseRegStep('2.5'), null);
  assert.equal(parseRegStep('0'), null);
  assert.equal(parseRegStep('5'), null);
  assert.equal(parseRegStep('abc'), null);
  assert.equal(parseRegStep(null), null);
  assert.equal(parseRegStep('3'), 3);
  assert.equal(parseRegStep(4), 4);
  assert.equal(parseRegStep(2.5), null);
});

test('phone numbers typed with Arabic-Indic digits are accepted and normalized', () => {
  assert.equal(cleanPhone('٠١٠١٢٣٤٥٦٧٨'), '01012345678');
  assert.equal(parentCleanPhone('۰۱۰۱۲۳۴۵۶۷۸'), '01012345678');
  assert.equal(parentPhoneOk('٠١٠١ ٢٣٤ ٥٦٧٨'), true);
  const d = { ...emptyDraft(), stage: 'sec-3', hours: 3, nameAr: 'أحمد علي', nameEn: 'Ahmed Ali', gender: 'male' as const, phone: '٠١٠١٢٣٤٥٦٧٨', email: 'a@x.com', password: 'Str0ng!Passw0rd', password2: 'Str0ng!Passw0rd' };
  assert.equal(firstStepError(3, d), null);
});

test('signup names must be in the script each field asks for', () => {
  const d = { ...emptyDraft(), stage: 'sec-3', hours: 3, nameAr: 'أحمد Ahmed', nameEn: 'Ahmed علي', gender: 'male' as const, phone: '01012345678', email: 'a@x.com', password: 'Str0ng!Passw0rd', password2: 'Str0ng!Passw0rd' };
  assert.equal(firstStepError(3, d), 'nameAr');
  assert.equal(firstStepError(3, { ...d, nameAr: 'أحمد علي' }), 'nameEn');
});

test('plan step rejects unknown plans and durations that are not sold', () => {
  const d = { ...emptyDraft(), stage: 'sec-3', hours: 3 };
  assert.equal(firstStepError(4, { ...d, plan: 'Hacked', months: 3 }), 'plan');
  assert.equal(firstStepError(4, { ...d, plan: 'Pro', months: 2 }), 'plan');
  assert.equal(firstStepError(4, { ...d, plan: 'Pro', months: 0 }), 'plan');
  assert.equal(firstStepError(4, { ...d, plan: 'Pro', months: 3 }), null);
  assert.equal(firstStepError(4, { ...d, plan: 'Free', months: 3 }), null);
});

/* ---------- activation ---------- */

test('an expired activation code is rejected on every path, like redeemed and revoked', () => {
  assert.equal(codeStatusIssue('Active'), null);
  assert.equal(codeStatusIssue('Redeemed'), 'code-redeemed');
  assert.equal(codeStatusIssue('Revoked'), 'code-revoked');
  assert.equal(codeStatusIssue('Expired'), 'code-expired');
  assert.equal(codeStatusIssue('Whatever'), 'code-expired');
  assert.equal(codeStatusIssue(undefined), 'code-expired');
});

test('code expiry clamps to the end of a shorter month instead of spilling over', () => {
  const jan31 = new Date(2026, 0, 31, 12, 0, 0);
  const oneMonth = codeExpiry(jan31, 1);
  assert.equal(oneMonth.getMonth(), 1); // February, not March
  assert.equal(oneMonth.getDate(), 28);
  const aug31 = new Date(2026, 7, 31, 12, 0, 0);
  const sixMonths = codeExpiry(aug31, 6);
  assert.equal(sixMonths.getMonth(), 1);
  assert.equal(sixMonths.getDate(), 28);
  // Broken durations never move the expiry backwards or fractional.
  assert.equal(codeExpiry(jan31, Number.NaN).getTime(), jan31.getTime());
  assert.equal(codeExpiry(jan31, -3).getTime(), jan31.getTime());
});

/* ---------- plans / tier gates ---------- */

test('question allowance never returns NaN for a broken lesson size', () => {
  const a = questionAllowance(PLAN_LIMITS.Basic, null, Number.NaN, new Date(2026, 11, 21));
  assert.equal(a.allowed, 0);
  assert.equal(Number.isFinite(a.dailyLeft), true);
});

test('top-plan weekly exam notice has no empty next-plan sentence', () => {
  const ar = limitNotice('Elite', 'weekly', true);
  assert.match(ar, /امتحانات الأسبوع/);
  assert.doesNotMatch(ar, / {2}/);
  assert.doesNotMatch(ar, /بتديك \./);
  const en = limitNotice('Elite', 'weekly', false);
  assert.doesNotMatch(en, / {2}/);
});

/* ---------- payment requests ---------- */

const payment = (extra: Record<string, unknown> = {}) => ({
  studentId: 's1',
  studentName: 'Ahmed',
  email: 'a@x.com',
  plan: 'Pro' as const,
  months: 3,
  priceEgp: 90,
  wallet: 'Vodafone Cash: 0100',
  screenshot: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
  ...extra
});

test('payment validation reports the real problem first', () => {
  // A duration that is not sold is a months problem, not "plan not sellable".
  assert.deepEqual(validatePaymentRequest(payment({ months: 2, priceEgp: 0 })), { ok: false, error: 'months-invalid' });
  assert.deepEqual(validatePaymentRequest(payment({ months: 2.5 })), { ok: false, error: 'months-invalid' });
  // An empty or non-base64 screenshot payload is not a proof image.
  assert.deepEqual(validatePaymentRequest(payment({ screenshot: 'data:image/jpeg;base64,' })), { ok: false, error: 'screenshot-format' });
  assert.deepEqual(validatePaymentRequest(payment({ screenshot: 'data:image/jpeg;base64,!!!not-base64!!!' })), { ok: false, error: 'screenshot-format' });
  // The admin must see who paid.
  assert.deepEqual(validatePaymentRequest(payment({ studentName: '  ' })), { ok: false, error: 'student-missing' });
  assert.equal(validatePaymentRequest(payment()).ok, true);
});

test('payment note is capped so one request cannot bloat the document', () => {
  const r = validatePaymentRequest(payment({ note: 'x'.repeat(5000) }));
  assert.equal(r.ok, true);
  if (r.ok) assert.equal((r.data.note || '').length, 500);
});

/* ---------- reminders ---------- */

test('next reminder preview skips today when today already got its reminder', () => {
  const now = new Date(2026, 11, 21, 18, 0, 0); // Monday 18:00, reminder at 19:00
  const settings = { enabled: true, time: '19:00', restDays: [] as number[], lastSentOn: '2026-12-21' };
  const next = nextReminderAt(settings, now);
  assert.equal(next?.getDate(), 22);
  // Without a send today, today 19:00 is still the preview.
  assert.equal(nextReminderAt({ ...settings, lastSentOn: '2026-12-20' }, now)?.getDate(), 21);
});

test('reminder cron survives a broken stored timezone instead of dying for everyone', () => {
  const parts = localParts(new Date('2026-12-21T17:00:00Z'), 'Not/AZone');
  assert.match(parts.iso, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(parts.minutes >= 0 && parts.minutes < 1440, true);
  assert.equal(parts.weekday >= 0 && parts.weekday <= 6, true);
});

test('reminder cron does not nudge a student who already finished today', () => {
  const fields = {
    generatedPlan: {
      mapValue: {
        fields: {
          sessions: {
            arrayValue: {
              values: [
                { mapValue: { fields: { date: { stringValue: '2026-12-21' }, isCompleted: { booleanValue: true } } } },
                { mapValue: { fields: { date: { stringValue: '2026-12-22' }, isCompleted: { booleanValue: false } } } }
              ]
            }
          }
        }
      }
    }
  };
  assert.equal(hasOpenSessionToday(fields as never, '2026-12-21'), false);
  assert.equal(hasOpenSessionToday(fields as never, '2026-12-22'), true);
  assert.equal(hasOpenSessionToday({} as never, '2026-12-21'), false);
  // The shared decision itself is unchanged.
  assert.equal(
    decideSend({ enabled: true, time: '19:00', restDays: [], lastSentOn: '', iso: '2026-12-21', minutes: 19 * 60, weekday: 1, hasSession: false }).reason,
    'no-session'
  );
});

/* ---------- parent report ---------- */

test('parent report clamps broken minutes and quiz numbers instead of printing them', () => {
  const student = {
    generatedPlan: {
      sessions: [
        { date: '2026-12-21', isCompleted: true, durationMinutes: -50, titleAr: 'رياضيات، الباب', title: 'Math' },
        { date: '2026-12-21', isCompleted: true, durationMinutes: 40, titleAr: 'رياضيات، الباب', title: 'Math' }
      ]
    },
    quizResults: [{ at: '2026-12-21T10:00:00.000Z', correct: 9, total: 5 }]
  };
  const r = buildPeriodReport(student as never, 'day', '2026-12-21', true);
  assert.equal(r.minutes, 40);
  assert.equal(r.quizzes?.percent, 100);
  assert.equal(r.quizzes?.correct, 5);
  assert.equal(formatMinutes(Number.NaN, true), '0 دقيقة');
  assert.equal(formatMinutes(-30, false), '0 min');
});
