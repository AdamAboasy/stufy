import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  STUDY_BUDDY_CHECKINS_MAX,
  STUDY_BUDDY_NAME_MAX,
  buildStudyBuddySummary,
  cleanBuddyName,
  computeBuddyStreak,
  parseStudyBuddyState,
  serializeStudyBuddyState,
  studyBuddyCheckInText,
  studyBuddyStorageKey,
  studyBuddyWhatsAppUrl,
  toggleBuddyCheckIn,
  withBuddyName
} from '../src/lib/studyBuddy.ts';
import type { QuizResult, StudySession } from '../src/types/index.ts';

// السبت 2026-12-19 لحد الجمعة 25، والنهارده الاتنين 21 إلا لو الاختبار قال غير كده
const TODAY = '2026-12-21';

const s = (
  id: string,
  date: string,
  extra: Partial<StudySession> = {}
): StudySession => ({
  id, dayIndex: 0, date, chapterTitle: id, chapterTitleAr: id, pageFrom: 0, pageTo: 0,
  durationMinutes: 40, kind: 'study', roundNumber: 0, title: id, titleAr: id,
  isCompleted: false, ...extra
});

const done = (id: string, date: string, completedAt = date, extra: Partial<StudySession> = {}) =>
  s(id, date, { isCompleted: true, completedAt, ...extra });

const quiz = (at: string, extra: Partial<QuizResult> = {}): QuizResult => ({
  lessonId: 'lesson-1', lessonTitle: 'درس', correct: 4, total: 5, at, ...extra
});

const state = (buddyCheckIns: string[], buddyName = '') => ({
  version: 1 as const,
  buddyName,
  buddyCheckIns
});

test('local buddy state parses safely: malformed, duplicates, impossible dates, caps', () => {
  assert.deepEqual(parseStudyBuddyState(null), { version: 1, buddyName: '', buddyCheckIns: [] });
  assert.deepEqual(parseStudyBuddyState('not json'), { version: 1, buddyName: '', buddyCheckIns: [] });
  assert.deepEqual(parseStudyBuddyState('[]'), { version: 1, buddyName: '', buddyCheckIns: [] });
  assert.deepEqual(parseStudyBuddyState(42), { version: 1, buddyName: '', buddyCheckIns: [] });

  const parsed = parseStudyBuddyState(JSON.stringify({
    buddyName: '  كريم\n  محمد  ',
    buddyCheckIns: ['2026-12-21', '2026-12-20', '2026-12-21', '2026-02-30', 'امبارح', 7, null]
  }));
  assert.equal(parsed.buddyName, 'كريم محمد');
  assert.deepEqual(parsed.buddyCheckIns, ['2026-12-20', '2026-12-21']);
  assert.deepEqual(parseStudyBuddyState(serializeStudyBuddyState(parsed)), parsed);

  const many = Array.from({ length: STUDY_BUDDY_CHECKINS_MAX + 5 }, (_, i) =>
    new Date(Date.UTC(2023, 0, 1 + i)).toISOString().slice(0, 10)
  );
  const capped = parseStudyBuddyState({ buddyName: 'x'.repeat(80), buddyCheckIns: many });
  assert.equal(capped.buddyCheckIns.length, STUDY_BUDDY_CHECKINS_MAX);
  assert.equal(capped.buddyCheckIns[0], many[5], 'oldest check-ins drop first');
  assert.equal([...capped.buddyName].length, STUDY_BUDDY_NAME_MAX);
  assert.equal(cleanBuddyName('  أ\nب\tج  '), 'أ ب ج');
  assert.equal(cleanBuddyName(undefined), '');
});

test('storage key is per student, wipeable, and absent without a student id', () => {
  const a = studyBuddyStorageKey('student-a');
  const b = studyBuddyStorageKey('student-b');
  assert.ok(a?.startsWith('ssp_'), 'wipe of local app data removes it');
  assert.notEqual(a, b);
  assert.equal(studyBuddyStorageKey(''), null);
  assert.equal(studyBuddyStorageKey('   '), null);
  assert.equal(studyBuddyStorageKey(undefined), null);
  assert.equal(studyBuddyStorageKey(null), null);
});

