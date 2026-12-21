import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rescheduleOverdue, overdueSessions } from '../src/lib/reschedule.ts';
import type { GeneratedPlan, StudySession } from '../src/types/index.ts';

const s = (id: string, date: string, min = 40, done = false): StudySession => ({
  id, dayIndex: 0, date, chapterTitle: id, chapterTitleAr: id, pageFrom: 0, pageTo: 0,
  durationMinutes: min, kind: 'study', roundNumber: 0, title: id, titleAr: id, isCompleted: done
});
const plan = (sessions: StudySession[], dailyMinutes = 120): GeneratedPlan =>
  ({ id: 'p', examDate: '2026-12-20', dailyMinutes, sessions } as unknown as GeneratedPlan);

test('moves overdue sessions into free capacity without overloading a day', () => {
  const p = plan([s('a', '2026-12-04'), s('b', '2026-12-05'), s('c', '2026-12-07', 90), s('d', '2026-12-08', 40)]);
  const r = rescheduleOverdue(p, '2026-12-07');
  assert.equal(r.moved, 2);
  assert.equal(r.unplaced, 0);
  const per = new Map<string, number>();
  for (const x of r.plan.sessions) per.set(x.date, (per.get(x.date) || 0) + x.durationMinutes);
  for (const v of per.values()) assert.ok(v <= 120);
  assert.equal(overdueSessions(r.plan, '2026-12-07').length, 0);
  assert.equal(r.plan.sessions.length, 4);
});

test('never schedules on days that are not already study days, nor after exam', () => {
  const p = plan([s('a', '2026-12-01'), s('b', '2026-12-09')]);
  const r = rescheduleOverdue(p, '2026-12-07');
  assert.equal(r.plan.sessions.find(x => x.id === 'a')!.date, '2026-12-09');
});

test('reports sessions that cannot fit instead of dropping them', () => {
  const p = plan([s('a', '2026-12-01', 100), s('b', '2026-12-09', 100)], 100);
  const r = rescheduleOverdue(p, '2026-12-07');
  assert.equal(r.unplaced, 1);
  assert.equal(r.plan.sessions.length, 2);
  // المتأجل بياخد الأولوية في إعادة الترتيب، واللي ملوش مكان بيتحسب ويفضل ظاهر
  assert.equal(r.plan.sessions.find(x => x.id === 'a')!.date, '2026-12-09');
  assert.equal(r.plan.sessions.find(x => x.id === 'b')!.date, '2026-12-09');
});

test('packed plan: overdue lesson goes first and future sessions shift later', () => {
  // كل يوم مليان 60 من سقف 100، فالمتأجل (60) ملوش مساحة فاضية
  const p = plan([s('a', '2026-12-01', 60), s('b', '2026-12-07', 60), s('c', '2026-12-08', 60)], 100);
  const r = rescheduleOverdue(p, '2026-12-07', { daysOff: [] });
  assert.equal(r.unplaced, 0);
  assert.equal(r.plan.sessions.find(x => x.id === 'a')!.date, '2026-12-07');
  assert.equal(r.plan.sessions.find(x => x.id === 'b')!.date, '2026-12-08');
  assert.equal(r.plan.sessions.find(x => x.id === 'c')!.date, '2026-12-09');
  const per = new Map<string, number>();
  for (const x of r.plan.sessions) per.set(x.date, (per.get(x.date) || 0) + x.durationMinutes);
  for (const v of per.values()) assert.ok(v <= 100);
});

test('repacking respects rest days and never crosses the exam date', () => {
  // 2026-12-09 أربعاء (3) يوم راحة، فالجلسة المتزحزحة بتروح الخميس
  const p = plan([s('a', '2026-12-01', 60), s('b', '2026-12-07', 60), s('c', '2026-12-08', 60)], 100);
  const r = rescheduleOverdue(p, '2026-12-07', { daysOff: [3] });
  assert.equal(r.unplaced, 0);
  assert.equal(r.plan.sessions.find(x => x.id === 'c')!.date, '2026-12-10');
  for (const x of r.plan.sessions) assert.ok(x.date < '2026-12-20');
});

test('without known rest days, repacking stays on original plan days', () => {
  const p = plan([s('a', '2026-12-01', 60), s('b', '2026-12-07', 60), s('c', '2026-12-08', 60)], 100);
  const r = rescheduleOverdue(p, '2026-12-07');
  // مفيش يوم جديد يتخترع: جلسة واحدة هتفضل من غير مكان ومتحسوبة
  assert.equal(r.unplaced, 1);
  assert.equal(r.plan.sessions.length, 3);
});

test('no-op when nothing is overdue; completed sessions untouched', () => {
  const p = plan([s('a', '2026-12-01', 40, true), s('b', '2026-12-09')]);
  const r = rescheduleOverdue(p, '2026-12-07');
  assert.equal(r.moved, 0);
  assert.equal(r.plan, p);
});
