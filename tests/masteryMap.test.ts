import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MASTERY_MAX_LESSONS_PER_CHAPTER,
  buildMasteryMap
} from '../src/lib/masteryMap.ts';
import type { StageCurriculum } from '../src/data/curriculum.ts';
import type { QuizResult, StudySession } from '../src/types/index.ts';

const TODAY = '2026-12-21';

const curriculum: StageCurriculum = {
  stageId: 'sec-1',
  labelAr: 'الصف الأول الثانوي',
  labelEn: '1st Secondary',
  weeklyHours: 16,
  subjects: [
    {
      id: 'math',
      name: 'Math',
      nameAr: 'الرياضيات',
      chapters: [
        {
          id: 'sec-1-math-ch-1',
          titleAr: 'الجبر',
          titleEn: 'Algebra',
          lessons: 5,
          lessonList: [{ title: 'المجموعات' }, { title: 'المعادلات' }]
        },
        { id: 'sec-1-math-ch-2', titleAr: 'الهندسة', titleEn: 'Geometry', lessons: 2 }
      ]
    },
    {
      id: 'arabic',
      name: 'Arabic',
      nameAr: 'اللغة العربية',
      chapters: [
        { id: 'sec-1-arabic-ch-1', titleAr: 'النحو', titleEn: 'Grammar', lessons: 3 }
      ]
    },
    {
      id: 'art',
      name: 'Art',
      nameAr: 'التربية الفنية',
      optionalByDefault: true,
      chapters: [
        { id: 'sec-1-art-ch-1', titleAr: 'الرسم', titleEn: 'Drawing', lessons: 4 }
      ]
    }
  ]
};

const lessonId = (subject: string, chapter: string, n: number): string =>
  `sec-1|${subject}|${chapter}|${n}`;

let seq = 0;
const session = (over: Partial<StudySession>): StudySession => ({
  id: `s${++seq}`,
  dayIndex: 0,
  date: TODAY,
  chapterTitle: 'Algebra',
  chapterTitleAr: 'الجبر',
  pageFrom: 1,
  pageTo: 5,
  durationMinutes: 45,
  kind: 'study',
  roundNumber: 0,
  title: 'Math — Algebra',
  titleAr: 'الرياضيات، الجبر',
  isCompleted: false,
  subjectId: 'math',
  ...over
});

const quiz = (over: Partial<QuizResult>): QuizResult => ({
  lessonId: 'bank-1',
  lessonTitle: 'المجموعات',
  correct: 2,
  total: 5,
  at: '2026-12-20T10:00:00Z',
  curriculumLessonId: lessonId('math', 'sec-1-math-ch-1', 1),
  ...over
});

const baseSessions = (): StudySession[] => [
  session({
    id: 'done-1',
    lessonId: lessonId('math', 'sec-1-math-ch-1', 1),
    date: '2026-12-19',
    isCompleted: true
  }),
  session({
    id: 'overdue-2',
    lessonId: lessonId('math', 'sec-1-math-ch-1', 2),
    date: '2026-12-20'
  }),
  session({
    id: 'today-3',
    lessonId: lessonId('math', 'sec-1-math-ch-1', 3),
    date: TODAY
  }),
  session({
    id: 'upcoming-4',
    lessonId: lessonId('math', 'sec-1-math-ch-1', 4),
    date: '2026-12-23'
  })
  // الدرس الخامس مالوش جلسة: مش في الخطة
];

test('lesson statuses come from the primary session date and completion', () => {
  const map = buildMasteryMap({
    curriculum,
    sessions: baseSessions(),
    guardianReportingInPlan: false,
    today: TODAY
  });
  const chapter = map.subjects[0].chapters[0];
  assert.deepEqual(
    chapter.lessons.map(l => l.status),
    ['done', 'overdue', 'in-progress', 'upcoming', 'not-in-plan']
  );
  assert.equal(chapter.lessons[0].title, 'المجموعات');
  assert.equal(chapter.lessons[2].title, '');
  assert.equal(chapter.lessons[1].sessionId, 'overdue-2');
  assert.equal(chapter.lessons[1].sessionDate, '2026-12-20');
  assert.equal('sessionId' in chapter.lessons[4], false);
  assert.deepEqual(chapter.counts, {
    total: 5,
    done: 1,
    inProgress: 1,
    upcoming: 1,
    overdue: 1,
    notInPlan: 1,
    completionPercent: 20
  });
});

