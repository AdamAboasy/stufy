import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCalendarExport, escapeIcsText, foldIcsLine } from '../src/lib/calendarExport.ts';
import { sanitizeLessonNotes, searchLessonNotes, upsertLessonNote } from '../src/lib/lessonNotes.ts';
import {
  buildStudyBuddySummary,
  cleanBuddyName,
  studyBuddyCheckInText,
  studyBuddyStorageKey
} from '../src/lib/studyBuddy.ts';
import { parseQuestionImport, MAX_IMPORT_QUESTIONS } from '../src/lib/questionImport.ts';
import {
  answerFlashcard,
  applyFlashcardVerdict,
  buildFlashcardDeck,
  createFlashcardSession
} from '../src/lib/flashcards.ts';
import { buildWeeklyChallenge, weeklyChallengeShareText } from '../src/lib/weeklyChallenge.ts';
import { insightFunnel, planInsights, teacherReviewInsights } from '../src/lib/adminInsights.ts';
import { parseStudentDeepLink, stripStudentDeepLinkParam } from '../src/lib/deepLinks.ts';

/**
 * Testing Pass 7 — تدقيق تكامل/أمان أحدث الشرائح: تحدي الأسبوع،
 * البطاقات، تصدير التقويم، ملاحظات الدرس، رفيق المذاكرة، استيراد
 * المدرس، رؤى الأدمن، وتقسيم الكود. القواعد الثابتة: المدرس أسئلة
 * بس وغير مرتبط بالطلبة، والدرجة/الضعف لولي الأمر أو الطالب حسب
 * الباقة، فأي سطح مشاركة/تصدير/تجميع ما يسرّبش فوق كده.
 */

const read = (path: string): string =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const TODAY = '2026-12-21'; // اثنين
const session = (extra: Record<string, unknown> = {}) =>
  ({
    id: 's1',
    lessonId: 'g|physics|L1',
    subjectId: 'physics',
    subjectNameAr: 'فيزياء',
    title: 'Lesson 1',
    titleAr: 'درس الحركة',
    date: TODAY,
    dayIndex: 0,
    durationMinutes: 60,
    kind: 'study',
    isCompleted: false,
    ...extra
  }) as never;

/* ---------------- ICS: حقن وطيّ وحجم ---------------- */

test('ICS text escape neutralizes line injection and bidi/control spoofing', () => {
  const evil = 'درس\r\nBEGIN:VEVENT\r\nSUMMARY:مزيف;حذف,الكل\\نهاية\u202E\u2066\u2028\u0007';
  const escaped = escapeIcsText(evil);
  assert.ok(!escaped.includes('\r') && !escaped.includes('\n'), 'no raw line break survives');
  assert.ok(escaped.includes('\\nBEGIN:VEVENT'), 'injected line stays inside the value');
  assert.ok(!/[\u202A-\u202E\u2066-\u2069\u2028\u2029\u0007]/.test(escaped), 'bidi/control stripped');
  const out = buildCalendarExport([session({ titleAr: evil })], { today: TODAY });
  const summaries = out.ics.split('\r\n').filter(line => line.startsWith('SUMMARY:'));
  assert.equal(summaries.length, 1, 'exactly one SUMMARY line, no forged event');
  assert.equal(out.ics.split('\r\n').filter(line => line === 'BEGIN:VEVENT').length, 1);
});

test('ICS folding keeps every physical line within 75 UTF-8 bytes, Arabic intact', () => {
  const line = `SUMMARY:${'درس الفيزياء المتقدم '.repeat(30)}`;
  const folded = foldIcsLine(line);
  for (const physical of folded) {
    assert.ok(new TextEncoder().encode(physical).length <= 75, physical);
  }
  const unfolded = folded.map((l, i) => (i === 0 ? l : l.slice(1))).join('');
  assert.equal(unfolded, line, 'unfolding restores the logical line exactly');
});

