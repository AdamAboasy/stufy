import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildArabicSummary,
  buildStudentDataExport,
  exportFilenames,
  scrubForExport
} from '../src/lib/dataExport.ts';
import type { Student } from '../src/types/index.ts';

const NOW = new Date(2026, 11, 21, 10, 30); // 2026-12-21 محلي

const session = (id: string, date: string, done: boolean) => ({
  id, dayIndex: 0, date, chapterTitle: 'Ch', chapterTitleAr: 'باب',
  pageFrom: 1, pageTo: 5, durationMinutes: 40, kind: 'study' as const,
  roundNumber: 0, title: id, titleAr: `درس ${id}`, isCompleted: done,
  completedAt: done ? date : undefined
});

/** مستند طالب «ملوّث» بأسرار في كل حتة — التصدير لازم يطلع نضيف */
const polluted = (): Student => ({
  id: 'doc1', studentId: 'STU-2026-8941', ownerUid: 'UID-SECRET',
  fullName: 'Ahmed', fullNameAr: 'أحمد محمد', email: 'a@example.com',
  phoneNumber: '01000000000', guardianPhoneNumber: '0111-GUARDIAN',
  nationalId: '30001011234567', avatarUrl: 'data:image/jpeg;base64,AVATARSECRET',
  gender: 'male', academicYear: 'Grade 12', academicYearAr: 'تالتة ثانوي',
  status: 'Active', subscriptionPlan: 'Pro', registrationDate: '2026-09-01T00:00:00Z',
  subscriptionExpiryDate: '2027-06-01', lastActivity: '2026-12-21T08:00:00Z',
  registeredDevices: [{
    id: 'dev1', deviceName: 'Phone', deviceType: 'mobile', os: 'Android',
    browser: 'Chrome', ipAddress: '1.2.3.4', deviceFingerprint: 'FP-SECRET',
    lastActive: '2026-12-21'
  }],
  uploadedPdfs: [{
    id: 'b1', title: 'كتاب الفيزياء', subject: 'فيزياء', originalFilename: 'p.pdf',
    fileSizeMb: 3, pageCount: 200, uploadDate: '2026-09-02', isIndexed: true,
    analyzedSummary: '', keyConceptsCount: 10,
    fileUrl: 'https://files.example/SECRET', storagePath: 'books/SECRET'
  }],
  studyPlans: [], subjects: [], dailyTasks: [],
  reminder: { enabled: true, time: '19:00', restDays: [5], timeZone: 'Africa/Cairo', lastSentOn: '2026-12-20' },
  revisionPlanner: { targetExamDate: '2027-06-15', daysRemaining: 176, rounds: [], weakPoints: [], nextMockExam: '' },
  performanceReport: {
    overallScore: 80, studyStreakDays: 3, totalHoursStudied: 2,
    quizAccuracyPercent: 75, averageDailyMinutes: 40, subjectMastery: [], weeklyActivity: []
  },
  activationHistory: [{
    id: 'a1', code: 'ACT-SECRET-CODE', plan: 'Pro', durationMonths: 9,
    activatedAt: '2026-09-01', expiresAt: '2027-06-01', status: 'Active',
    paymentReference: 'PAY-SECRET', paymentMethod: 'vodafone'
  }],
  studyProfile: {
    stageId: 'sec-3', academicYear: 'Grade 12', academicYearAr: 'تالتة ثانوي',
    dailyHours: 4, daysOff: [5], revisionRounds: 2, examDate: '2027-06-15',
    subjectIds: ['physics'], routineNotes: 'بذاكر بعد العشا', updatedAt: '2026-09-01'
  },
  generatedPlan: {
    id: 'plan1', bookId: 'book1', bookTitle: 'منهج تالتة ثانوي', subject: 'عام',
    totalPages: 0, chapters: [], examDate: '2027-06-15', revisionRounds: 2,
    dailyMinutes: 240, startDate: '2026-12-19', firstPassEndDate: '2027-03-01',
    createdAt: '2026-12-19',
    sessions: [
      { ...session('s1', '2026-12-19', true), fcmToken: 'TOKEN-IN-SESSION' } as never,
      session('s2', '2026-12-20', true),
      session('s3', '2026-12-21', true),
      session('s4', '2026-12-22', false)
    ],
    rounds: []
  },
  curriculumStageId: 'sec-3',
  academicPath: { languageTrack: 'arabic', system: 'general', generalStream: 'science' },
  parentInvite: {
    code: 'INVITE-SECRET', email: 'g@example.com', nameAr: 'ولي', nameEn: 'G',
    phone: '0111-GUARDIAN', status: 'pending', createdAt: '2026-09-01'
  },
  quizResults: [
    { lessonId: 'l1', lessonTitle: 'الحركة', correct: 8, total: 10, at: '2026-12-20T20:00:00Z' },
    { lessonId: 'l2', lessonTitle: 'القوى', correct: 7, total: 10, at: '2026-12-21T20:00:00Z' }
  ],
  mistakeNotebook: [
    {
      questionId: 'q1', lessonId: 'l1', lessonTitle: 'الحركة', subject: 'physics',
      prompt: 'سرعة الجسم؟', format: 'mcq', options: ['أ', 'ب'], answer: 'ب',
      attempts: 2, firstWrongAt: '2026-12-18T10:00:00Z',
      lastWrongAt: '2026-12-20T10:00:00Z', dueOn: '2026-12-21',
      fcmToken: 'TOKEN-IN-MISTAKE', guardianPhone: '0111-GUARDIAN', notes: 'ADMIN-NOTE-SECRET'
    },
    {
      questionId: 'q2', lessonId: 'l2', lessonTitle: 'القوى', subject: 'physics',
      prompt: 'قوة الاحتكاك؟', format: 'blank', answer: 'تقل',
      attempts: 1, firstWrongAt: '2026-12-15T10:00:00Z',
      lastWrongAt: '2026-12-15T10:00:00Z', dueOn: '2026-12-18',
      masteredAt: '2026-12-20T10:00:00Z'
    },
    { questionId: 'broken', prompt: 'سجل بايظ من غير إجابة' }
  ],
  overallProgress: 42,
  notes: 'ADMIN-NOTE-SECRET',
  presence: { screen: 'home', at: '2026-12-21T09:00:00Z' },
  password: 'PASSWORD-SECRET',
  refreshToken: 'REFRESH-SECRET'
} as unknown as Student);

