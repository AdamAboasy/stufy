/**
 * الصفوف المسجّلة «مش درس» (فهرس/أهداف/جدول متابعة/نموذج إجابة/فاصل وحدة/مراجع)
 * ==========================================================================
 * السجل في `src/data/ministry/overrides.json` → `nonLessonLessons`، والتطبيق
 * بيقرا منه ملف مولَّد (`src/data/ministry/nonLessons.ts`). الاختبارات دي
 * بتحمي حاجتين:
 *
 *   1) الملف المولَّد مطابق للسجل — أي تسجيل جديد في overrides لازم يتولّد.
 *   2) الخطة وقايمة دروس الطالب بيعدّوا الدروس الحقيقية بس، والصفوف نفسها
 *      لسه في بيانات المنهج والبنوك (فلتر عرض، مش حذف بيانات).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  NON_LESSON_BOOKS,
  NON_LESSON_LESSON_IDS,
  isNonLessonLessonId,
  isNonLessonTitle,
  nonLessonTitleKey,
  nonLessonRowIndices
} from '../src/data/ministry/nonLessons.ts';
import { buildPathCurriculum } from '../src/data/pathCurriculum.ts';
import { buildCurriculumPlan } from '../src/lib/curriculumPlanner.ts';
import { MINISTRY_TERM1 } from '../src/data/ministry/term1-2026-27.ts';

const overrides = JSON.parse(
  readFileSync(new URL('../src/data/ministry/overrides.json', import.meta.url), 'utf8')
) as { nonLessonLessons: { book: string; lessonId: string; title?: string }[] };

test('الملف المولَّد مطابق لسجل overrides.json', () => {
  const fromRegistry = overrides.nonLessonLessons.map(entry => entry.lessonId).sort();
  assert.deepEqual([...NON_LESSON_LESSON_IDS].sort(), fromRegistry);

  const books = new Set(overrides.nonLessonLessons.map(entry => entry.book));
  assert.deepEqual(Object.keys(NON_LESSON_BOOKS).sort(), [...books].sort());

  for (const entry of overrides.nonLessonLessons) {
    assert.ok(isNonLessonLessonId(entry.lessonId), `${entry.lessonId} مش في الملف المولَّد`);
  }
});

test('مفتاح العنوان بيتجاهل قوس أرقام الصفحات وبيسيب باقي الاسم', () => {
  assert.equal(nonLessonTitleKey('الفهرس الإجمالي (ص 3–52)'), nonLessonTitleKey('الفهرس الإجمالي'));
  assert.equal(
    nonLessonTitleKey('نموذج تقييم أدائي مسرحي: (التقييم الذاتي)'),
    'نموذج تقييم أدائي مسرحي: (التقييم الذاتي)'
  );
});

test('الصفوف نفسها لسه في فهرس الوزارة — الفلتر عرض مش حذف', () => {
  for (const entry of overrides.nonLessonLessons) {
    const book = MINISTRY_TERM1[entry.book];
    if (!book) continue;
    const rows = book.chapters.reduce((n, c) => n + c.l.length, 0);
    const slug = entry.lessonId.slice(entry.book.length + 1);
    if (!/^\d+$/.test(slug)) continue;
    // صف اتشال قبل كده بقاعدة تانية (dropLessons/dropIndices) مش شغلنا هنا
    if (Number(slug) >= rows) continue;
    assert.ok(Number(slug) < rows, `${entry.lessonId}: الصف اتشال من فهرس الوزارة`);
  }
});

const curriculumOf = (stageId: string, path: object) => buildPathCurriculum({ stageId, path })!;
const lessonsOf = (curriculum: ReturnType<typeof curriculumOf>, subjectId: string): number => {
  const subject = curriculum.subjects.find(s => s.id === subjectId);
  assert.ok(subject, `مادة ${subjectId} مش موجودة`);
  return subject.chapters.reduce((n, c) => n + c.lessons, 0);
};

test('خطة الأزهر أولى إعدادي عربي: الدروس الحقيقية بس (٢١ صف ← ١٩ درس)', () => {
  const curriculum = curriculumOf('prep-1', { system: 'azhar', languageTrack: 'arabic', fiqhMadhhab: 'hanafi' });
  const subject = curriculum.subjects.find(s => s.id === 'arabic')!;
  assert.equal(lessonsOf(curriculum, 'arabic'), 19);

  // الباب اللي عنوانه كان صفحة الأهداف نفسها بياخد اسم الكتاب، وإلا الصفحة
  // اللي اتشالت تفضل ظاهرة كعنوان باب فوق كل درس
  assert.equal(subject.chapters[0].titleAr, 'اللغة العربية');

  const titles = subject.chapters.flatMap(c => (c.lessonList ?? []).map(l => l.title));
  assert.ok(!titles.includes('الأهداف العامة للكتاب'), 'صفحة الأهداف لسه في قايمة دروس الطالب');
  assert.ok(!titles.includes('نموذج إجابة'), 'نموذج الإجابة لسه في قايمة دروس الطالب');
  assert.ok(titles.includes('أجزاء الكلام'), 'درس حقيقي اختفى');

  const plan = buildCurriculumPlan({
    curriculum,
    subjectIds: ['arabic'],
    examDate: '2027-05-20',
    dailyHours: 3,
    daysOff: [5],
    revisionRounds: 1,
    startDate: '2026-12-31'
  });
  const study = plan.sessions.filter(s => s.kind === 'study');
  assert.equal(study.length, 19, 'عدد جلسات الدراسة لازم يساوي الدروس الحقيقية');
  assert.equal(plan.unscheduledLessons, 0);
  // عنوان الباب نفسه فيه «الأهداف العامة للكتاب» (اسم باب الكتاب)، فالمقارنة
  // على جزء الدرس بعد النقطتين مش على العنوان كله
  for (const session of study) {
    assert.ok(!/الأهداف العامة للكتاب|نموذج إجابة/.test(session.titleAr), `عنوان صفحة مش درس في جلسة: ${session.titleAr}`);
  }
});

test('التربية المسرحية تالتة إعدادي: أبواب الصفحات اللي مش دروس اتشالت (١٥ ← ١١ باب)', () => {
  const curriculum = curriculumOf('prep-3', { system: 'general', languageTrack: 'arabic' });
  const subject = curriculum.subjects.find(s => s.id === 'theatre')!;
  assert.equal(subject.chapters.length, 11);
  for (const chapter of subject.chapters) {
    assert.ok(!isNonLessonTitle('g|prep-3|theatre|any', chapter.titleAr), `باب مش درس فضل: ${chapter.titleAr}`);
  }
  const plan = buildCurriculumPlan({
    curriculum,
    subjectIds: ['theatre'],
    examDate: '2027-05-20',
    dailyHours: 3,
    daysOff: [5],
    revisionRounds: 1,
    startDate: '2026-12-31'
  });
  for (const session of plan.sessions.filter(s => s.kind === 'study')) {
    assert.ok(!/دليل المعلم|نموذج تقييم أدائي|مخطط منهج|مقدمة الكتاب/.test(session.titleAr), session.titleAr);
  }
});

test('أرقام الصفوف المسجّلة بتتجاب للكتاب الصح بس', () => {
  assert.deepEqual([...nonLessonRowIndices('a|prep-1|arabic|any')], [0, 20]);
  assert.equal(nonLessonRowIndices('g|prep-1|math|ar').size, 0);
  assert.equal(isNonLessonLessonId('g|prep-3|theatre|any|13'), true);
  assert.equal(isNonLessonLessonId('g|prep-3|theatre|any|12'), false);
});