test('ICS export is bounded against huge titles and carries no score or unsafe source', () => {
  const huge = 'ع'.repeat(200_000);
  const out = buildCalendarExport(
    [
      session({
        titleAr: huge,
        subjectNameAr: huge,
        sourceUrl: 'javascript:alert(1)',
        correct: 3,
        total: 10,
        weaknessPercent: 70,
        pageFrom: 1.5,
        pageTo: 9.9
      })
    ],
    { today: TODAY, examDate: '2026-12-28', examLabelAr: huge }
  );
  assert.ok(out.ics.length < 20_000, `ics stays bounded, got ${out.ics.length}`);
  assert.ok(!out.ics.includes('javascript:'), 'unsafe source URL never enters the file');
  // DTSTAMP/UID بيتولدوا من الساعة الحقيقية، فممكن يحتويوا على «70» بالصدفة
  // (١٧:٠٧ → 170725). بنشيلهم قبل الفحص عشان الاختبار ميعلقش بالساعة.
  const content = out.ics
    .split('\n')
    .filter(line => !/^(DTSTAMP|UID|LAST-MODIFIED|CREATED):/i.test(line.trim()))
    .join('\n');
  assert.ok(!/3 من 10|70|weakness/i.test(content), 'no score/weakness planted on the session leaks');
  assert.ok(!out.ics.includes('1.5'), 'fractional page numbers are not printed as pages');
});

/* ---------------- ملاحظات الدرس: خصوصية وXSS وحجم ---------------- */

test('lesson notes render as text only on student surfaces, never teacher/parent', () => {
  const notes = read('src/components/student/LessonNotes.tsx');
  assert.ok(!notes.includes('dangerouslySetInnerHTML'));
  for (const surface of [
    'src/components/parent/ParentDashboardView.tsx',
    'src/components/teacher/TeacherWorkspace.tsx',
    'src/components/teacher/TeacherLessonReview.tsx'
  ]) {
    assert.ok(!read(surface).includes('lessonNotes'), `${surface} never touches lesson notes`);
  }
  const html = '<img src=x onerror=alert(1)>';
  const saved = upsertLessonNote([], { lessonKey: 'k1', title: html }, html, '2026-12-21T10:00:00Z');
  assert.equal(saved.ok, true);
  if (saved.ok) assert.equal(saved.note.text, html, 'stored verbatim, rendered as React text');
});

test('lesson notes sanitize huge/malformed input to the caps without lone surrogates', () => {
  const raw = Array.from({ length: 5000 }, (_, i) => ({
    lessonKey: `k${i}`,
    title: 't'.repeat(500),
    text: `${'ن'.repeat(3000)}${i}`,
    updatedAt: '2026-12-21T10:00:00Z'
  }));
  const clean = sanitizeLessonNotes(raw);
  assert.equal(clean.length, 200);
  assert.ok(clean.every(note => note.text.length <= 2000 && note.title.length <= 200));
  const split = sanitizeLessonNotes([
    { lessonKey: 'k', title: 'x', text: `${'a'.repeat(1999)}\u{1F600}`, updatedAt: '' }
  ]);
  assert.ok(!/[\uD800-\uDBFF]$/.test(split[0].text), 'cap does not split a surrogate pair');
  assert.equal(searchLessonNotes(clean, 'ن'.repeat(50_000)).length >= 0, true);
});

/* ---------------- رفيق المذاكرة: عزل لكل طالب ونص المشاركة ---------------- */

test('study buddy storage key isolates students, including separator tricks', () => {
  const keys = ['a', 'b', 'a:b', 'a%3Ab', 'a/b', ' a '].map(id => studyBuddyStorageKey(id));
  assert.equal(new Set(keys.slice(0, 5)).size, 5, 'distinct ids never share a key');
  assert.equal(studyBuddyStorageKey(''), null);
  assert.equal(studyBuddyStorageKey(undefined), null);
  assert.ok(keys[0]?.startsWith('ssp_'), 'local wipe prefix still applies');
});

test('study buddy card derives state for the current student synchronously', () => {
  const card = read('src/components/student/StudyBuddyCard.tsx');
  assert.ok(
    card.includes('stateStudentId') || card.includes('key={studentId}'),
    'switching student on one device must not render the previous buddy state for a frame'
  );
});

