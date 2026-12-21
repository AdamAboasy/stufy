import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCurriculumPlan, curriculumLessonId } from '../src/lib/curriculumPlanner.ts';
import { scheduleSpacedReviews } from '../src/lib/spacedReview.ts';
import { aggregateLessonWeakness, sessionsForWeakLesson } from '../src/lib/lessonWeakness.ts';
import { buildRescuePlan } from '../src/lib/rescuePlan.ts';
import { appendQuizResult } from '../src/lib/quizHistory.ts';
import type { StageCurriculum } from '../src/data/curriculum.ts';
import type { GeneratedPlan, QuizResult, StudySession } from '../src/types/index.ts';

/**
 * هوية الدرس على الجلسة: التوليد بيختمها، والمراجعة المتباعدة بتورثها،
 * وربط الدرس الضعيف بجلسته بالهوية الأول والعنوان بديل للخطط القديمة.
 */

// منهج صغير فيه درسين بنفس العنوان في بابين، وباب تقديري من غير قايمة دروس
const curriculum: StageCurriculum = {
  stageId: 'sec-1',
  labelAr: 'أولى ثانوي',
  labelEn: 'Grade 10',
  weeklyHours: 10,
  subjects: [
    {
      id: 'physics',
      name: 'Physics',
      nameAr: 'فيزياء',
      minutesPerLesson: 40,
      chapters: [
        {
          id: 'sec-1-physics-m1',
          titleAr: 'الحركة',
          titleEn: 'Motion',
          lessons: 2,
          lessonList: [{ title: 'السرعة', page: 5 }, { title: 'العجلة', page: 9 }]
        },
        {
          id: 'sec-1-physics-m2',
          titleAr: 'القوى',
          titleEn: 'Forces',
          lessons: 1,
          lessonList: [{ title: 'السرعة', page: 30 }]
        },
        { id: 'sec-1-physics-ch-3', titleAr: 'الطاقة', titleEn: 'Energy', lessons: 1 }
      ]
    }
  ]
};

const generated = (): GeneratedPlan =>
  buildCurriculumPlan({
    curriculum,
    examDate: '2027-03-01',
    dailyHours: 3,
    daysOff: [5],
    revisionRounds: 1,
    startDate: '2026-12-21'
  });

test('generation stamps a stable lessonId on every study session', () => {
  const plan = generated();
  const study = plan.sessions.filter(s => s.kind === 'study');
  assert.equal(study.length, 4);
  for (const s of study) assert.ok(s.lessonId, `study session without lessonId: ${s.titleAr}`);
  const ids = study.map(s => s.lessonId).sort();
  assert.deepEqual(ids, [
    curriculumLessonId('sec-1', 'physics', 'sec-1-physics-ch-3', 1),
    curriculumLessonId('sec-1', 'physics', 'sec-1-physics-m1', 1),
    curriculumLessonId('sec-1', 'physics', 'sec-1-physics-m1', 2),
    curriculumLessonId('sec-1', 'physics', 'sec-1-physics-m2', 1)
  ]);
  // درسين بنفس العنوان «السرعة» في بابين: هويتين مختلفتين
  const speed = study.filter(s => s.titleAr.includes('السرعة'));
  assert.equal(speed.length, 2);
  assert.notEqual(speed[0].lessonId, speed[1].lessonId);
  // إعادة التوليد لنفس المنهج بتدي نفس الهويات (مش مربوطة بتاريخ البداية)
  const again = buildCurriculumPlan({
    curriculum, examDate: '2027-04-01', dailyHours: 2, daysOff: [],
    revisionRounds: 0, startDate: '2027-01-04'
  });
  assert.deepEqual(
    again.sessions.filter(s => s.kind === 'study').map(s => s.lessonId).sort(),
    ids
  );
});

test('revision rounds and mock exam carry no lessonId, and nothing is undefined', () => {
  const plan = generated();
  for (const s of plan.sessions.filter(s => s.kind !== 'study')) {
    assert.equal('lessonId' in s, false, `${s.kind} session must not claim a lesson`);
  }
  // Firestore بيرفض undefined جوه الجلسات: المفتاح غايب أو قيمة حقيقية
  for (const s of plan.sessions) {
    for (const [key, value] of Object.entries(s)) {
      assert.notEqual(value, undefined, `${s.id}.${key} is undefined`);
    }
  }
});

const session = (id: string, extra: Partial<StudySession> = {}): StudySession => ({
  id, dayIndex: 0, date: '2027-01-05', chapterTitle: id, chapterTitleAr: id,
  pageFrom: 0, pageTo: 0, durationMinutes: 40, kind: 'study', roundNumber: 0,
  title: id, titleAr: id, isCompleted: false, ...extra
});

test('spaced reviews inherit the lessonId; legacy sessions stay without the key', () => {
  const plan = generated();
  const source = plan.sessions.find(s => s.kind === 'study')!;
  const { added } = scheduleSpacedReviews(plan, source, '2026-12-21', [5]);
  assert.ok(added.length > 0);
  for (const review of added) assert.equal(review.lessonId, source.lessonId);

  const legacyPlan = { ...plan, sessions: plan.sessions.map(({ lessonId: _l, ...rest }) => rest) };
  const legacySource = legacyPlan.sessions.find(s => s.kind === 'study')!;
  const legacy = scheduleSpacedReviews(legacyPlan as GeneratedPlan, legacySource, '2026-12-21', [5]);
  for (const review of legacy.added) assert.equal('lessonId' in review, false);
});