const SECRETS = [
  '30001011234567', 'FP-SECRET', 'ACT-SECRET-CODE', 'INVITE-SECRET', 'PAY-SECRET',
  'PASSWORD-SECRET', 'REFRESH-SECRET', 'TOKEN-IN-SESSION', 'UID-SECRET',
  '0111-GUARDIAN', 'AVATARSECRET', 'ADMIN-NOTE-SECRET', '1.2.3.4', 'books/SECRET', 'TOKEN-IN-MISTAKE'
];

test('export contains no secrets, national id, devices, codes or guardian data', () => {
  const json = JSON.stringify(buildStudentDataExport(polluted(), NOW));
  for (const secret of SECRETS) assert.ok(!json.includes(secret), `leaked: ${secret}`);
  for (const key of ['nationalId', 'registeredDevices', 'activationHistory', 'parentInvite', 'guardianPhoneNumber', 'avatarUrl', 'ownerUid', 'presence']) {
    assert.ok(!json.includes(`"${key}"`), `key present: ${key}`);
  }
});

test('export keeps the student own learning data', () => {
  const data = buildStudentDataExport(polluted(), NOW);
  assert.equal(data.profile.fullNameAr, 'أحمد محمد');
  assert.equal(data.profile.studentId, 'STU-2026-8941');
  const plan = data.plan as { sessions: unknown[]; bookTitle: string };
  assert.equal(plan.bookTitle, 'منهج تالتة ثانوي');
  assert.equal(plan.sessions.length, 4);
  assert.equal((data.quizResults as unknown[]).length, 2);
  assert.equal((data.uploadedBooks as { title: string }[])[0].title, 'كتاب الفيزياء');
  assert.equal((data.studyProfile as { routineNotes: string }).routineNotes, 'بذاكر بعد العشا');
});

test('activity summary: sessions, minutes, streak, quiz accuracy', () => {
  const a = buildStudentDataExport(polluted(), NOW).activitySummary;
  assert.deepEqual(
    [a.sessionsTotal, a.sessionsCompleted, a.completedMinutes, a.activeDays, a.streakCurrent, a.streakActiveToday, a.lastActiveDate],
    [4, 3, 120, 3, 3, true, '2026-12-21']
  );
  assert.deepEqual([a.quizCount, a.quizCorrect, a.quizTotal, a.quizAccuracyPercent], [2, 15, 20, 75]);
});