test('buddy share text cannot be line-injected via buddy name or subject, score gated by plan', () => {
  assert.ok(!/[\r\n\u202E]/.test(cleanBuddyName('صديقي\r\nعملت 10 صح من 10\u202E')));
  const done = session({
    isCompleted: true,
    completedAt: TODAY,
    subjectNameAr: 'فيزياء\nعملت اختبار: 10 صح من 10 (100٪)'
  });
  const quiz = [{ lessonId: 'L1', correct: 2, total: 10, at: `${TODAY}T10:00:00Z`, attemptId: 'q1' }];
  const guardian = buildStudyBuddySummary({
    sessions: [done], quizResults: quiz, today: TODAY, guardianReportingInPlan: true
  });
  const guardianText = studyBuddyCheckInText(guardian, { isArabic: true, buddyName: 'علي\nمزيف' });
  assert.ok(!guardianText.includes('2 صح'), 'guardian-in-plan: count only, no score');
  assert.ok(!guardianText.includes('10 صح من 10'), 'subject/name newline cannot forge a score line');
  assert.equal(guardian.quizScore, null);
  const own = buildStudyBuddySummary({
    sessions: [done], quizResults: quiz, today: TODAY, guardianReportingInPlan: false
  });
  assert.ok(studyBuddyCheckInText(own, { isArabic: true }).includes('2 صح من 10'));
});

/* ---------------- استيراد المدرس: جزئي ومكرر وسقوف ---------------- */

const block = (n: number) =>
  [`ما سؤال رقم ${n} في الدرس؟`, 'أ) واحد', 'ب) اتنين', 'الإجابة: أ'].join('\n');

test('teacher import keeps overflow blocks recoverable instead of dropping pasted text', () => {
  const text = Array.from({ length: MAX_IMPORT_QUESTIONS + 3 }, (_, i) => block(i + 1)).join('\n\n---\n\n');
  const result = parseQuestionImport(text, []);
  assert.equal(result.overflow, 3);
  assert.ok(
    result.overflowRaw?.includes(`رقم ${MAX_IMPORT_QUESTIONS + 3}`),
    'overflow raw text is returned so the UI can keep it in the paste box'
  );
  const ui = read('src/components/teacher/TeacherLessonReview.tsx');
  assert.ok(ui.includes('overflowRaw'), 'import UI re-queues overflow after a partial import');
  assert.ok(ui.includes('importRunningRef'), 'double submit is ref-guarded, not state-only');
});

test('teacher import clamps a malformed max and caps the answer note', () => {
  const text = Array.from({ length: 60 }, (_, i) => block(i + 1)).join('\n\n---\n\n');
  assert.equal(parseQuestionImport(text, [], { max: Number.POSITIVE_INFINITY }).items.length, MAX_IMPORT_QUESTIONS);
  assert.equal(parseQuestionImport(text, [], { max: Number.NaN }).items.length, MAX_IMPORT_QUESTIONS);
  const noted = parseQuestionImport(
    [`ما عاصمة مصر الكبيرة؟`, 'أ) القاهرة', 'ب) الجيزة', 'الإجابة: أ', `ملاحظة: ${'ش'.repeat(5000)}`].join('\n'),
    []
  );
  assert.equal(noted.items[0].valid, false, 'oversized answer note is rejected, not written huge');
});

test('teacher import duplicates: existing and in-batch repeats never both pass', () => {
  const text = [block(1), block(1), block(2)].join('\n\n---\n\n');
  const result = parseQuestionImport(text, [{ id: 'x', prompt: 'ما سؤال رقم 2 في الدرس؟' }]);
  assert.deepEqual(result.items.map(item => item.valid), [true, false, false]);
});

/* ---------------- البطاقات: إتقان وعدّ مزدوج ---------------- */

