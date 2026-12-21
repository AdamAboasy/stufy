import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_LESSON_NOTES,
  MAX_LESSON_NOTE_CHARS,
  deleteLessonNote,
  lessonNoteIdentity,
  normalizeNoteSearchText,
  noteForLesson,
  sanitizeLessonNotes,
  searchLessonNotes,
  upsertLessonNote
} from '../src/lib/lessonNotes.ts';
import { normalizeSearchText } from '../src/lib/teacherReviewQueue.ts';
import { buildArabicSummary, buildStudentDataExport } from '../src/lib/dataExport.ts';
import type { LessonNote, Student, StudySession } from '../src/types/index.ts';

const NOW = '2026-12-21T10:00:00.000Z';
const LATER = '2026-12-22T10:00:00.000Z';

const session = (over: Partial<StudySession> = {}): StudySession => ({
  id: 'cs-sec-3-0-0',
  lessonId: 'sec-3|physics|ch-1|2',
  subjectId: 'physics',
  subjectNameAr: 'الفيزياء',
  dayIndex: 0,
  date: '2026-12-21',
  chapterTitle: 'Motion',
  chapterTitleAr: 'الحركة',
  pageFrom: 10,
  pageTo: 12,
  durationMinutes: 40,
  kind: 'study',
  roundNumber: 0,
  title: 'Physics, Motion: Velocity (p. 10-12)',
  titleAr: 'الفيزياء، الحركة: السرعة (ص 10–12)',
  isCompleted: false,
  ...over
});

const note = (over: Partial<LessonNote> = {}): LessonNote => ({
  lessonKey: 'sec-3|physics|ch-1|2',
  title: 'الفيزياء، الحركة: السرعة',
  subject: 'الفيزياء',
  chapter: 'الحركة',
  text: 'السرعة المتجهة ليها اتجاه',
  updatedAt: NOW,
  ...over
});

test('identity: curriculum lessonId is the key, title snapshot drops the page suffix', () => {
  const identity = lessonNoteIdentity(session());
  assert.deepEqual(identity, {
    lessonKey: 'sec-3|physics|ch-1|2',
    title: 'الفيزياء، الحركة: السرعة',
    subject: 'الفيزياء',
    chapter: 'الحركة'
  });
});

test('identity: sessions without lessonId fall back to subject and chapter, stable across replans', () => {
  const revision = session({
    id: 'cs-rev-1-5-3', lessonId: undefined, kind: 'revision', roundNumber: 1,
    date: '2027-01-05', titleAr: 'مراجعة 1، الفيزياء: الحركة'
  });
  const revisionAgain = session({
    id: 'cs-rev-2-40-3', lessonId: undefined, kind: 'revision', roundNumber: 2,
    date: '2027-03-01', titleAr: 'مراجعة 2، الفيزياء: الحركة'
  });
  const a = lessonNoteIdentity(revision);
  const b = lessonNoteIdentity(revisionAgain);
  assert.equal(a?.lessonKey, 't|physics|الحركه');
  assert.equal(a?.lessonKey, b?.lessonKey);
  // خطة قديمة من غير subjectId: المادة بالاسم المطبّع
  const legacy = lessonNoteIdentity(session({ lessonId: undefined, subjectId: undefined }));
  assert.equal(legacy?.lessonKey, 't|الفيزياء|الحركه');
  // التجريبي العام مالوش مادة، فالمفتاح من عنوانه
  const mock = lessonNoteIdentity(session({
    lessonId: undefined, subjectId: undefined, subjectNameAr: undefined,
    chapterTitleAr: 'امتحان تجريبي', titleAr: 'امتحان تجريبي', kind: 'mock'
  }));
  assert.equal(mock?.lessonKey, 't||امتحان تجريبي');
  assert.equal(mock?.subject, undefined);
});

test('identity: malformed sessions have no note identity', () => {
  assert.equal(lessonNoteIdentity(null), null);
  assert.equal(lessonNoteIdentity(undefined), null);
  assert.equal(lessonNoteIdentity(session({ lessonId: undefined, chapterTitleAr: '', titleAr: '', title: '' })), null);
  assert.equal(lessonNoteIdentity({} as StudySession), null);
});

test('upsert: create then edit keeps one note per lesson and refreshes the snapshot', () => {
  const identity = lessonNoteIdentity(session())!;
  const created = upsertLessonNote(undefined, identity, '  أول ملاحظة  ', NOW);
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal(created.notes.length, 1);
  assert.equal(created.note.text, 'أول ملاحظة');
  assert.equal(created.note.updatedAt, NOW);

  const renamed = { ...identity, title: 'عنوان أحدث للدرس' };
  const edited = upsertLessonNote(created.notes, renamed, 'نص معدّل', LATER);
  assert.equal(edited.ok, true);
  if (!edited.ok) return;
  assert.equal(edited.notes.length, 1);
  assert.equal(edited.note.title, 'عنوان أحدث للدرس');
  assert.equal(edited.note.updatedAt, LATER);
  assert.equal(noteForLesson(edited.notes, identity.lessonKey)?.text, 'نص معدّل');
  assert.equal(noteForLesson(edited.notes, 'sec-3|physics|ch-1|99'), null);
});