test('subject and totals aggregate chapters, optional subjects stay out of totals', () => {
  const map = buildMasteryMap({
    curriculum,
    sessions: baseSessions(),
    guardianReportingInPlan: false,
    today: TODAY
  });
  const math = map.subjects[0];
  assert.equal(math.counts.total, 7);
  assert.equal(math.counts.done, 1);
  assert.equal(math.counts.completionPercent, 14);
  assert.equal(map.subjects[2].chosen, false);
  // المجمل للمواد المختارة بس: رياضيات وعربي، من غير الفنية الاختيارية
  assert.equal(map.totals.total, 10);
  assert.equal(map.totals.done, 1);
  assert.equal(map.totals.completionPercent, 10);
});

test('chosen subject ids narrow the totals and mark the rest unchosen', () => {
  const map = buildMasteryMap({
    curriculum,
    sessions: baseSessions(),
    guardianReportingInPlan: false,
    chosenSubjectIds: ['math'],
    today: TODAY
  });
  assert.equal(map.subjects[1].chosen, false);
  assert.equal(map.totals.total, 7);
});

test('a completed duplicate wins and a spaced review alone never completes a lesson', () => {
  const map = buildMasteryMap({
    curriculum,
    sessions: [
      session({
        id: 'open-old',
        lessonId: lessonId('math', 'sec-1-math-ch-1', 1),
        date: '2026-12-18'
      }),
      session({
        id: 'done-new',
        lessonId: lessonId('math', 'sec-1-math-ch-1', 1),
        date: '2026-12-22',
        isCompleted: true
      }),
      session({
        id: 'review-only',
        lessonId: lessonId('math', 'sec-1-math-ch-1', 2),
        kind: 'revision',
        spacedReviewOf: 'whatever',
        date: '2026-12-19',
        isCompleted: true
      }),
      session({
        id: 'mock',
        lessonId: lessonId('math', 'sec-1-math-ch-1', 3),
        kind: 'mock',
        date: '2026-12-19',
        isCompleted: true
      })
    ],
    guardianReportingInPlan: false,
    today: TODAY
  });
  const lessons = map.subjects[0].chapters[0].lessons;
  assert.equal(lessons[0].status, 'done');
  assert.equal(lessons[0].sessionId, 'done-new');
  assert.equal(lessons[1].status, 'not-in-plan');
  assert.equal(lessons[2].status, 'not-in-plan');
});

test('overdue beats today and upcoming when a lesson has several open sessions', () => {
  const map = buildMasteryMap({
    curriculum,
    sessions: [
      session({
        id: 'future',
        lessonId: lessonId('math', 'sec-1-math-ch-1', 1),
        date: '2026-12-25'
      }),
      session({
        id: 'late',
        lessonId: lessonId('math', 'sec-1-math-ch-1', 1),
        date: '2026-12-20'
      }),
      session({
        id: 'bad-date',
        lessonId: lessonId('math', 'sec-1-math-ch-1', 2),
        date: 'not-a-date'
      })
    ],
    guardianReportingInPlan: false,
    today: TODAY
  });
  const lessons = map.subjects[0].chapters[0].lessons;
  assert.equal(lessons[0].status, 'overdue');
  assert.equal(lessons[0].sessionId, 'late');
  // تاريخ بايظ: في الخطة بس من غير يوم مخترع
  assert.equal(lessons[1].status, 'upcoming');
  assert.equal('sessionDate' in lessons[1], false);
});

test('legacy sessions without lesson ids fill their chapter in date order', () => {
  const legacy = (id: string, date: string, done: boolean): StudySession =>
    session({ id, date, isCompleted: done, lessonId: undefined });
  const map = buildMasteryMap({
    curriculum,
    sessions: [
      legacy('legacy-2', '2026-12-22', false),
      legacy('legacy-1', '2026-12-19', true),
      // مادة تانية بنفس عنوان الباب ما تسرقش جلسات الرياضيات
      session({
        id: 'other-subject',
        subjectId: 'arabic',
        date: '2026-12-18',
        isCompleted: true,
        lessonId: undefined
      })
    ],
    guardianReportingInPlan: false,
    today: TODAY
  });
  const lessons = map.subjects[0].chapters[0].lessons;
  assert.equal(lessons[0].status, 'done');
  assert.equal(lessons[0].sessionId, 'legacy-1');
  assert.equal(lessons[1].status, 'upcoming');
  assert.equal(lessons[1].sessionId, 'legacy-2');
  assert.equal(lessons[2].status, 'not-in-plan');
});

