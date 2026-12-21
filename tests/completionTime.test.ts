import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  normalizeCompletedAtTime,
  toggleSessionCompletion
} from '../src/lib/spacedReview.ts';
import { analyzeReminderTiming } from '../src/lib/reminderTiming.ts';
import { buildStudentDataExport, buildArabicSummary } from '../src/lib/dataExport.ts';
import { studyActivityDays, computeStreak } from '../src/lib/streak.ts';
import { buildRescuePlan } from '../src/lib/rescuePlan.ts';
import { buildDiagnosticPlan } from '../src/lib/diagnosticPlan.ts';
import { rescheduleOverdue } from '../src/lib/reschedule.ts';
import { withSessionDoneSource } from '../src/lib/sessionSource.ts';
import type { GeneratedPlan, Student, StudySession } from '../src/types/index.ts';

const s = (id: string, date: string, extra: Partial<StudySession> = {}): StudySession => ({
  id, dayIndex: 0, date, chapterTitle: 'Ch', chapterTitleAr: 'باب',
  pageFrom: 1, pageTo: 5, durationMinutes: 40, kind: 'study', roundNumber: 0,
  title: id, titleAr: `درس ${id}`, isCompleted: false, ...extra
});
const plan = (sessions: StudySession[]): GeneratedPlan =>
  ({ id: 'p', examDate: '2027-02-01', dailyMinutes: 240, startDate: '2026-12-01', sessions } as unknown as GeneratedPlan);

const TIME = '2026-12-20T17:30:00.000Z'; // 19:30 بتوقيت القاهرة شتاءً
const NOW = new Date('2026-12-21T10:00:00Z');
const EVENING_DAYS = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-19', '2026-12-20'];

test('completing records the date as before plus the exact moment, canonically', () => {
  const r = toggleSessionCompletion(
    plan([s('a', '2026-12-20')]), 'a', '2026-12-20', [], '2026-12-20T19:30:00+02:00'
  );
  const done = r.plan.sessions.find(x => x.id === 'a')!;
  assert.equal(done.isCompleted, true);
  assert.equal(done.completedAt, '2026-12-20');
  assert.equal(done.completedAtTime, TIME);
  // المراجعات المتباعدة جلسات لسه ما اتعملتش: مالهاش لحظة إتمام
  for (const rev of r.plan.sessions.filter(x => x.spacedReviewOf === 'a')) {
    assert.equal('completedAtTime' in rev, false);
    assert.equal('completedAt' in rev, false);
  }
});

test('missing or invalid moment completes by date only, never invents an hour', () => {
  for (const bad of [undefined, null, '', '2026-12-20', 'مش وقت', '2026-02-30T10:00:00Z', '2026-12-20T25:00:00Z']) {
    const r = toggleSessionCompletion(plan([s('a', '2026-12-20')]), 'a', '2026-12-20', [], bad);
    const done = r.plan.sessions.find(x => x.id === 'a')!;
    assert.equal(done.completedAt, '2026-12-20', String(bad));
    assert.equal('completedAtTime' in done, false, String(bad));
  }
  assert.equal(normalizeCompletedAtTime(new Date(TIME)), TIME);
  assert.equal(normalizeCompletedAtTime('2026-12-20 19:30'), null);
});

test('uncompleting removes date and moment, keeps the source link', () => {
  const done = s('a', '2026-12-20', {
    isCompleted: true, completedAt: '2026-12-20', completedAtTime: TIME,
    doneAtSource: 'youtube', sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
  });
  const r = toggleSessionCompletion(plan([done]), 'a', '2026-12-21', []);
  const after = r.plan.sessions[0];
  assert.equal(after.isCompleted, false);
  assert.equal('completedAt' in after, false);
  assert.equal('completedAtTime' in after, false);
  assert.equal('doneAtSource' in after, false);
  assert.equal(after.sourceUrl, done.sourceUrl);
  assert.equal(Object.values(after).includes(undefined), false);
});

test('a stale moment on an open session is not attributed to a new completion', () => {
  const stale = s('a', '2026-12-20', { completedAtTime: '2026-12-01T08:00:00.000Z' });
  const r = toggleSessionCompletion(plan([stale]), 'a', '2026-12-20', []);
  assert.equal('completedAtTime' in r.plan.sessions.find(x => x.id === 'a')!, false);
});

test('legacy sessions without a moment keep working; day logic stays on the date', () => {
  const legacy = s('a', '2026-12-19', { isCompleted: true, completedAt: '2026-12-20' });
  // لحظة قبل نص الليل UTC بيوم: يوم النشاط هو completedAt التاريخي، مش يوم الطابع
  const timed = s('b', '2026-12-19', {
    isCompleted: true, completedAt: '2026-12-20', completedAtTime: '2026-12-19T22:30:00.000Z'
  });
  assert.deepEqual([...studyActivityDays([legacy])], ['2026-12-20']);
  assert.deepEqual([...studyActivityDays([timed])], ['2026-12-20']);
  assert.equal(computeStreak([legacy], '2026-12-20', []).current, 1);
  assert.equal(computeStreak([timed], '2026-12-20', []).current, 1);
});

