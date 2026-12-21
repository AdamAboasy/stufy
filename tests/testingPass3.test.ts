import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offlineBanner } from '../src/lib/offline.ts';
import { scheduleSpacedReviews } from '../src/lib/spacedReview.ts';
import { buildExamCountdown } from '../src/lib/examCountdown.ts';
import { rescheduleOverdue } from '../src/lib/reschedule.ts';
import { buildRescuePlan } from '../src/lib/rescuePlan.ts';
import { customQuestionFields } from '../src/lib/reviewMerge.ts';
import type { GeneratedPlan, StudySession } from '../src/types/index.ts';

const s = (id: string, date: string, min = 40, extra: Partial<StudySession> = {}): StudySession => ({
  id, dayIndex: 0, date, chapterTitle: id, chapterTitleAr: id, pageFrom: 0, pageTo: 0,
  durationMinutes: min, kind: 'study', roundNumber: 0, title: id, titleAr: id,
  isCompleted: false, ...extra
});
const plan = (sessions: StudySession[], dailyMinutes = 60, examDate = ''): GeneratedPlan =>
  ({ id: 'p', examDate, dailyMinutes, startDate: '2026-12-01', sessions } as unknown as GeneratedPlan);

/* بانر الأوفلاين: كتابة عادية أونلاين مش معناها «النت رجع» */

test('syncing while never offline does not claim the connection came back', () => {
  const ar = offlineBanner({ online: true, hasPendingWrites: true, wasOffline: false, isArabic: true });
  assert.equal(ar?.kind, 'syncing');
  assert.doesNotMatch(ar!.text, /رجع النت/);
  const en = offlineBanner({ online: true, hasPendingWrites: true, wasOffline: false, isArabic: false });
  assert.doesNotMatch(en!.text, /Back online/);
  // وبعد قطع فعلي، النص بيقول إن النت رجع زي ما هو
  const back = offlineBanner({ online: true, hasPendingWrites: true, wasOffline: true, isArabic: true });
  assert.match(back!.text, /رجع النت/);
});

/* حلقات تواريخ غير محدودة: تاريخ امتحان فاضي/بعيد جدًا ما يجمّدش الشاشة */

test('spaced review with no exam date and every day off skips fast instead of scanning to 9999', () => {
  const source = s('a', '2026-12-21', 60, { isCompleted: true });
  const started = Date.now();
  const r = scheduleSpacedReviews(plan([source]), source, '2026-12-21', [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(r.skipped, 3);
  assert.equal(r.added.length, 0);
  assert.ok(Date.now() - started < 2000, 'must not scan millennia of days');
});

test('exam countdown with a far-future exam date counts study days without a day-by-day scan', () => {
  const started = Date.now();
  const r = buildExamCountdown({
    today: '2026-12-21', examDate: '9999-12-31', sessions: [], daysOff: [5]
  });
  assert.equal(r.studyDaysLeft, 2496076);
  assert.ok(Date.now() - started < 2000, 'must not scan millennia of days');
});

test('reschedule repack with a far-future exam date does not build millennia of days', () => {
  const p = plan(
    [s('a', '2026-12-01', 60), s('b', '2026-12-21', 60), s('c', '2026-12-22', 60)],
    100,
    '9999-12-31'
  );
  const started = Date.now();
  const r = rescheduleOverdue(p, '2026-12-21', { daysOff: [] });
  assert.equal(r.unplaced, 0);
  assert.equal(r.plan.sessions.length, 3);
  assert.ok(Date.now() - started < 2000, 'must not scan millennia of days');
});

test('rescue displacement search with a far-future exam and no study days ends as overflow, fast', () => {
  const p = plan(
    [s('overdue', '2026-12-18', 60), s('incumbent', '2026-12-22', 60)],
    60,
    '9999-12-31'
  );
  const started = Date.now();
  const r = buildRescuePlan({ plan: p, today: '2026-12-21', daysOff: [0, 1, 2, 3, 4, 5, 6] });
  assert.equal(r.needed, true);
  assert.ok(Date.now() - started < 2000, 'must not scan millennia of days');
});

/* سؤال المدرس المضاف: أي كتابة فوق مستنده لازم تحافظ عليه */

test('custom question fields survive a rewrite, and non-custom reviews add nothing', () => {
  const question = { id: 'l#t-1', lessonId: 'l', format: 'mcq', prompt: 'س؟', answer: 'أ' };
  assert.deepEqual(
    customQuestionFields({ custom: true, question } as never),
    { custom: true, question }
  );
  assert.deepEqual(customQuestionFields({ custom: false } as never), {});
  assert.deepEqual(customQuestionFields(null), {});
  assert.deepEqual(customQuestionFields({ custom: true } as never), {});
});
