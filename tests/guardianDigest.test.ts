import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGuardianDigest,
  guardianDigestShareText,
  type GuardianDigestInput
} from '../src/lib/guardianDigest.ts';
import type { MistakeEntry, QuizResult, StudySession } from '../src/types/index.ts';

// 2026-12-21 الاتنين، فالأسبوع السبت 19 لحد الجمعة 25، واللي قبله 12 لحد 18،
// واللي بعده السبت 26 لحد الجمعة 2027-01-01
const TODAY = '2026-12-21';

const s = (id: string, date: string, extra: Partial<StudySession> = {}): StudySession => ({
  id, dayIndex: 0, date, chapterTitle: id, chapterTitleAr: id, pageFrom: 0, pageTo: 0,
  durationMinutes: 40, kind: 'study', roundNumber: 0, title: id, titleAr: id,
  isCompleted: false, ...extra
});

const done = (id: string, date: string, extra: Partial<StudySession> = {}) =>
  s(id, date, { isCompleted: true, completedAt: date, ...extra });

const baseSessions = (): StudySession[] => [
  done('before', '2026-12-17', { durationMinutes: 90, subjectNameAr: 'عربي' }),
  done('a', '2026-12-19', { durationMinutes: 40, subjectNameAr: 'فيزياء' }),
  done('b', '2026-12-20', { durationMinutes: 50, subjectNameAr: 'كيمياء' }),
  done('c', '2026-12-21', { durationMinutes: 30, subjectNameAr: 'فيزياء' }),
  s('d', '2026-12-22', { subjectNameAr: 'أحياء' }),
  s('e', '2026-12-23', { subjectNameAr: 'أحياء' }),
  // الأسبوع الجاي: اللي خلص منه ما يدخلش التركيز
  s('f', '2026-12-26', { durationMinutes: 60, subjectNameAr: 'فيزياء' }),
  s('g', '2026-12-27', { durationMinutes: 30, subjectNameAr: 'فيزياء' }),
  s('h', '2026-12-28', { durationMinutes: 45, subjectNameAr: 'كيمياء' }),
  done('i', '2026-12-29', { durationMinutes: 45, subjectNameAr: 'كيمياء' }),
  s('far', '2027-01-05', { subjectNameAr: 'عربي' })
];

const baseQuiz = (): QuizResult[] => [
  // الأسبوع اللي فات: 5 صح من 10 = 50٪
  { lessonId: 'l-motion', lessonTitle: 'الحركة', correct: 1, total: 5, at: '2026-12-15T10:00:00.000Z' },
  { lessonId: 'l-force', lessonTitle: 'القوى', correct: 4, total: 5, at: '2026-12-16T10:00:00.000Z' },
  // الأسبوع ده: 6 صح من 10 = 60٪، والحركة آخرها 40٪ فهي الدرس الضعيف
  { lessonId: 'l-motion', lessonTitle: 'الحركة', correct: 2, total: 5, at: '2026-12-20T10:00:00.000Z' },
  { lessonId: 'l-force', lessonTitle: 'القوى', correct: 4, total: 5, at: '2026-12-21T10:00:00.000Z' }
];

const mistake = (id: string, extra: Partial<MistakeEntry> = {}): MistakeEntry => ({
  questionId: id, lessonId: 'l-motion', lessonTitle: 'الحركة', subject: 'physics',
  prompt: `سؤال ${id}`, format: 'mcq', options: ['أ', 'ب'], answer: 'ب',
  attempts: 1, firstWrongAt: '2026-12-18T10:00:00.000Z',
  lastWrongAt: '2026-12-18T10:00:00.000Z', dueOn: '2026-12-21', ...extra
});

const baseMistakes = (): MistakeEntry[] => [
  mistake('q-due'),
  mistake('q-later', { dueOn: '2026-12-24' }),
  mistake('q-mastered-week', { masteredAt: '2026-12-20T10:00:00.000Z' }),
  mistake('q-mastered-old', { masteredAt: '2026-12-10T10:00:00.000Z' })
];

const build = (extra: Partial<GuardianDigestInput> = {}) =>
  buildGuardianDigest({
    sessions: baseSessions(),
    quizResults: baseQuiz(),
    mistakeNotebook: baseMistakes(),
    today: TODAY,
    daysOff: [5],
    planStartDate: '2026-12-17',
    audience: 'guardian',
    guardianReportingInPlan: true,
    studentName: 'آدم',
    stageLabel: 'الصف الثالث الثانوي',
    ...extra
  });

