import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStudentReportSection,
  parentReportSubject,
  SECTION_SEPARATOR
} from '../api/_lib/parentReportEmail.ts';
import type { Student, StudySession } from '../src/types/index.ts';

const TODAY = '2026-11-22'; // الأحد

const session = (over: Partial<StudySession>): StudySession =>
  ({
    id: 's1',
    dayIndex: 0,
    date: TODAY,
    chapterTitle: 'Chapter 1',
    chapterTitleAr: 'الباب الأول',
    pageFrom: 1,
    pageTo: 5,
    durationMinutes: 45,
    kind: 'study',
    roundNumber: 0,
    title: 'Math, Chapter 1',
    titleAr: 'رياضيات، الباب الأول',
    isCompleted: true,
    ...over
  } as StudySession);

const student = (over: Record<string, unknown>): Student =>
  ({
    fullNameAr: 'أحمد محمد',
    fullName: 'Ahmed Mohamed',
    quizResults: [],
    ...over
  } as unknown as Student);

test('تقرير طالب بخطة وجلسات: أرقام الأسبوع والمادة الأضعف', () => {
  const s = student({
    generatedPlan: {
      id: 'p1',
      examDate: '2026-12-31',
      startDate: '2026-11-01',
      sessions: [
        session({ id: 'a', subjectId: 'math', subjectNameAr: 'رياضيات', isCompleted: true, durationMinutes: 60 }),
        session({ id: 'b', subjectId: 'math', subjectNameAr: 'رياضيات', isCompleted: false, date: '2026-11-21' }),
        session({ id: 'c', subjectId: 'ict', subjectNameAr: 'حاسبات', isCompleted: true, durationMinutes: 30 })
      ]
    },
    quizResults: [{ lessonId: 'l1', lessonTitle: 'L1', correct: 8, total: 10, at: `${TODAY}T10:00:00.000Z` }]
  });

  const text = buildStudentReportSection(s, TODAY);
  assert.ok(text, 'التقرير لازم يتبني');
  assert.match(text!, /أحمد محمد/);
  assert.match(text!, /الجلسات: 2 من 3/);
  assert.match(text!, /وقت المذاكرة/);
  assert.match(text!, /الاختبارات: 80%/);
  assert.match(text!, /تقدم الخطة/);
  assert.match(text!, /الامتحان: 2026-12-31/);
  // رياضيات أنجزت 1 من 2 (50%) مقابل حاسبات 1 من 1 → الأضعف رياضيات
  assert.match(text!, /المادة الأضعف: رياضيات — أنجز 1 من 2 جلسة/);
});

test('طالب بلا أي أصل في البيانات → null (رسالة فاضية ما تتبعتش)', () => {
  const empty = student({ generatedPlan: null, quizResults: [] });
  assert.equal(buildStudentReportSection(empty, TODAY), null);
});

test('طالب بخطة بلا جلسات في الأسبوع: التقرير يتبنى ويقول صفر بصدق', () => {
  const s = student({
    generatedPlan: {
      id: 'p1',
      examDate: '2026-12-31',
      startDate: '2026-11-01',
      sessions: [session({ id: 'old', date: '2026-10-01', isCompleted: true })]
    }
  });
  const text = buildStudentReportSection(s, TODAY);
  assert.ok(text);
  assert.match(text!, /الجلسات: 0 من 0/);
  assert.match(text!, /مفيش اختبارات في الفترة دي/);
  assert.match(text!, /تقدم الخطة/);
});

test('عنوان رسالة ولي الأمر: اسم واحد أو أكتر', () => {
  assert.equal(parentReportSubject(['أحمد']), 'تقرير أحمد الأسبوعي — SSP');
  assert.match(parentReportSubject(['أحمد', 'سارة']), /تقرير أحمد وسارة الأسبوعي/);
  assert.match(parentReportSubject(['أ', 'ب', 'ج', 'د']), /و1 آخرين/);
});

test('فاصل الأقسام ثابت وواضح', () => {
  assert.ok(SECTION_SEPARATOR.includes('━'));
});