test('reminder timing: session moments alone are enough, no quiz needed', () => {
  const timing = analyzeReminderTiming({
    completions: EVENING_DAYS.map(d => ({
      completedAt: d,
      completedAtTime: `${d}T17:30:00.000Z`
    })),
    restDays: [5],
    now: NOW
  });
  assert.equal(timing.status, 'ready');
  assert.equal(timing.timedDays, 6);
  assert.equal(timing.datedDays, 6);
  assert.equal(timing.suggestedTime, '17:45');
});

test('reminder timing: garbage moment falls back to the dated day, quiz stamp still counts', () => {
  const datedOnly = analyzeReminderTiming({
    completions: EVENING_DAYS.map(d => ({ completedAt: d, completedAtTime: 'بايظ' })),
    now: NOW
  });
  assert.equal(datedOnly.timedDays, 0);
  assert.equal(datedOnly.datedDays, 6);
  assert.equal(datedOnly.suggestedTime, null);

  const quizFallback = analyzeReminderTiming({
    completions: EVENING_DAYS.map(d => ({ completedAt: `${d}T17:30:00.000Z` })),
    now: NOW
  });
  assert.equal(quizFallback.timedDays, 6);
  assert.equal(quizFallback.suggestedTime, '17:45');
});

test('reminder timing: the recorded date owns the day, the moment owns the hour', () => {
  // completedAt جمعة (راحة) واللحظة خميس بالليل UTC: اليوم جمعة فبرّه حساب الساعة
  const timing = analyzeReminderTiming({
    completions: [
      ...EVENING_DAYS.map(d => ({ completedAt: d, completedAtTime: `${d}T17:30:00.000Z` })),
      { completedAt: '2026-12-18', completedAtTime: '2026-12-17T17:30:00.000Z' }
    ],
    restDays: [5],
    now: NOW
  });
  assert.equal(timing.restDayStamps, 1);
  assert.equal(timing.timedDays, 6);
});

test('plan transforms preserve the completion moment', () => {
  const done = s('done', '2026-12-18', {
    isCompleted: true, completedAt: '2026-12-18', completedAtTime: '2026-12-18T17:30:00.000Z'
  });
  const p = plan([done, s('overdue', '2026-12-18'), s('later', '2026-12-28')]);
  const kept = (next: GeneratedPlan) =>
    next.sessions.find(x => x.id === 'done')!.completedAtTime;
  assert.equal(kept(buildRescuePlan({ plan: p, today: '2026-12-21', daysOff: [5] }).plan), done.completedAtTime);
  assert.equal(kept(buildDiagnosticPlan({ plan: p, today: '2026-12-21', daysOff: [5] }).plan), done.completedAtTime);
  assert.equal(kept(rescheduleOverdue(p, '2026-12-21', { daysOff: [5] }).plan), done.completedAtTime);
  assert.equal(kept(withSessionDoneSource(p, 'done', 'centre')), done.completedAtTime);
});

test('export includes the moment and counts only valid timed completions', () => {
  const student = {
    id: 'doc1', studentId: 'STU-1', fullNameAr: 'أحمد', overallProgress: 10,
    generatedPlan: plan([
      s('a', '2026-12-20', { isCompleted: true, completedAt: '2026-12-20', completedAtTime: TIME }),
      s('b', '2026-12-19', { isCompleted: true, completedAt: '2026-12-19' }),
      s('c', '2026-12-18', { isCompleted: true, completedAt: '2026-12-18', completedAtTime: 'بايظ' }),
      s('d', '2026-12-21')
    ]),
    quizResults: []
  } as unknown as Student;
  const data = buildStudentDataExport(student, new Date(2026, 11, 21, 12));
  const exported = (data.plan as GeneratedPlan).sessions;
  assert.equal(exported.find(x => x.id === 'a')!.completedAtTime, TIME);
  assert.equal('completedAtTime' in exported.find(x => x.id === 'b')!, false);
  assert.equal(data.activitySummary.sessionsCompleted, 3);
  assert.equal(data.activitySummary.sessionsCompletedWithTime, 1);
  assert.match(buildArabicSummary(data), /متسجلة بساعة إتمامها: 1/);
});

test('wiring: dashboard stamps the click, settings read it, source label is honest', () => {
  const dash = readFileSync(new URL('../src/components/student/StudentDashboardView.tsx', import.meta.url), 'utf8');
  assert.match(dash, /now\.toISOString\(\)/);
  assert.match(dash, /toggleSessionCompletion\(/);
  const ui = readFileSync(new URL('../src/components/student/ReminderSettings.tsx', import.meta.url), 'utf8');
  assert.match(ui, /completedAtTime: s\.completedAtTime/);
  assert.match(ui, /ساعة إتمام الجلسات الجديدة واختبارات الدروس/);
  assert.match(ui, /الجلسات القديمة اللي مالهاش ساعة/);
  assert.doesNotMatch(ui, /r\.correct|r\.total|\.score/);
});

test('firestore rules guard the plan shape; teacher stays out of student docs', () => {
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.ok(rules.includes("hasAny(['generatedPlan'])"), 'generatedPlan guarded on student update');
  assert.ok(rules.includes("get('sessions', []) is list"), 'sessions must stay a list');
  const studentsBlock = rules.slice(rules.indexOf('match /students/'), rules.indexOf('match /events/'));
  assert.ok(!/teacher/i.test(studentsBlock), 'no teacher access to student docs');
});
