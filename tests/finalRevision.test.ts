import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFinalRevision,
  finalRevisionViewForAudience,
  undoFinalRevision
} from '../src/lib/finalRevision.ts';
import type {
  GeneratedPlan,
  MistakeEntry,
  QuizResult,
  StudySession
} from '../src/types/index.ts';

// النهارده الاتنين 2026-12-21، والجمعة يوم راحة، والامتحان بعد ٢٨ يوم
const TODAY = '2026-12-21';
const EXAM = '2027-01-18';

const s = (
  id: string,
  date: string,
  min = 40,
  extra: Partial<StudySession> = {}
): StudySession => ({
  id, dayIndex: 0, date, chapterTitle: id, chapterTitleAr: id, pageFrom: 0, pageTo: 0,
  durationMinutes: min, kind: 'study', roundNumber: 0, title: id, titleAr: id,
  isCompleted: false, ...extra
});
const plan = (sessions: StudySession[], dailyMinutes = 180, examDate = EXAM): GeneratedPlan =>
  ({ id: 'p', examDate, dailyMinutes, startDate: '2026-12-01', sessions } as unknown as GeneratedPlan);
const quiz = (
  lessonId: string,
  lessonTitle: string,
  correct: number,
  total = 10,
  extra: Partial<QuizResult> = {}
): QuizResult => ({ lessonId, lessonTitle, correct, total, at: '2026-12-20T10:00:00Z', ...extra });
const mistake = (questionId: string, extra: Partial<MistakeEntry> = {}): MistakeEntry => ({
  questionId,
  lessonId: 'g|sec-3|physics|ar|1',
  lessonTitle: 'الحركة',
  subject: 'physics',
  prompt: 'سؤال',
  format: 'mcq',
  options: ['أ', 'ب'],
  answer: 'أ',
  attempts: 1,
  firstWrongAt: '2026-12-18T10:00:00Z',
  lastWrongAt: '2026-12-18T10:00:00Z',
  dueOn: '2026-12-21',
  ...extra
});

const physics = { subjectId: 'physics', subjectNameAr: 'الفيزياء' };
const arabic = { subjectId: 'arabic', subjectNameAr: 'العربي' };

test('allocation weights: remaining, overdue, weak lessons and due mistakes', () => {
  const p = plan([
    s('p1', '2026-12-19', 60, physics), // متأجلة
    s('p2', '2027-01-10', 60, physics),
    s('a1', '2027-01-12', 60, arabic)
  ]);
  const r = buildFinalRevision({
    plan: p, today: TODAY, daysOff: [5],
    quizResults: [quiz('g|sec-3|physics|ar|1', 'الحركة', 4)],
    mistakeNotebook: [mistake('q1'), mistake('q2', { dueOn: '2027-01-05' })]
  });
  const phys = r.subjects.find(x => x.subjectId === 'physics')!;
  const ar = r.subjects.find(x => x.subjectId === 'arabic')!;
  assert.equal(r.mode, 'active');
  assert.equal(phys.remainingMinutes, 120);
  assert.equal(phys.overdueMinutes, 60);
  assert.equal(phys.weakLessonCount, 1);
  assert.equal(phys.dueMistakeCount, 1);
  assert.equal(phys.activeMistakeCount, 2);
  // 120 متبقي + 30 وزن متأجل + 45 درس ضعيف + 15 سؤال مستحق
  assert.equal(phys.weightMinutes, 210);
  assert.equal(ar.weightMinutes, 60);
  assert.ok(phys.allocatedMinutes > ar.allocatedMinutes);
  assert.equal(
    phys.allocatedMinutes + ar.allocatedMinutes,
    r.freeCapacityMinutes
  );
  assert.ok(phys.focusDays.length > ar.focusDays.length);
});