test('empty plan and quizzes stay honest (null accuracy, no invented streak)', () => {
  const bare = { ...polluted(), generatedPlan: null, quizResults: [] } as Student;
  const data = buildStudentDataExport(bare, NOW);
  assert.equal(data.plan, null);
  assert.equal(data.activitySummary.quizAccuracyPercent, null);
  assert.equal(data.activitySummary.streakCurrent, 0);
  assert.match(buildArabicSummary(data), /لسه ما عملتش خطة/);
  assert.match(buildArabicSummary(data), /لسه ما حلّيتش اختبارات/);
});

test('arabic summary is readable, dated, and built from sanitized data only', () => {
  const text = buildArabicSummary(buildStudentDataExport(polluted(), NOW));
  assert.match(text, /أحمد محمد/);
  assert.match(text, /جلسات خلّصتها: 3 من 4/);
  assert.match(text, /الحركة: 8\/10/);
  assert.match(text, /مش شامل: الرقم القومي/);
  assert.match(text, /ماتبعتش لأي حد/);
  for (const secret of SECRETS) assert.ok(!text.includes(secret), `summary leaked: ${secret}`);
});

test('filenames carry the local date', () => {
  assert.deepEqual(exportFilenames(NOW), {
    json: 'ssp-my-data-2026-12-21.json',
    summary: 'ssp-my-summary-2026-12-21.txt'
  });
});

test('scrub removes nested secrets and data urls but keeps learning fields', () => {
  const out = scrubForExport({
    titleAr: 'درس', routineNotes: 'ملاحظتي', code: 'X', nested: { deviceId: 'D', pageFrom: 3 },
    img: 'data:image/png;base64,ZZZ', list: [{ apiToken: 'T', correct: 5 }]
  }) as Record<string, unknown>;
  assert.equal(out.titleAr, 'درس');
  assert.equal(out.routineNotes, 'ملاحظتي');
  assert.ok(!('code' in out));
  assert.deepEqual(out.nested, { pageFrom: 3 });
  assert.equal(out.img, null);
  assert.deepEqual(out.list, [{ correct: 5 }]);
});

test('export includes the mistake notebook allowlisted, secrets still excluded', () => {
  const data = buildStudentDataExport(polluted(), NOW);
  const notebook = data.mistakeNotebook as Record<string, unknown>[];
  // السجل البايظ بيترمي، والاتنين الصالحين بيعدّوا بحقولهم الدراسية بس
  assert.equal(notebook.length, 2);
  assert.equal(notebook[0].prompt, 'سرعة الجسم؟');
  assert.equal(notebook[0].answer, 'ب');
  assert.deepEqual(notebook[0].options, ['أ', 'ب']);
  assert.equal(notebook[0].dueOn, '2026-12-21');
  assert.ok(!('fcmToken' in notebook[0]));
  assert.ok(!('guardianPhone' in notebook[0]));
  assert.ok(!('notes' in notebook[0]));
  const a = data.activitySummary;
  assert.deepEqual([a.mistakesActive, a.mistakesDue, a.mistakesMastered], [1, 1, 1]);
  const json = JSON.stringify(data);
  for (const secret of SECRETS) assert.ok(!json.includes(secret), `leaked: ${secret}`);
  const text = buildArabicSummary(data);
  assert.match(text, /دفتر الأخطاء:/);
  assert.match(text, /مستحق إعادة دلوقتي: 1/);
  for (const secret of SECRETS) assert.ok(!text.includes(secret), `summary leaked: ${secret}`);
});

test('student without a notebook exports an empty one, honestly', () => {
  const bare = { ...polluted(), mistakeNotebook: undefined } as Student;
  const data = buildStudentDataExport(bare, NOW);
  assert.deepEqual(data.mistakeNotebook, []);
  assert.deepEqual(
    [data.activitySummary.mistakesActive, data.activitySummary.mistakesDue, data.activitySummary.mistakesMastered],
    [0, 0, 0]
  );
  assert.match(buildArabicSummary(data), /لسه مفيش أسئلة في دفتر الأخطاء/);
});