test('manual buddy check-in toggles today only: future and invalid dates never record', () => {
  const start = state(['2026-12-20'], 'كريم');
  const marked = toggleBuddyCheckIn(start, TODAY, TODAY);
  assert.deepEqual(marked.buddyCheckIns, ['2026-12-20', TODAY]);
  assert.equal(marked.buddyName, 'كريم');
  assert.deepEqual(toggleBuddyCheckIn(marked, TODAY, TODAY).buddyCheckIns, ['2026-12-20']);
  assert.deepEqual(toggleBuddyCheckIn(start, '2026-12-22', TODAY), start);
  assert.deepEqual(toggleBuddyCheckIn(start, '2026-02-30', TODAY), start);
  assert.deepEqual(toggleBuddyCheckIn(start, TODAY, 'بايظ'), start);
  assert.equal(withBuddyName(start, '  سارة\n').buddyName, 'سارة');
  assert.deepEqual(withBuddyName(start, '').buddyCheckIns, ['2026-12-20']);
});

test('buddy streak counts only days both sides really happened', () => {
  const sessions = [
    done('a', '2026-12-19'),
    done('b', '2026-12-20'),
    done('c', TODAY),
    s('d', TODAY)
  ];
  // الرفيق علّم السبت والاتنين بس: الأحد إتمام من غير تشيك-إن بيوقف السلسلة
  const info = computeBuddyStreak(sessions, ['2026-12-19', TODAY], TODAY, [5]);
  assert.equal(info.current, 1);
  assert.equal(info.totalBothDays, 2);
  assert.equal(info.lastBothDate, TODAY);
  assert.equal(info.bothToday, true);
  assert.equal(info.atRisk, false);

  // تشيك-إن رفيق من غير إتمام طالب ما بيحسبش يوم
  const buddyOnly = computeBuddyStreak([s('x', TODAY)], [TODAY], TODAY, []);
  assert.equal(buddyOnly.current, 0);
  assert.equal(buddyOnly.buddyCheckedToday, true);
  assert.equal(buddyOnly.ownDoneToday, false);

  // النهارده الناقص ما بيكسرش سلسلة امبارح، بس بيعلّمها في خطر
  const atRisk = computeBuddyStreak(
    [done('a', '2026-12-19'), done('b', '2026-12-20'), s('c', TODAY)],
    ['2026-12-19', '2026-12-20'],
    TODAY,
    [5]
  );
  assert.equal(atRisk.current, 2);
  assert.equal(atRisk.atRisk, true);
  assert.equal(atRisk.bothToday, false);
});

test('rest days are neutral for the buddy streak and count when both really happen', () => {
  // الجمعة 25 راحة. اتحسب الخميس 24 والسبت 26، والجمعة الفاضية ما كسرتش
  const sessions = [done('a', '2026-12-24'), done('b', '2026-12-26'), s('c', '2026-12-27')];
  const acrossRest = computeBuddyStreak(
    sessions,
    ['2026-12-24', '2026-12-26'],
    '2026-12-27',
    [5]
  );
  assert.equal(acrossRest.current, 2);
  assert.equal(acrossRest.atRisk, true);

  // يوم راحة الاتنين حصلت فيه فعلاً بيتحسب، والنهارده الراحة مش خطر
  const restBoth = computeBuddyStreak(
    [done('a', '2026-12-24'), done('b', '2026-12-25')],
    ['2026-12-24', '2026-12-25'],
    '2026-12-25',
    [5]
  );
  assert.equal(restBoth.current, 2);
  assert.equal(restBoth.isRestToday, true);
  assert.equal(restBoth.atRisk, false);

  // يوم مش راحة فايت بيوقف السلسلة حتى لو قبله أيام محسوبة
  const broken = computeBuddyStreak(
    [done('a', '2026-12-19'), done('b', TODAY)],
    ['2026-12-19', TODAY],
    TODAY,
    [5]
  );
  assert.equal(broken.current, 1);
  assert.equal(broken.totalBothDays, 2);
});