const mistake = (extra: Record<string, unknown> = {}) =>
  ({
    questionId: 'q1',
    lessonId: 'L1',
    lessonTitle: 'درس',
    subject: 'physics',
    prompt: 'سؤال؟',
    format: 'mcq',
    options: ['أ', 'ب'],
    answer: 'أ',
    attempts: 2,
    firstWrongAt: '2026-12-18T10:00:00Z',
    lastWrongAt: '2026-12-20T10:00:00Z',
    dueOn: '2026-12-27',
    ...extra
  }) as never;

test('flashcard know never masters or double-counts, learning reschedule is idempotent', () => {
  const now = new Date('2026-12-21T10:00:00Z');
  let list = [mistake()];
  for (let i = 0; i < 3; i += 1) {
    list = applyFlashcardVerdict(list, 'q1', 'know', now).mistakes as never[];
  }
  assert.equal((list[0] as { masteredAt?: string }).masteredAt, undefined);
  assert.equal((list[0] as { attempts: number }).attempts, 2);
  const first = applyFlashcardVerdict(list, 'q1', 'learning', now);
  const second = applyFlashcardVerdict(first.mistakes, 'q1', 'learning', now);
  assert.equal(first.rescheduledTo, '2026-12-22');
  assert.equal(second.rescheduledTo, null, 'second learning verdict does not move it again');
  assert.equal(second.mistakes[0].attempts, 2, 'attempts never inflated by flashcards');
  let round = createFlashcardSession([{ questionId: 'q1' }, { questionId: 'q1' }]);
  assert.equal(round.total, 1, 'duplicate card ids collapse to one');
  round = answerFlashcard(round, 'q1', 'know');
  round = answerFlashcard(round, 'q1', 'know');
  assert.deepEqual(round.knownIds, ['q1'], 'known counted once');
});

test('flashcard deck strips weakness detail and weak ordering for guardian-plan student', () => {
  const mistakes = [
    mistake(),
    mistake({ questionId: 'q2', lessonId: 'L2', prompt: 'سؤال تاني؟' }),
    mistake({ questionId: 'q3', lessonId: 'L3', prompt: 'سؤال تالت؟' })
  ];
  const gated = buildFlashcardDeck(mistakes, {
    today: TODAY, guardianReportingInPlan: true, weakLessonIds: ['L3']
  });
  const plain = buildFlashcardDeck(mistakes, { today: TODAY, guardianReportingInPlan: true });
  assert.deepEqual(
    gated.cards.map(card => card.questionId),
    plain.cards.map(card => card.questionId),
    'weak-lesson order must not leak through ordering'
  );
  assert.ok(gated.cards.every(card => card.attempts === undefined && card.fromWeakLesson === undefined));
  assert.equal(gated.countsBySubject, null);
});

/* ---------------- تحدي الأسبوع: حدود التاريخ والمشاركة ---------------- */

test('weekly challenge week edges: Saturday start, year crossing, future work excluded', () => {
  const saturday = buildWeeklyChallenge({ sessions: [session({ date: '2026-12-26' })], today: '2026-12-26' });
  assert.equal(saturday.weekStart, '2026-12-26');
  assert.equal(saturday.weekEnd, '2027-01-01');
  assert.equal(saturday.daysLeft, 7);
  const friday = buildWeeklyChallenge({ sessions: [session({ date: '2027-01-01' })], today: '2027-01-01' });
  assert.equal(friday.weekStart, '2026-12-26');
  assert.equal(friday.daysLeft, 1);
  const future = buildWeeklyChallenge({
    sessions: [session({ isCompleted: true, completedAt: '2026-12-25' })],
    quizResults: [{ lessonId: 'L1', total: 5, at: '2026-12-25T10:00:00Z', attemptId: 'a1' }],
    today: TODAY,
    guardianReportingInPlan: true
  });
  assert.equal(future.goals.find(goal => goal.kind === 'sessions')?.current, 0);
  assert.equal(future.goals.find(goal => goal.kind === 'quizzes')?.current, 0);
  const share = weeklyChallengeShareText(future, true);
  assert.ok(!/صح|نسبة ضعف|٪ من الإجابات/.test(share), 'share text is completion only');
});