test('id match beats a title mismatch, and duplicate titles are told apart by id', () => {
  const mine = session('mine', {
    lessonId: 'sec-1|physics|sec-1-physics-m2|1',
    titleAr: 'فيزياء، القوى: عنوان اتغيّر في الخطة'
  });
  const twin = session('twin', {
    lessonId: 'sec-1|physics|sec-1-physics-m1|1',
    titleAr: 'فيزياء، الحركة: السرعة (ص 5)'
  });
  const lesson = { curriculumLessonId: mine.lessonId, lessonTitle: 'السرعة' };
  // العنوان بيطابق الجلسة التانية بس، والهوية بتطابق الأولى: الهوية تكسب
  assert.deepEqual(sessionsForWeakLesson([twin, mine], lesson).map(s => s.id), ['mine']);
});

test('legacy plans and title-only results still match by title', () => {
  const legacy = session('legacy', { titleAr: 'فيزياء، الحركة: السرعة (ص 5)' });
  // نتيجة من صفحة الأسئلة: مافيهاش هوية منهج
  assert.deepEqual(
    sessionsForWeakLesson([legacy], { lessonTitle: 'السرعة' }).map(s => s.id),
    ['legacy']
  );
  // نتيجة بهوية بس الخطة قديمة من غير lessonId على جلساتها: العنوان بديل
  assert.deepEqual(
    sessionsForWeakLesson([legacy], {
      curriculumLessonId: 'sec-1|physics|sec-1-physics-m1|1',
      lessonTitle: 'السرعة'
    }).map(s => s.id),
    ['legacy']
  );
  // ومفيش مطابقة من العدم
  assert.deepEqual(sessionsForWeakLesson([legacy], { lessonTitle: 'الكهربية' }), []);
});

test('weakness aggregation carries the curriculum identity from any attempt', () => {
  const results: QuizResult[] = [
    {
      lessonId: 'g|sec-1|physics|ar|0',
      curriculumLessonId: 'sec-1|physics|sec-1-physics-m1|1',
      lessonTitle: 'السرعة', correct: 3, total: 10, at: '2026-12-20T10:00:00Z'
    },
    // محاولة أحدث من صفحة الأسئلة من غير هوية: ما بتمسحش اللي قبلها
    {
      lessonId: 'g|sec-1|physics|ar|0',
      lessonTitle: 'السرعة', correct: 4, total: 10, at: '2026-12-21T10:00:00Z'
    }
  ];
  const [weak] = aggregateLessonWeakness(results);
  assert.equal(weak.curriculumLessonId, 'sec-1|physics|sec-1-physics-m1|1');
  assert.equal(weak.isWeak, true);
  // نتيجة من غير هوية خالص: المفتاح غايب مش undefined
  const [plain] = aggregateLessonWeakness([results[1]]);
  assert.equal('curriculumLessonId' in plain, false);
});

test('appendQuizResult records the identity only when the quiz came from a session', () => {
  const withId = appendQuizResult([], {
    lessonId: 'g|sec-1|physics|ar|0',
    curriculumLessonId: 'sec-1|physics|sec-1-physics-m1|1',
    lessonTitle: 'السرعة', correct: 3, total: 10
  });
  assert.equal(withId[0].curriculumLessonId, 'sec-1|physics|sec-1-physics-m1|1');
  const without = appendQuizResult([], {
    lessonId: 'g|sec-1|physics|ar|0', lessonTitle: 'السرعة', correct: 3, total: 10
  });
  assert.equal('curriculumLessonId' in without[0], false);
});

test('rescue pulls the weak session by identity, not its same-titled twin', () => {
  const today = '2026-12-21';
  const twin = session('twin', {
    date: '2027-01-04',
    lessonId: 'sec-1|physics|sec-1-physics-m1|1',
    titleAr: 'فيزياء، الحركة: السرعة (ص 5)'
  });
  const mine = session('mine', {
    date: '2027-01-06',
    lessonId: 'sec-1|physics|sec-1-physics-m2|1',
    titleAr: 'فيزياء، القوى: السرعة (ص 30)'
  });
  const plan = {
    id: 'p', examDate: '2027-02-01', dailyMinutes: 120,
    startDate: '2026-12-01', sessions: [twin, mine]
  } as unknown as GeneratedPlan;
  const r = buildRescuePlan({
    plan, today, daysOff: [5],
    quizResults: [{
      lessonId: 'g|sec-1|physics|ar|9',
      curriculumLessonId: mine.lessonId,
      lessonTitle: 'السرعة', correct: 2, total: 10, at: '2026-12-20T10:00:00Z'
    }]
  });
  assert.equal(r.needed, true);
  assert.deepEqual(r.placed.map(i => i.sessionId), ['mine']);
  assert.deepEqual(r.placed[0].reasons, ['weak']);
  assert.equal(r.unmatchedWeak.length, 0);
  // التوأم بنفس العنوان ما اتلمسش
  assert.equal(r.plan.sessions.find(s => s.id === 'twin')!.date, '2027-01-04');
});

test('rescue on a legacy plan (no lessonIds anywhere) still finds the weak lesson by title', () => {
  const legacy = session('legacy', {
    date: '2027-01-06',
    titleAr: 'فيزياء، الحركة: السرعة (ص 5)'
  });
  const plan = {
    id: 'p', examDate: '2027-02-01', dailyMinutes: 120,
    startDate: '2026-12-01', sessions: [legacy]
  } as unknown as GeneratedPlan;
  const r = buildRescuePlan({
    plan, today: '2026-12-21', daysOff: [5],
    quizResults: [{
      lessonId: 'g|sec-1|physics|ar|0',
      lessonTitle: 'السرعة', correct: 2, total: 10, at: '2026-12-20T10:00:00Z'
    }]
  });
  assert.deepEqual(r.placed.map(i => i.sessionId), ['legacy']);
  assert.equal(r.unmatchedWeak.length, 0);
});