test('today summary comes from real sessions: scheduled, extra, minutes, subjects', () => {
  const sessions = [
    done('a', TODAY, TODAY, { subjectNameAr: 'فيزياء', durationMinutes: 50 }),
    s('b', TODAY, { subjectNameAr: 'كيمياء' }),
    // متأجل من امبارح خلص النهارده: إتمام النهارده بس مش من مجدول النهارده
    done('c', '2026-12-20', TODAY, { subjectNameAr: 'فيزياء', durationMinutes: 30 }),
    // مجدول النهارده وخلص بدري امبارح: مخلّص، بس دقايقه مش بتاعة النهارده
    done('d', TODAY, '2026-12-20', { subjectNameAr: 'أحياء', durationMinutes: 45 }),
    // تكرار id وإتمام مستقبلي: ما يعدّوش
    done('a', TODAY, TODAY, { subjectNameAr: 'فيزياء', durationMinutes: 50 }),
    done('e', TODAY, '2026-12-22', { subjectNameAr: 'رياضيات', durationMinutes: 60 })
  ];
  const summary = buildStudyBuddySummary({
    sessions,
    today: TODAY,
    daysOff: [5],
    state: state([TODAY], 'كريم')
  });
  assert.equal(summary.status, 'both-done');
  assert.equal(summary.scheduledToday, 4);
  assert.equal(summary.scheduledDoneToday, 2);
  assert.equal(summary.completedToday, 2);
  assert.equal(summary.extraCompletedToday, 1);
  assert.equal(summary.minutesToday, 80);
  assert.deepEqual(summary.subjectsToday, ['فيزياء']);
  assert.equal(summary.buddyStreak, 1);
  assert.equal(summary.canShare, true);
});

test('guardian reporting in plan: quiz counts only, never a score or weakness', () => {
  const input = {
    sessions: [done('a', TODAY), s('b', TODAY)],
    quizResults: [
      quiz('2026-12-21T10:00:00.000Z', { correct: 1, total: 5 }),
      quiz('2026-12-21T11:00:00.000Z', { lessonId: 'lesson-2', correct: 5, total: 5 })
    ],
    today: TODAY,
    state: state([], 'كريم')
  };
  const guardian = buildStudyBuddySummary({ ...input, guardianReportingInPlan: true });
  assert.equal(guardian.quizzesToday, 2);
  assert.equal(guardian.scoresIncluded, false);
  assert.equal(guardian.quizScore, null);
  const guardianText = studyBuddyCheckInText(guardian, { isArabic: true, buddyName: 'كريم' });
  assert.ok(guardianText.includes('عملت اختبارين سريعين النهاردة.'));
  assert.ok(!guardianText.includes('صح من'));
  assert.ok(!guardianText.includes('٪'));
  assert.ok(!/ضعف|محتاج شغل|غلط/.test(guardianText));

  // تغيير الدرجات نفسها ما يغيّرش أي حاجة في ملخص أو نص ولي الأمر
  const otherScores = buildStudyBuddySummary({
    ...input,
    guardianReportingInPlan: true,
    quizResults: input.quizResults.map(q => ({ ...q, correct: q.total }))
  });
  assert.deepEqual(otherScores, guardian);
  assert.equal(
    studyBuddyCheckInText(otherScores, { isArabic: true, buddyName: 'كريم' }),
    guardianText
  );

  // من غير تقارير ولي أمر في الباقة الدرجة بتاعة الطالب ويقدر يشاركها
  const student = buildStudyBuddySummary({ ...input, guardianReportingInPlan: false });
  assert.deepEqual(student.quizScore, { correct: 6, total: 10, percent: 60 });
  const studentText = studyBuddyCheckInText(student, { isArabic: true, buddyName: 'كريم' });
  assert.ok(studentText.includes('6 صح من 10 (60٪)'));
});