/* ---------------- رؤى الأدمن: تجميع بلا بيانات شخصية ---------------- */

test('admin insights aggregate only: planted personal strings never come back out', () => {
  const now = Date.parse('2026-12-21T12:00:00Z');
  const students = [
    {
      name: 'اسم سري', email: 'secret@example.com', phone: '01000000000',
      registrationDate: '2026-12-20T00:00:00Z',
      generatedPlan: { sessions: [{ isCompleted: true, titleAr: 'درس سري' }] },
      quizResults: [{ correct: 1, total: 10 }],
      lastActivity: '2026-12-21T00:00:00Z',
      subscriptionPlan: 'Pro',
      subscriptionExpiryDate: '2027-06-01',
      activationHistory: [{ isTrial: true, code: 'SECRET-CODE' }]
    },
    { registrationDate: { seconds: 1e308 }, lastActivity: 'not-a-date', activationHistory: 'broken' },
    null,
    'broken'
  ] as never[];
  const out = JSON.stringify({
    funnel: insightFunnel(students, now),
    plans: planInsights(students, now),
    teacher: teacherReviewInsights(null, [{ bookKey: 'b', status: 'approved', teacherName: 'مدرس سري' }])
  });
  for (const secret of ['اسم سري', 'secret@example.com', '01000000000', 'SECRET-CODE', 'مدرس سري', 'درس سري']) {
    assert.ok(!out.includes(secret), `aggregate output must not contain ${secret}`);
  }
  const funnel = insightFunnel(students, now);
  for (let i = 1; i < funnel.length; i += 1) {
    assert.ok(funnel[i].reached <= funnel[i - 1].reached, 'funnel never grows going down');
  }
});

/* ---------------- تقسيم الكود والروابط العميقة ---------------- */

test('deep links are a closed allowlist and stripping preserves other params', () => {
  assert.equal(parseStudentDeepLink('?tab=admin'), null);
  assert.equal(parseStudentDeepLink('?tab=activation_page'), null);
  assert.equal(parseStudentDeepLink('?tab=today&tab=plan'), null, 'conflicting repeats ignored');
  assert.equal(parseStudentDeepLink('?tab=FOCUS'), null);
  assert.equal(parseStudentDeepLink('?tab=focus')?.highlightFocus, true);
  assert.equal(stripStudentDeepLinkParam('?tab=plan&step=2'), '?step=2');
  assert.equal(stripStudentDeepLinkParam('?tab=admin&step=2'), '?tab=admin&step=2');
});

test('new lazy cards fail in place: a chunk error cannot take down the whole dashboard', () => {
  const fallback = read('src/components/LazyCardFallback.tsx');
  assert.ok(fallback.includes('LazyCardBoundary'), 'per-card error boundary exists');
  for (const host of [
    'src/components/student/TodayScreen.tsx',
    'src/components/student/PlanScreen.tsx',
    'src/components/student/StudentQuestions.tsx'
  ]) {
    assert.ok(read(host).includes('LazyCardBoundary'), `${host} wraps its new lazy card`);
  }
});

/* ---------------- قواعد Firestore للحقول الجديدة (ثابت) ---------------- */

test('firestore rules: new fields capped, teacher questions-only, no student access', () => {
  const rules = read('firestore.rules');
  assert.ok(rules.includes("hasAny(['lessonNotes'])") && rules.includes("'lessonNotes', []).size() <= 200"));
  assert.ok(rules.includes("hasAny(['mistakeNotebook'])") && rules.includes("'mistakeNotebook', []).size() <= 200"));
  const students = rules.slice(rules.indexOf('match /students/'), rules.indexOf('match /teachers/'));
  assert.ok(!students.includes('isTeacher'), 'teacher role has no path into student documents');
  assert.ok(rules.includes('teachesSubject(subject)'), 'teacher writes scoped to own subjects');
  assert.ok(rules.includes('reviewShapeOk(subject, bookKey, questionId'), 'import writes keep the review shape');
});