test('rest days respected, exam day excluded, daily cap honoured', () => {
  const p = plan([
    s('p-rev', '2027-01-14', 60, { ...physics, kind: 'revision', roundNumber: 1 }),
    s('a-rev', '2027-01-14', 60, { ...arabic, kind: 'revision', roundNumber: 1 }),
    s('p-study', '2026-12-22', 60, physics)
  ], 120);
  const r = buildFinalRevision({ plan: p, today: TODAY, daysOff: [5] });
  assert.equal(r.windowEnd, '2027-01-17');
  for (const day of r.days) {
    assert.ok(day.date < EXAM, `exam day leaked: ${day.date}`);
    if (day.isRestDay) assert.equal(day.blocks.length, 0);
    else assert.ok(day.totalMinutes <= day.capMinutes, `${day.date} over cap`);
  }
  // الجمعة راحة فعلًا في النافذة
  assert.equal(r.days.find(d => d.date === '2026-12-25')!.isRestDay, true);
  assert.equal(r.days.find(d => d.date === '2027-01-15')!.isRestDay, true);
  // جلسة الدراسة الثابتة ما اتحركتش
  assert.equal(r.plan.sessions.find(x => x.id === 'p-study')!.date, '2026-12-22');
});

test('mock placement seven and two days before, no duplicate of existing', () => {
  const p = plan([s('p1', '2026-12-22', 60, physics)]);
  const r = buildFinalRevision({ plan: p, today: TODAY, daysOff: [5] });
  assert.deepEqual(r.mockDates, ['2027-01-11', '2027-01-16']);
  assert.equal(r.plan.sessions.filter(x => x.kind === 'mock').length, 2);
  // إعادة التشغيل على الخطة بعد التطبيق ما بتكررش التجريبي
  const again = buildFinalRevision({ plan: r.plan, today: TODAY, daysOff: [5] });
  assert.equal(again.plan.sessions.filter(x => x.kind === 'mock').length, 2);
  assert.deepEqual(again.mockDates, ['2027-01-11', '2027-01-16']);
  // تجريبي الخطة الأصلي في نفس اليوم بيمنع نسخة تانية
  const withMock = plan([
    s('p1', '2026-12-22', 60, physics),
    s('cs-mock', '2027-01-16', 90, { kind: 'mock', roundNumber: 2 })
  ]);
  const r2 = buildFinalRevision({ plan: withMock, today: TODAY, daysOff: [5] });
  assert.equal(r2.plan.sessions.filter(x => x.kind === 'mock' && x.date === '2027-01-16').length, 1);
});

test('mock skipped honestly on rest day or without capacity', () => {
  // الامتحان السبت 2027-01-23: التجريبي الأول السبت 16 والتاني الخميس 21،
  // ولو السبت راحة كمان فالأول بيتحسب متخطي بصراحة
  const p = plan([s('p1', '2026-12-22', 60, physics)], 180, '2027-01-23');
  const r = buildFinalRevision({ plan: p, today: TODAY, daysOff: [5, 6] });
  assert.ok(r.mockSkipped.some(m => m.targetDate === '2027-01-16' && m.reason === 'rest-day'));
  assert.ok(r.mockDates.includes('2027-01-21'));
  // يوم مليان على آخره: التجريبي ما بيتحطش فوق السقف
  const full = plan([
    s('big', '2027-01-11', 180, physics),
    s('big2', '2027-01-16', 180, physics)
  ], 180);
  const r2 = buildFinalRevision({ plan: full, today: TODAY, daysOff: [5] });
  assert.equal(r2.mockDates.length, 0);
  assert.equal(r2.mockSkipped.filter(m => m.reason === 'no-capacity').length, 2);
});