test('aggregates the Sat-Fri week, next week focus, mistakes and warning', () => {
  const digest = build();
  assert.equal(digest.status, 'ready');
  assert.equal(digest.weekStart, '2026-12-19');
  assert.equal(digest.weekEnd, '2026-12-25');
  assert.equal(digest.nextWeekStart, '2026-12-26');
  assert.equal(digest.nextWeekEnd, '2027-01-01');
  assert.deepEqual([digest.weekDone, digest.weekTotal, digest.minutesStudied], [3, 5, 120]);
  // 19 و20 و21، والجمعة 18 راحة محايدة فجلسة 17 بتكمل السلسلة لأربعة
  assert.equal(digest.streakDays, 4);
  assert.deepEqual(
    [digest.quiz.attempts, digest.quiz.correct, digest.quiz.total, digest.quiz.percent],
    [2, 6, 10, 60]
  );
  assert.equal(digest.previousQuiz.percent, 50);
  assert.equal(digest.quizTrendPoints, 10);
  assert.deepEqual(digest.weakLessons, [
    { lessonTitle: 'الحركة', latestPercent: 40, attempts: 2 }
  ]);
  assert.deepEqual(digest.mistakes, { active: 2, due: 1, mastered: 2, masteredThisWeek: 1 });
  assert.equal(digest.earlyWarning?.status, 'ok');
  assert.deepEqual(
    digest.nextWeekFocus.map(row => [row.nameAr, row.sessions, row.minutes]),
    [['فيزياء', 2, 90], ['كيمياء', 1, 45]]
  );
  assert.deepEqual([digest.nextWeekSessions, digest.nextWeekMinutes], [3, 135]);
  // مستحق دفتر الأخطاء بيسبق الدرس الضعيف في الخطوة المقترحة
  assert.match(digest.suggestedActionAr, /دفتر الأخطاء المستحقة/);
});

test('trend is honest: no previous data means no comparison, either way', () => {
  const noPrevious = build({ quizResults: baseQuiz().slice(2) });
  assert.equal(noPrevious.quiz.percent, 60);
  assert.equal(noPrevious.previousQuiz.percent, null);
  assert.equal(noPrevious.quizTrendPoints, null);
  assert.match(guardianDigestShareText(noPrevious, true), /مفيش مقارنة/);

  const noCurrent = build({ quizResults: baseQuiz().slice(0, 2) });
  assert.equal(noCurrent.quiz.percent, null);
  assert.equal(noCurrent.previousQuiz.percent, 50);
  assert.equal(noCurrent.quizTrendPoints, null);
  assert.match(guardianDigestShareText(noCurrent, true), /مفيش اختبارات دروس متسجلة الأسبوع ده/);

  const down = build({
    quizResults: [
      { lessonId: 'l1', lessonTitle: 'درس', correct: 5, total: 5, at: '2026-12-15T10:00:00.000Z' },
      { lessonId: 'l1', lessonTitle: 'درس', correct: 3, total: 5, at: '2026-12-20T10:00:00.000Z' }
    ]
  });
  assert.equal(down.quizTrendPoints, -40);
  assert.match(guardianDigestShareText(down, true), /أقل من الأسبوع اللي فات بـ40 نقطة/);

  const same = build({
    quizResults: [
      { lessonId: 'l1', lessonTitle: 'درس', correct: 3, total: 5, at: '2026-12-15T10:00:00.000Z' },
      { lessonId: 'l1', lessonTitle: 'درس', correct: 3, total: 5, at: '2026-12-20T10:00:00.000Z' }
    ]
  });
  assert.equal(same.quizTrendPoints, 0);
  assert.match(guardianDigestShareText(same, true), /نفس مستوى الأسبوع اللي فات/);
});

test('audience gating both ways: wrong audience gets an empty shape', () => {
  // باقة فيها ولي أمر واللي بيقرا الطالب: مفيش ملخص للطالب
  const studentBlocked = build({ audience: 'student', guardianReportingInPlan: true });
  assert.equal(studentBlocked.status, 'not-allowed');
  assert.equal(studentBlocked.detailAllowed, false);
  assert.deepEqual(
    [studentBlocked.weekTotal, studentBlocked.weekDone, studentBlocked.minutesStudied,
     studentBlocked.streakDays, studentBlocked.quiz.attempts, studentBlocked.weakLessons.length,
     studentBlocked.mistakes.due, studentBlocked.nextWeekSessions],
    [0, 0, 0, 0, 0, 0, 0, 0]
  );
  assert.equal(studentBlocked.earlyWarning, null);
  assert.equal(studentBlocked.studentName, '');
  const blockedText = guardianDigestShareText(studentBlocked, true);
  assert.ok(!blockedText.includes('الحركة'));
  assert.ok(!blockedText.includes('60'));
  assert.ok(!blockedText.includes('آدم'));

  // باقة ما تشملش ولي الأمر واللي بيقرا ولي أمر: مفيش ملخص له
  const guardianBlocked = build({ audience: 'guardian', guardianReportingInPlan: false });
  assert.equal(guardianBlocked.status, 'not-allowed');
  assert.equal(guardianBlocked.quiz.percent, null);
  assert.ok(!guardianDigestShareText(guardianBlocked, true).includes('الحركة'));

  // التركيبتين الصح بيشتغلوا
  assert.equal(build({ audience: 'guardian', guardianReportingInPlan: true }).status, 'ready');
  const studentOwn = build({ audience: 'student', guardianReportingInPlan: false });
  assert.equal(studentOwn.status, 'ready');
  assert.match(studentOwn.suggestedActionAr, /عيد أسئلة دفتر الأخطاء/);
});