test('upsert: empty, over-long, and identity-less writes are rejected, nothing is stored', () => {
  const identity = lessonNoteIdentity(session())!;
  assert.deepEqual(upsertLessonNote([], identity, '   ', NOW), { ok: false, reason: 'empty' });
  assert.deepEqual(
    upsertLessonNote([], identity, 'ح'.repeat(MAX_LESSON_NOTE_CHARS + 1), NOW),
    { ok: false, reason: 'too-long' }
  );
  assert.deepEqual(upsertLessonNote([], null, 'نص', NOW), { ok: false, reason: 'bad-identity' });
  const atCap = upsertLessonNote([], identity, 'ح'.repeat(MAX_LESSON_NOTE_CHARS), NOW);
  assert.equal(atCap.ok, true);
});

test('upsert: at the 200 cap a new note is rejected but editing an existing one still works', () => {
  const many = Array.from({ length: MAX_LESSON_NOTES }, (_, i) =>
    note({ lessonKey: `k-${i}`, updatedAt: `2026-12-01T00:00:${String(i % 60).padStart(2, '0')}.000Z` })
  );
  const fresh = { lessonKey: 'k-new', title: 'درس جديد' };
  assert.deepEqual(upsertLessonNote(many, fresh, 'ملاحظة', NOW), { ok: false, reason: 'full' });
  const edit = upsertLessonNote(many, { lessonKey: 'k-7', title: 'درس' }, 'تعديل', LATER);
  assert.equal(edit.ok, true);
  if (!edit.ok) return;
  assert.equal(edit.notes.length, MAX_LESSON_NOTES);
  assert.equal(edit.notes[0].lessonKey, 'k-7');
});

test('delete: removes one note, deleting the last returns an empty list to write back', () => {
  const notes = [note(), note({ lessonKey: 'k-2', updatedAt: LATER })];
  assert.deepEqual(deleteLessonNote(notes, 'k-2').map(n => n.lessonKey), ['sec-3|physics|ch-1|2']);
  assert.deepEqual(deleteLessonNote([note()], 'sec-3|physics|ch-1|2'), []);
  assert.equal(deleteLessonNote(notes, 'مش موجود').length, 2);
  assert.deepEqual(deleteLessonNote(undefined, 'k'), []);
});

test('sanitize: malformed stored data is dropped or capped, duplicates keep the newest', () => {
  const raw = [
    null, 'نص', 42, {},
    { lessonKey: '', text: 'من غير هوية' },
    { lessonKey: 'k-1', text: '   ' },
    { lessonKey: 'k-1', title: 'قديم', text: 'نسخة قديمة', updatedAt: NOW },
    { lessonKey: 'k-1', title: 'جديد', text: 'نسخة جديدة', updatedAt: LATER },
    { lessonKey: 'k-2', title: 'طويل', text: 'ح'.repeat(MAX_LESSON_NOTE_CHARS + 500), updatedAt: 'مش تاريخ' },
    { lessonKey: 'k-3', text: 'من غير عنوان ولا تاريخ' }
  ];
  const clean = sanitizeLessonNotes(raw);
  assert.deepEqual(clean.map(n => n.lessonKey), ['k-1', 'k-2', 'k-3']);
  assert.equal(clean[0].text, 'نسخة جديدة');
  assert.equal(clean[1].text.length, MAX_LESSON_NOTE_CHARS);
  assert.equal(clean[1].updatedAt, '');
  assert.equal(clean[2].title, '');
  assert.ok(!JSON.stringify(clean).includes('undefined'));
  assert.deepEqual(sanitizeLessonNotes(undefined), []);
  assert.deepEqual(sanitizeLessonNotes('بايظ'), []);
});

test('sanitize: over the cap the newest 200 survive', () => {
  const many = Array.from({ length: MAX_LESSON_NOTES + 5 }, (_, i) =>
    note({ lessonKey: `k-${i}`, updatedAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString() })
  );
  const clean = sanitizeLessonNotes(many);
  assert.equal(clean.length, MAX_LESSON_NOTES);
  assert.equal(clean[0].lessonKey, `k-${MAX_LESSON_NOTES + 4}`);
  assert.ok(!clean.some(n => n.lessonKey === 'k-0'));
});

test('search: Arabic normalization finds hamza, ta marbuta, diacritics, and Arabic digits', () => {
  const notes = [
    note({ text: 'الإجابة لازم تكون بالمتر على الثانية، والدرس ٣ فيه مثال مهم' }),
    note({ lessonKey: 'k-2', title: 'الكيمياء، الروابط', subject: 'الكيمياء', chapter: 'الروابط', text: 'الرابطة التساهمية مشاركة إلكترونات', updatedAt: LATER })
  ];
  assert.deepEqual(searchLessonNotes(notes, 'الاجابه').map(n => n.lessonKey), ['sec-3|physics|ch-1|2']);
  assert.deepEqual(searchLessonNotes(notes, 'السَّرعة').map(n => n.lessonKey), ['sec-3|physics|ch-1|2']);
  assert.deepEqual(searchLessonNotes(notes, 'درس 3').map(n => n.lessonKey), ['sec-3|physics|ch-1|2']);
  assert.deepEqual(searchLessonNotes(notes, 'الكيمياء').map(n => n.lessonKey), ['k-2']);
  assert.deepEqual(searchLessonNotes(notes, 'مش موجود خالص'), []);
});