test('legacy fill does not mix into a chapter that already has identified sessions', () => {
  const map = buildMasteryMap({
    curriculum,
    sessions: [
      session({
        id: 'identified-3',
        lessonId: lessonId('math', 'sec-1-math-ch-1', 3),
        date: '2026-12-23'
      }),
      session({ id: 'legacy-x', date: '2026-12-19', isCompleted: true, lessonId: undefined })
    ],
    guardianReportingInPlan: false,
    today: TODAY
  });
  const lessons = map.subjects[0].chapters[0].lessons;
  assert.equal(lessons[0].status, 'not-in-plan');
  assert.equal(lessons[2].status, 'upcoming');
});

test('quiz detail shows for the student when guardian reporting is not in the plan', () => {
  const map = buildMasteryMap({
    curriculum,
    sessions: baseSessions(),
    quizResults: [
      quiz({ correct: 2, total: 5 }),
      quiz({
        lessonId: 'bank-2',
        curriculumLessonId: lessonId('math', 'sec-1-math-ch-1', 2),
        correct: 9,
        total: 10,
        at: '2026-12-20T11:00:00Z'
      }),
      // نتيجة صفحة أسئلة من غير هوية منهج: تتعدّ لوحدها ومش بتتلون على درس
      quiz({ lessonId: 'bank-3', curriculumLessonId: undefined, correct: 0, total: 5 })
    ],
    guardianReportingInPlan: false,
    today: TODAY
  });
  const chapter = map.subjects[0].chapters[0];
  assert.deepEqual(chapter.lessons[0].quiz, {
    attempts: 1,
    latestPercent: 40,
    isWeak: true
  });
  assert.deepEqual(chapter.lessons[1].quiz, {
    attempts: 1,
    latestPercent: 90,
    isWeak: false
  });
  assert.equal('quiz' in chapter.lessons[2], false);
  assert.deepEqual(chapter.quiz, { attemptedLessons: 2, weakLessons: 1, attempts: 2 });
  assert.deepEqual(map.subjects[0].quiz, {
    attemptedLessons: 2,
    weakLessons: 1,
    attempts: 2
  });
  assert.deepEqual(map.quiz, { attemptedLessons: 2, weakLessons: 1, attempts: 2 });
  assert.equal(map.unmappedQuizLessons, 1);
  assert.equal(map.showQuizDetail, true);
});

test('guardian reporting in the plan removes quiz detail from the data shape itself', () => {
  const withScores = (correct: number): ReturnType<typeof buildMasteryMap> =>
    buildMasteryMap({
      curriculum,
      sessions: baseSessions(),
      quizResults: [quiz({ correct, total: 5 })],
      guardianReportingInPlan: true,
      today: TODAY
    });
  const weak = withScores(0);
  const strong = withScores(5);
  // تغيير الدرجة ما يغيّرش أي حقل: مفيش تسريب من ترتيب ولا لون ولا عدّاد
  assert.deepEqual(weak, strong);
  assert.equal(weak.showQuizDetail, false);
  assert.equal('quiz' in weak, false);
  assert.equal('unmappedQuizLessons' in weak, false);
  for (const subject of weak.subjects) {
    assert.equal('quiz' in subject, false);
    for (const chapter of subject.chapters) {
      assert.equal('quiz' in chapter, false);
      for (const lesson of chapter.lessons) assert.equal('quiz' in lesson, false);
    }
  }
  const serialized = JSON.stringify(weak);
  assert.equal(serialized.includes('latestPercent'), false);
  assert.equal(serialized.includes('isWeak'), false);
  // حالة الإتمام المحايدة لسه باينة للطالب زي ما هي
  assert.equal(weak.subjects[0].chapters[0].lessons[0].status, 'done');
});

test('no plan means every lesson is honestly not in plan', () => {
  const map = buildMasteryMap({
    curriculum,
    sessions: [],
    guardianReportingInPlan: false,
    today: TODAY
  });
  assert.equal(map.totals.notInPlan, map.totals.total);
  assert.equal(map.totals.completionPercent, 0);
});