test('buffer day before exam is light: no new lessons, half cap', () => {
  const p = plan([
    s('p-rev', '2027-01-10', 60, { ...physics, kind: 'revision', roundNumber: 1 }),
    s('p-done', '2026-12-18', 60, {
      ...physics, isCompleted: true, lessonId: 'sec-3|physics|ch1|1', titleAr: 'الحركة'
    })
  ], 180);
  const r = buildFinalRevision({
    plan: p, today: TODAY, daysOff: [5],
    quizResults: [quiz('g|sec-3|physics|ar|1', 'الحركة', 3, 10, {
      curriculumLessonId: 'sec-3|physics|ch1|1'
    })]
  });
  const buffer = r.days.find(d => d.date === '2027-01-17')!;
  assert.equal(buffer.isBufferDay, true);
  assert.equal(buffer.capMinutes, 90);
  assert.ok(buffer.totalMinutes <= 90);
  for (const block of buffer.blocks) {
    assert.notEqual(block.kind, 'mock');
    assert.ok(block.minutes <= 90);
  }
  // مفيش جلسة دراسة جديدة على يوم التخفيف في الخطة المقترحة
  assert.equal(
    r.plan.sessions.filter(x => x.date === '2027-01-17' && x.kind === 'study' && !x.isCompleted).length,
    0
  );
});

test('no loss and no duplication of incomplete sessions', () => {
  const sessions = [
    s('p-rev', '2027-01-14', 60, { ...physics, kind: 'revision', roundNumber: 1 }),
    s('p-overdue-rev', '2026-12-19', 45, { ...physics, kind: 'revision', roundNumber: 1 }),
    s('p-study', '2026-12-23', 60, physics),
    s('a-study', '2026-12-24', 60, arabic),
    s('done', '2026-12-18', 60, { ...physics, isCompleted: true }),
    s('after-exam', '2027-01-20', 60, { ...physics, kind: 'revision', roundNumber: 1 })
  ];
  const p = plan(sessions, 180);
  const r = buildFinalRevision({ plan: p, today: TODAY, daysOff: [5] });
  const ids = r.plan.sessions.map(x => x.id);
  for (const original of sessions) {
    assert.equal(ids.filter(id => id === original.id).length, 1, original.id);
  }
  assert.equal(new Set(ids).size, ids.length);
  // اللي بعد الامتحان واللي خلص ثابتين
  assert.equal(r.plan.sessions.find(x => x.id === 'after-exam')!.date, '2027-01-20');
  assert.equal(r.plan.sessions.find(x => x.id === 'done')!.date, '2026-12-18');
  // المتأجلة اتقرّبت لليوم أو بعده
  assert.ok(r.plan.sessions.find(x => x.id === 'p-overdue-rev')!.date >= TODAY);
});

test('weak lesson gets spaced-shape review once; unmatched weak is honest', () => {
  const p = plan([
    s('p-done', '2026-12-18', 60, {
      ...physics, isCompleted: true, lessonId: 'sec-3|physics|ch1|1', titleAr: 'الحركة'
    })
  ]);
  const input = {
    plan: p, today: TODAY, daysOff: [5],
    quizResults: [
      quiz('g|sec-3|physics|ar|1', 'الحركة', 3, 10, { curriculumLessonId: 'sec-3|physics|ch1|1' }),
      quiz('g|sec-3|chemistry|ar|3', 'الاتزان الكيميائي', 2)
    ]
  };
  const r = buildFinalRevision(input);
  const added = r.plan.sessions.filter(x => x.id.startsWith('final-') && x.kind === 'revision');
  assert.equal(added.length, 1);
  assert.equal(added[0].spacedReviewOf, 'p-done');
  assert.equal(added[0].lessonId, 'sec-3|physics|ch1|1');
  assert.equal(added[0].durationMinutes, 21); // 35% من 60
  assert.equal(r.unmatchedWeak.length, 1);
  assert.equal(r.unmatchedWeak[0].lessonTitle, 'الاتزان الكيميائي');
  // إعادة التشغيل ما بتضيفش نسخة تانية
  const again = buildFinalRevision({ ...input, plan: r.plan });
  assert.equal(
    again.plan.sessions.filter(x => x.id === added[0].id).length,
    1
  );
});