test('search: every token must match, title hits rank above body-only hits, empty returns all newest first', () => {
  const notes = [
    note({ lessonKey: 'body', title: 'درس أول', subject: 'الفيزياء', text: 'فيه كلمة السرعة جوّه النص', updatedAt: LATER }),
    note({ lessonKey: 'head', title: 'السرعة والتسارع', subject: 'الفيزياء', text: 'نص تاني', updatedAt: NOW })
  ];
  assert.deepEqual(searchLessonNotes(notes, 'السرعة').map(n => n.lessonKey), ['head', 'body']);
  assert.deepEqual(searchLessonNotes(notes, 'السرعة الفيزياء').map(n => n.lessonKey), ['head', 'body']);
  assert.deepEqual(searchLessonNotes(notes, 'السرعة الكيمياء'), []);
  assert.deepEqual(searchLessonNotes(notes, '  ').map(n => n.lessonKey), ['body', 'head']);
  assert.deepEqual(searchLessonNotes(undefined, 'السرعة'), []);
});

test('normalization matches the lesson search normalization exactly', () => {
  for (const sample of ['الإجابة الصحيحة', 'دَرْس ٣ في الكيمياء', 'الألف المقصورة ى والتاء ة', 'Velocity 12']) {
    assert.equal(normalizeNoteSearchText(sample), normalizeSearchText(sample));
  }
});

test('a note carries no score or result fields, only the student writing and its snapshot', () => {
  const created = upsertLessonNote([], lessonNoteIdentity(session())!, 'ملاحظتي', NOW);
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.deepEqual(
    Object.keys(created.note).sort(),
    ['chapter', 'lessonKey', 'subject', 'text', 'title', 'updatedAt']
  );
});

test('data export includes the notes allowlisted and scrubbed, and the summary prints them', () => {
  const student = {
    id: 'doc1', studentId: 'STU-1', fullName: 'Ahmed', fullNameAr: 'أحمد',
    email: 'a@example.com', phoneNumber: '0100', guardianPhoneNumber: '0111-GUARDIAN',
    nationalId: '30001011234567', avatarUrl: '', academicYear: 'Grade 12',
    academicYearAr: 'تالتة ثانوي', status: 'Active', subscriptionPlan: 'Pro',
    registrationDate: '2026-09-01', subscriptionExpiryDate: '2027-06-01',
    lastActivity: '2026-12-21', registeredDevices: [], uploadedPdfs: [],
    studyPlans: [], subjects: [], dailyTasks: [], activationHistory: [],
    revisionPlanner: { targetExamDate: '2027-06-15', daysRemaining: 1, rounds: [], weakPoints: [], nextMockExam: '' },
    performanceReport: {
      overallScore: 0, studyStreakDays: 0, totalHoursStudied: 0,
      quizAccuracyPercent: 0, averageDailyMinutes: 0, subjectMastery: [], weeklyActivity: []
    },
    overallProgress: 0,
    lessonNotes: [
      {
        ...note(),
        fcmToken: 'TOKEN-IN-NOTE', guardianPhone: '0111-GUARDIAN',
        notes: 'ADMIN-NOTE-SECRET', correct: 9, total: 10
      },
      { lessonKey: 'بايظة', text: '' }
    ]
  } as unknown as Student;
  const data = buildStudentDataExport(student, new Date(2026, 11, 21, 10, 30));
  const exported = data.lessonNotes as Record<string, unknown>[];
  assert.equal(exported.length, 1);
  assert.deepEqual(
    Object.keys(exported[0]).sort(),
    ['chapter', 'lessonKey', 'subject', 'text', 'title', 'updatedAt']
  );
  assert.equal(data.activitySummary.lessonNotes, 1);
  const json = JSON.stringify(data);
  for (const secret of ['TOKEN-IN-NOTE', '0111-GUARDIAN', 'ADMIN-NOTE-SECRET']) {
    assert.ok(!json.includes(secret), `leaked: ${secret}`);
  }
  const summary = buildArabicSummary(data);
  assert.match(summary, /ملاحظاتي على الدروس:/);
  assert.match(summary, /السرعة المتجهة ليها اتجاه/);

  const bare = { ...student, lessonNotes: undefined } as Student;
  const bareData = buildStudentDataExport(bare, new Date(2026, 11, 21, 10, 30));
  assert.deepEqual(bareData.lessonNotes, []);
  assert.equal(bareData.activitySummary.lessonNotes, 0);
  assert.match(buildArabicSummary(bareData), /لسه ما كتبتش ملاحظات على الدروس/);
});