test('empty and no-plan stay explicit, quiz-only data still digests', () => {
  const empty = build({ sessions: [], quizResults: [], mistakeNotebook: [] });
  assert.equal(empty.status, 'empty');
  assert.match(guardianDigestShareText(empty, true), /مفيش نشاط متسجل/);

  const noPlan = build({ sessions: null, quizResults: [], mistakeNotebook: [] });
  assert.equal(noPlan.status, 'no-plan');
  assert.match(guardianDigestShareText(noPlan, true), /مفيش خطة مذاكرة/);

  const quizOnly = build({ sessions: null, mistakeNotebook: [] });
  assert.equal(quizOnly.status, 'ready');
  assert.equal(quizOnly.weekTotal, 0);
  assert.match(guardianDigestShareText(quizOnly, true), /مفيش جلسات مجدولة الأسبوع ده/);
});

test('malformed data never poisons the digest', () => {
  const digest = build({
    sessions: [
      done('a', '2026-12-21', { durationMinutes: Number.POSITIVE_INFINITY, subjectNameAr: 'فيزياء' }),
      done('a', '2026-12-21', { durationMinutes: 40, subjectNameAr: 'فيزياء' }),
      s('bad-date', '2026-02-30'),
      null as never,
      s('next', '2026-12-26', { durationMinutes: -50, subjectNameAr: 'فيزياء' })
    ],
    quizResults: [
      { lessonId: 'l1', lessonTitle: 'درس', correct: 99, total: 5, at: '2026-12-21T10:00:00.000Z' },
      { lessonId: 'l2', lessonTitle: 'درس تاني', correct: 1, total: 0, at: '2026-12-21T10:00:00.000Z' },
      { lessonId: 'l3', lessonTitle: 'درس تالت', correct: 1, total: 5, at: 'مش تاريخ' }
    ],
    mistakeNotebook: [null, { questionId: 'x' }, mistake('q-ok')] as never
  });
  assert.equal(digest.status, 'ready');
  assert.deepEqual([digest.weekDone, digest.weekTotal, digest.minutesStudied], [1, 1, 0]);
  assert.deepEqual([digest.quiz.attempts, digest.quiz.correct, digest.quiz.total], [1, 5, 5]);
  assert.equal(digest.mistakes.active, 1);
  assert.equal(digest.nextWeekMinutes, 0);
  assert.ok(!JSON.stringify(digest).includes('NaN'));

  const badToday = build({ today: '2026-13-40' });
  assert.equal(badToday.status, 'empty');
  assert.equal(badToday.weekStart, '');
});

test('share text carries the preview numbers, calmly, with no invented parts', () => {
  const text = guardianDigestShareText(build(), true);
  assert.match(text, /ملخص الأسبوع/);
  assert.match(text, /آدم · الصف الثالث الثانوي/);
  assert.match(text, /خلص 3 من 5/);
  assert.match(text, /ساعتين/);
  assert.match(text, /سلسلة المذاكرة: 4 أيام/);
  assert.match(text, /6 صح من 10 \(60٪\)/);
  assert.match(text, /أعلى من الأسبوع اللي فات بـ10 نقطة \(50٪\)/);
  assert.match(text, /دروس محتاجة شغل: الحركة \(40٪\)/);
  assert.match(text, /دفتر الأخطاء: 1 سؤال مستحق إعادة · 2 سؤال اتقن، منهم 1 الأسبوع ده/);
  assert.match(text, /تركيز الأسبوع الجاي: فيزياء جلستين، كيمياء جلسة واحدة/);
  assert.match(text, /خطوة مقترحة:/);
  assert.match(text, /مخطط الدراسة الذكي SSP/);
  assert.ok(!text.includes('—'), 'no em dash in share copy');
  assert.ok(!/كسول|مهمل|فاشل|عيب/.test(text), 'no shaming words');

  const en = guardianDigestShareText(build(), false);
  assert.match(en, /Weekly digest \(2026-12-19 to 2026-12-25\)/);
  assert.match(en, /3 of 5 done/);
  assert.ok(!en.includes('—'));
});

test('early warning drives the suggested step when study stopped', () => {
  const digest = build({
    sessions: [
      done('old', '2026-12-10', { subjectNameAr: 'فيزياء' }),
      s('o1', '2026-12-11', { subjectNameAr: 'فيزياء' }),
      s('o2', '2026-12-12', { subjectNameAr: 'فيزياء' }),
      s('o3', '2026-12-13', { subjectNameAr: 'فيزياء' }),
      s('o4', '2026-12-14', { subjectNameAr: 'فيزياء' })
    ],
    quizResults: [],
    mistakeNotebook: [],
    daysOff: [],
    planStartDate: '2026-12-10'
  });
  assert.equal(digest.status, 'ready');
  assert.notEqual(digest.earlyWarning?.status, 'ok');
  assert.match(digest.suggestedActionAr, /أصغر خطوة/);
  assert.match(guardianDigestShareText(digest, true), /من غير ضغط/);
});