test('quiz counting dedupes one attempt and survives malformed scores', () => {
  const summary = buildStudyBuddySummary({
    sessions: [done('a', TODAY)],
    quizResults: [
      // محاكاة واحدة: نتيجتين بنفس attemptId بتتعد اختبار واحد
      quiz('2026-12-21T10:00:00.000Z', { attemptId: 'sim-1', correct: 3, total: 5 }),
      quiz('2026-12-21T10:00:00.000Z', { attemptId: 'sim-1', lessonId: 'lesson-2', correct: 4, total: 5 }),
      // امبارح وبايظ ما يدخلوش عدّ النهارده
      quiz('2026-12-20T10:00:00.000Z'),
      quiz('مش وقت'),
      quiz('2026-12-21T12:00:00.000Z', { lessonId: '', correct: 5, total: 5 }),
      quiz('2026-12-21T12:00:00.000Z', { lessonId: 'lesson-3', correct: 5, total: 0 })
    ],
    today: TODAY
  });
  assert.equal(summary.quizzesToday, 1);
  assert.deepEqual(summary.quizScore, { correct: 7, total: 10, percent: 70 });

  const malformedScore = buildStudyBuddySummary({
    sessions: [done('a', TODAY)],
    quizResults: [quiz('2026-12-21T10:00:00.000Z', { correct: Number.NaN })],
    today: TODAY
  });
  assert.equal(malformedScore.quizzesToday, 1);
  assert.equal(malformedScore.quizScore, null);
});

test('Arabic check-in text: greeting, real counts, both-done streak', () => {
  const summary = buildStudyBuddySummary({
    sessions: [
      done('a', '2026-12-20'),
      done('b', TODAY, TODAY, { subjectNameAr: 'فيزياء', durationMinutes: 50 }),
      done('c', TODAY, TODAY, { subjectNameAr: 'كيمياء', durationMinutes: 30 })
    ],
    today: TODAY,
    daysOff: [5],
    state: state(['2026-12-20', TODAY], 'كريم')
  });
  const text = studyBuddyCheckInText(summary, { isArabic: true, buddyName: 'كريم' });
  assert.ok(text.startsWith('أهلاً يا كريم، ده تشيك-إن مذاكرتي النهاردة.'));
  assert.ok(text.includes('خلّصت كل جلسات النهاردة: 2 من 2.'));
  assert.ok(text.includes('ساعة و20 دقيقة'));
  assert.ok(text.includes('المواد اللي خلّصت فيها النهاردة: فيزياء، كيمياء.'));
  assert.ok(text.includes('سلسلتنا مع بعض وصلت يومين.'));
  assert.ok(!text.includes('—'), 'no em dash in new copy');
});

test('check-in text stays honest when nothing is done or one side is waiting', () => {
  const nothing = buildStudyBuddySummary({
    sessions: [s('a', TODAY), s('b', TODAY), s('c', TODAY)],
    today: TODAY,
    state: state([])
  });
  assert.equal(nothing.status, 'waiting-both');
  const nothingText = studyBuddyCheckInText(nothing, { isArabic: true });
  assert.ok(nothingText.includes('لسه ما خلّصتش جلسة النهاردة من 3 مجدولة.'));
  assert.ok(nothingText.includes('شجعني أكمّل'));

  const waitingBuddy = buildStudyBuddySummary({
    sessions: [done('a', TODAY), s('b', TODAY)],
    today: TODAY,
    state: state([])
  });
  assert.equal(waitingBuddy.status, 'waiting-buddy');
  assert.ok(
    studyBuddyCheckInText(waitingBuddy, { isArabic: true })
      .includes('ابعتلي تشيك-إنك النهاردة عشان يومنا يتحسب')
  );

  const waitingYou = buildStudyBuddySummary({
    sessions: [s('a', TODAY)],
    today: TODAY,
    state: state([TODAY])
  });
  assert.equal(waitingYou.status, 'waiting-you');
  assert.ok(
    studyBuddyCheckInText(waitingYou, { isArabic: true })
      .includes('شفت تشيك-إنك، وفاضل أخلّص جلسة')
  );
});