test('mistake retry slot is a proposal block, not a plan session', () => {
  const p = plan([s('p1', '2026-12-22', 60, physics)]);
  const r = buildFinalRevision({
    plan: p, today: TODAY, daysOff: [5],
    mistakeNotebook: [mistake('q1'), mistake('q2'), mistake('q3', { dueOn: '2027-01-10' })]
  });
  const slot = r.blocks.find(b => b.kind === 'mistake-retry')!;
  assert.ok(slot);
  assert.equal(slot.mistakeCount, 2);
  assert.equal(slot.minutes, 10);
  assert.equal(r.plan.sessions.some(x => x.id === slot.sessionId), false);
});

test('overflow is honest when nothing fits', () => {
  // سقف صغير وكل الأيام مليانة بجلسات ثابتة
  const sessions: StudySession[] = [];
  for (let i = 0; i < 28; i++) {
    const date = new Date(Date.parse(`${TODAY}T00:00:00Z`) + i * 86_400_000)
      .toISOString().slice(0, 10);
    sessions.push(s(`fill-${i}`, date, 60, physics));
  }
  sessions.push(s('p-rev', '2027-01-14', 60, { ...physics, kind: 'revision', roundNumber: 1 }));
  const r = buildFinalRevision({ plan: plan(sessions, 60), today: TODAY, daysOff: [5] });
  assert.ok(r.notFitted.length > 0);
  assert.ok(r.overflowMinutes > 0);
  // الجلسة اللي ما لقتش مكان فضلت في معادها، ما ضاعتش
  assert.equal(r.plan.sessions.find(x => x.id === 'p-rev')!.date, '2027-01-14');
});

test('phases: no-date, too-early, preview, active, exam-week, done', () => {
  const base = [s('p1', '2026-12-22', 60, physics)];
  const noDate = buildFinalRevision({
    plan: plan(base, 180, ''), today: TODAY, daysOff: [5]
  });
  assert.equal(noDate.mode, 'no-date');
  assert.equal(noDate.changed, false);
  assert.equal(noDate.days.length, 0);

  const early = buildFinalRevision({
    plan: plan(base, 180, '2027-03-01'), today: TODAY, daysOff: [5]
  });
  assert.equal(early.mode, 'too-early');
  assert.equal(early.days.length, 0);

  // ٤٠ يوم: معاينة مبكرة موسومة، والتوزيع موجود
  const preview = buildFinalRevision({
    plan: plan(base, 180, '2027-01-30'), today: TODAY, daysOff: [5]
  });
  assert.equal(preview.mode, 'preview');
  assert.equal(preview.phase, 'normal');
  assert.ok(preview.days.length > 0);

  const active = buildFinalRevision({ plan: plan(base), today: TODAY, daysOff: [5] });
  assert.equal(active.mode, 'active');
  assert.equal(active.phase, 'final-revision');

  const examWeek = buildFinalRevision({
    plan: plan(base, 180, '2026-12-26'), today: TODAY, daysOff: [5]
  });
  assert.equal(examWeek.mode, 'active');
  assert.equal(examWeek.phase, 'exam-week');
  assert.equal(examWeek.bufferDate, '2026-12-25');

  const done = buildFinalRevision({
    plan: plan(base, 180, '2026-12-20'), today: TODAY, daysOff: [5]
  });
  assert.equal(done.mode, 'done');
  assert.equal(done.changed, false);
});