test('malformed curriculum, sessions, and quiz data never throw', () => {
  const empty = buildMasteryMap({
    curriculum: null,
    sessions: null,
    quizResults: null,
    guardianReportingInPlan: false,
    today: TODAY
  });
  assert.deepEqual(empty.subjects, []);
  assert.equal(empty.totals.total, 0);

  const broken = buildMasteryMap({
    curriculum: {
      stageId: 'sec-1',
      labelAr: 'x',
      labelEn: 'x',
      weeklyHours: 1,
      subjects: [
        null,
        { id: 'math', name: 'Math', nameAr: 'الرياضيات', chapters: 'nope' },
        {
          id: 'math',
          name: 'Duplicate',
          nameAr: 'مكررة',
          chapters: [{ id: 'c1', titleAr: 'باب', titleEn: 'Ch', lessons: 3 }]
        },
        {
          id: 'science',
          name: 'Science',
          nameAr: 'العلوم',
          chapters: [
            null,
            { id: 'c1', titleAr: 'باب', titleEn: 'Ch', lessons: -4 },
            { id: 'c2', titleAr: 'باب كبير', titleEn: 'Big', lessons: 1e9 },
            { id: 'c2', titleAr: 'مكرر', titleEn: 'Dup', lessons: 3 }
          ]
        }
      ]
    } as unknown as StageCurriculum,
    sessions: [null, undefined, { kind: 'study' }] as unknown as StudySession[],
    quizResults: [null, { lessonId: 'x', correct: 'y', total: 0 }] as unknown as QuizResult[],
    guardianReportingInPlan: false,
    today: 'bogus'
  });
  assert.equal(broken.subjects.length, 2);
  assert.equal(broken.subjects[0].chapters.length, 0);
  assert.equal(broken.subjects[1].chapters.length, 2);
  assert.equal(broken.subjects[1].chapters[0].counts.total, 0);
  assert.equal(
    broken.subjects[1].chapters[1].counts.total,
    MASTERY_MAX_LESSONS_PER_CHAPTER
  );
});

test('a large curriculum with a large plan stays fast', () => {
  const subjects = Array.from({ length: 60 }, (_, s) => ({
    id: `sub-${s}`,
    name: `Subject ${s}`,
    nameAr: `مادة ${s}`,
    chapters: Array.from({ length: 20 }, (_, c) => ({
      id: `big-sub-${s}-ch-${c}`,
      titleAr: `باب ${c}`,
      titleEn: `Chapter ${c}`,
      lessons: 25
    }))
  }));
  const big: StageCurriculum = {
    stageId: 'big',
    labelAr: 'كبير',
    labelEn: 'Big',
    weeklyHours: 10,
    subjects
  };
  const sessions: StudySession[] = [];
  for (const subject of subjects) {
    for (const chapter of subject.chapters) {
      for (let n = 1; n <= chapter.lessons; n += 1) {
        sessions.push(
          session({
            id: `${chapter.id}-${n}`,
            subjectId: subject.id,
            lessonId: `big|${subject.id}|${chapter.id}|${n}`,
            date: n % 3 === 0 ? '2026-12-19' : '2026-12-23',
            isCompleted: n % 3 === 0
          })
        );
      }
    }
  }
  const started = Date.now();
  const map = buildMasteryMap({
    curriculum: big,
    sessions,
    guardianReportingInPlan: true,
    today: TODAY
  });
  const elapsed = Date.now() - started;
  assert.equal(map.totals.total, 60 * 20 * 25);
  assert.equal(map.totals.done, 60 * 20 * 8);
  assert.ok(elapsed < 3000, `mastery map took ${elapsed}ms for 30k lessons`);
});

test('the curriculum screen wires the map, accordion, and lesson questions', () => {
  const screen = readFileSync(
    new URL('../src/components/student/CurriculumScreen.tsx', import.meta.url),
    'utf8'
  );
  assert.ok(screen.includes('buildMasteryMap'));
  assert.ok(screen.includes('weaknessAudience(student)'));
  assert.ok(screen.includes('خريطة إتقان المنهج'));
  assert.ok(screen.includes('aria-expanded'));
  assert.ok(screen.includes('role="progressbar"'));
  assert.ok(screen.includes('aria-valuenow'));
  assert.ok(screen.includes('min-h-[44px]'));
  assert.ok(screen.includes('onOpenLesson'));
  // مفيش شرطة em dash في النصوص الجديدة
  assert.equal(screen.includes('—'), false);
  const dashboard = readFileSync(
    new URL('../src/components/student/StudentDashboardView.tsx', import.meta.url),
    'utf8'
  );
  assert.ok(dashboard.includes('onOpenLesson={session => {'));
});