test('empty states: no plan, rest day, and a day with nothing scheduled', () => {
  const noPlan = buildStudyBuddySummary({ sessions: null, today: TODAY, state: state([TODAY]) });
  assert.equal(noPlan.status, 'no-plan');
  assert.equal(noPlan.canShare, false);
  assert.ok(studyBuddyCheckInText(noPlan, { isArabic: true }).includes('لسه مفيش خطة'));

  const rest = buildStudyBuddySummary({
    sessions: [done('a', '2026-12-24')],
    today: '2026-12-25',
    daysOff: [5],
    state: state(['2026-12-24'])
  });
  assert.equal(rest.status, 'rest-day');
  assert.equal(rest.buddyStreak, 1);
  assert.equal(rest.buddyStreakAtRisk, false);
  assert.ok(
    studyBuddyCheckInText(rest, { isArabic: true }).includes('يوم راحة في خطتي')
  );

  const emptyDay = buildStudyBuddySummary({
    sessions: [s('a', '2026-12-22')],
    today: TODAY,
    state: state([])
  });
  assert.equal(emptyDay.status, 'empty-day');
  assert.equal(emptyDay.canShare, false);
  assert.equal(emptyDay.scheduledToday, 0);
  assert.ok(
    studyBuddyCheckInText(emptyDay, { isArabic: true })
      .includes('مفيش جلسات مجدولة ليا النهاردة')
  );
});

test('WhatsApp share URL follows the existing pattern: text only, no number', () => {
  const url = studyBuddyWhatsAppUrl('أهلاً يا كريم\nخلّصت 2 من 3');
  assert.ok(url.startsWith('https://wa.me/?text='));
  assert.equal(
    decodeURIComponent(url.slice('https://wa.me/?text='.length)),
    'أهلاً يا كريم\nخلّصت 2 من 3'
  );
  assert.ok(!/wa\.me\/\d/.test(url), 'student picks the buddy, no contact is baked in');
  assert.equal(studyBuddyWhatsAppUrl(undefined as unknown as string), 'https://wa.me/?text=');
});

test('malformed plan, quiz, and state data never break the summary', () => {
  const summary = buildStudyBuddySummary({
    sessions: [null, undefined, { id: 'x' }] as unknown as StudySession[],
    quizResults: [null, { lessonId: 3 }] as unknown as QuizResult[],
    today: TODAY,
    daysOff: [9, -1, 1.5] as unknown as number[],
    state: { buddyName: 7, buddyCheckIns: 'امبارح' } as unknown as ReturnType<typeof state>
  });
  assert.equal(summary.scheduledToday, 0);
  assert.equal(summary.quizzesToday, 0);
  assert.equal(summary.buddyStreak, 0);

  const badToday = buildStudyBuddySummary({ sessions: [done('a', TODAY)], today: 'بايظ' });
  assert.equal(badToday.canShare, false);
  assert.equal(badToday.buddyStreak, 0);
});

test('card is lazy on Today, local and manual, with honest copy and real controls', () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const today = read('src/components/student/TodayScreen.tsx');
  assert.ok(today.includes("import('./StudyBuddyCard')"), 'buddy card loads in its own chunk');
  assert.ok(
    !/^import .* from '\.\/StudyBuddyCard';/m.test(today),
    'buddy card is not statically imported by Today'
  );
  assert.ok(today.includes('studyBuddyCard'), 'card renders on Today');
  assert.ok(today.includes("guardianReportingInPlan={weaknessAudience(student) === 'guardian'}"));

  const card = read('src/components/student/StudyBuddyCard.tsx');
  assert.ok(card.includes('localStorage'), 'state lives on the device');
  assert.ok(card.includes('studyBuddyStorageKey(studentId)'), 'state is per student');
  assert.ok(card.includes('يدوي ومحلي'), 'honest manual/local note');
  assert.ok(card.includes('مش بيتزامنوا'), 'no sync claim');
  assert.ok(card.includes('جهات اتصالك'), 'contacts note');
  assert.ok(!card.includes('navigator.contacts'), 'no contact access');
  assert.ok(!/firebase|firestore/i.test(card), 'no backend in the card');
  assert.ok(card.includes('aria-pressed={summary.buddyCheckedToday}'));
  assert.ok(card.includes('htmlFor="study-buddy-name"'));
  assert.ok(card.includes('min-h-[44px]'));
  assert.ok(card.includes('studyBuddyWhatsAppUrl(shareText)'));
  assert.ok(card.includes('navigator.clipboard'));
  assert.ok(!card.includes('—'), 'no em dash in new copy');

  const lib = read('src/lib/studyBuddy.ts');
  assert.ok(!/firebase|firestore/i.test(lib.replace(/No DOM, no Firebase\./, '')), 'no backend in the lib');
  assert.ok(!lib.includes('—'), 'no em dash in new lib copy');
});