test('audience gating strips weakness detail from the shape itself', () => {
  const p = plan([
    s('p-done', '2026-12-18', 60, {
      ...physics, isCompleted: true, lessonId: 'sec-3|physics|ch1|1', titleAr: 'الحركة'
    }),
    s('p1', '2026-12-22', 60, physics)
  ]);
  const r = buildFinalRevision({
    plan: p, today: TODAY, daysOff: [5],
    quizResults: [
      quiz('g|sec-3|physics|ar|1', 'الحركة', 3, 10, { curriculumLessonId: 'sec-3|physics|ch1|1' }),
      quiz('g|sec-3|chemistry|ar|3', 'الاتزان الكيميائي', 2)
    ],
    mistakeNotebook: [mistake('q1')]
  });
  const view = finalRevisionViewForAudience(r, false);
  for (const subject of view.subjects) {
    assert.equal(subject.weakLessonCount, 0);
    assert.equal(subject.dueMistakeCount, 0);
    assert.equal(subject.activeMistakeCount, 0);
    assert.equal(subject.weightMinutes, 0);
    assert.equal(subject.allocatedMinutes, 0);
  }
  for (const block of [...view.blocks, ...view.notFitted]) {
    assert.equal(block.weakPercent, undefined);
    assert.equal(block.mistakeCount, undefined);
  }
  assert.equal(view.unmatchedWeak.length, 0);
  // الاقتراح نفسه لسه موجود بكلام عام
  assert.equal(view.days.length, r.days.length);
  assert.equal(view.blocks.length, r.blocks.length);
  // نسخة صاحب التفاصيل زي ما هي
  assert.equal(finalRevisionViewForAudience(r, true), r);
});

test('undo restores dates, drops uncompleted additions, keeps later work', () => {
  const p = plan([
    s('p-rev', '2027-01-14', 60, { ...physics, kind: 'revision', roundNumber: 1 }),
    s('p-done', '2026-12-18', 60, {
      ...physics, isCompleted: true, lessonId: 'sec-3|physics|ch1|1', titleAr: 'الحركة'
    })
  ]);
  const r = buildFinalRevision({
    plan: p, today: TODAY, daysOff: [5],
    quizResults: [quiz('g|sec-3|physics|ar|1', 'الحركة', 3, 10, {
      curriculumLessonId: 'sec-3|physics|ch1|1'
    })]
  });
  assert.equal(r.changed, true);
  // الطالب خلّص جلسة مقترحة بعد التطبيق: دي بتفضل
  const worked: GeneratedPlan = {
    ...r.plan,
    sessions: r.plan.sessions.map(x =>
      x.id.startsWith('final-') && x.kind === 'revision' ? { ...x, isCompleted: true } : x
    )
  };
  const undone = undoFinalRevision(worked, p);
  assert.equal(undone.sessions.find(x => x.id === 'p-rev')!.date, '2027-01-14');
  assert.equal(undone.sessions.some(x => x.id.startsWith('final-mock-')), false);
  assert.equal(
    undone.sessions.filter(x => x.id.startsWith('final-') && x.isCompleted).length,
    1
  );
});

test('malformed input never throws and never invents a plan', () => {
  const junk = buildFinalRevision({
    plan: null, today: 'مش تاريخ', daysOff: [9, -1, 2.5] as number[],
    quizResults: [null, { lessonId: '' }] as unknown as QuizResult[],
    mistakeNotebook: [null, { questionId: '' }] as unknown as MistakeEntry[]
  });
  assert.equal(junk.mode, 'no-date');
  assert.equal(junk.changed, false);

  const p = plan([
    s('bad-min', '2026-12-22', Number.NaN, physics),
    s('neg', '2026-12-23', -50, physics),
    { ...s('no-date-session', '2026-12-24', 60, physics), date: '2026-02-30' },
    s('dup', '2027-01-14', 40, { ...physics, kind: 'revision', roundNumber: 1 }),
    s('dup', '2027-01-14', 40, { ...arabic, kind: 'revision', roundNumber: 1 })
  ], Number.NaN);
  const r = buildFinalRevision({
    plan: p, today: TODAY, daysOff: null,
    quizResults: [quiz('g|sec-3|physics|ar|1', 'الحركة', 99, 10)],
    mistakeNotebook: [mistake('q1', { dueOn: 'بايظ' })]
  });
  assert.equal(r.mode, 'active');
  for (const day of r.days) {
    assert.ok(Number.isFinite(day.totalMinutes));
    assert.ok(day.totalMinutes >= 0);
  }
  // جلستين بنفس الـid: الاتنين موجودين، ولا واحدة ضاعت
  assert.equal(r.plan.sessions.filter(x => x.id === 'dup').length, 2);
});
