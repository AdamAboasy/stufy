import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLessonSearchIndex,
  normalizeSearchText,
  searchLessonIndex,
  searchLessons,
  MAX_LESSON_SEARCH_LIMIT
} from '../src/lib/lessonSearch.ts';
import { curriculumLessonId } from '../src/lib/curriculumPlanner.ts';
import type { StageCurriculum } from '../src/data/curriculum.ts';
import type { BankMeta } from '../src/lib/questionIndex.ts';
import type { StudySession } from '../src/types/index.ts';

/**
 * بحث الدرس: تطبيع عربي، ترتيب، فلترة طالب، دمج منهج وبنك، وحالة
 * خطة. النتيجة مفيهاش درجات أبدًا، وصفحة الكتاب من البيانات بس.
 */

const curriculum: StageCurriculum = {
  stageId: 'sec-3',
  labelAr: 'تالتة ثانوي',
  labelEn: 'Grade 12',
  weeklyHours: 14,
  subjects: [
    {
      id: 'physics',
      name: 'Physics',
      nameAr: 'الفيزياء',
      chapters: [
        {
          id: 'sec-3-physics-m1',
          titleAr: 'التيار الكهربي',
          titleEn: 'Electric Current',
          lessons: 3,
          lessonList: [
            { title: 'الإلكترونات الحرة', page: 10, pageTo: 14 },
            { title: 'قانون أوم', page: 15, pageTo: 20 },
            { title: 'المقاومة النوعية', page: 21 }
          ]
        },
        {
          id: 'sec-3-physics-m2',
          titleAr: 'الفيزياء الحديثة',
          titleEn: 'Modern Physics',
          lessons: 2
        }
      ]
    },
    {
      id: 'arabic',
      name: 'Arabic',
      nameAr: 'اللغة العربية',
      chapters: [
        {
          id: 'sec-3-arabic-m1',
          titleAr: 'النحو',
          titleEn: 'Grammar',
          lessons: 2,
          lessonList: [{ title: 'المدرسة والهمزة' }, { title: 'درس ٣ في النحو', page: 30 }]
        }
      ]
    }
  ]
};

const metas: BankMeta[] = [
  {
    bookKey: 'g|sec-3|physics|ar',
    file: 'physics.json',
    questions: 30,
    problems: 0,
    lessons: [
      ['0', 'قانون اوم', 15, 20, 12, 3, 0, 15],
      ['1', 'قاعدة كيرشوف', 25, 29, 8, 0, 0, 8],
      ['2', 'درس بلا أسئلة', 40, 41, 0, 0, 0, 0]
    ]
  },
  {
    // بنك أزهر وبنك مرحلة تانية: فلتر الطالب لازم يشيلهم
    bookKey: 'a|sec-3|physics|ar',
    file: 'azhar.json',
    questions: 5,
    problems: 0,
    lessons: [['0', 'قانون أوم الأزهري', 1, 2, 5, 0, 0, 5]]
  },
  {
    bookKey: 'g|sec-2|physics|ar',
    file: 'sec2.json',
    questions: 5,
    problems: 0,
    lessons: [['0', 'قانون أوم القديم', 1, 2, 5, 0, 0, 5]]
  }
];

const session = (over: Partial<StudySession>): StudySession => ({
  id: 's1',
  dayIndex: 0,
  date: '2026-12-21',
  chapterTitle: 'Electric Current',
  chapterTitleAr: 'التيار الكهربي',
  pageFrom: 0,
  pageTo: 0,
  durationMinutes: 45,
  kind: 'study',
  roundNumber: 0,
  title: 'Physics — Electric Current: قانون أوم',
  titleAr: 'الفيزياء، التيار الكهربي: قانون أوم (ص 15–20)',
  isCompleted: false,
  subjectId: 'physics',
  subjectNameAr: 'الفيزياء',
  ...over
});

test('التطبيع: همزة وتاء مربوطة وتشكيل وتطويل وأرقام عربية بنفس نتيجة بحث المدرس', () => {
  assert.equal(normalizeSearchText('الإِلِكْتْرُونَات'), normalizeSearchText('الالكترونات'));
  assert.equal(normalizeSearchText('المدرسة'), normalizeSearchText('المدرسه'));
  assert.equal(normalizeSearchText('الفيزيـــاء'), normalizeSearchText('الفيزياء'));
  assert.equal(normalizeSearchText('درس ٣'), normalizeSearchText('درس 3'));
  assert.equal(normalizeSearchText('درس ۳'), 'درس 3');

  const byHamza = searchLessons({ curriculum, metas: [], query: 'الالكترونات' });
  assert.equal(byHamza[0]?.title, 'الإلكترونات الحرة');
  const byTa = searchLessons({ curriculum, metas: [], query: 'المدرسه' });
  assert.equal(byTa[0]?.title, 'المدرسة والهمزة');
  const byDigit = searchLessons({ curriculum, metas: [], query: 'درس 3' });
  assert.equal(byDigit[0]?.title, 'درس ٣ في النحو');
});

test('الترتيب: مطابق ثم بداية عنوان ثم جوّه العنوان ثم باب أو مادة', () => {
  const rankCurriculum: StageCurriculum = {
    ...curriculum,
    subjects: [
      {
        id: 'math',
        name: 'Math',
        nameAr: 'الرياضيات',
        chapters: [
          {
            id: 'c1',
            titleAr: 'التفاضل',
            titleEn: 'Calculus',
            lessons: 4,
            lessonList: [
              { title: 'تطبيقات النهايات' },
              { title: 'النهايات' },
              { title: 'النهايات والاتصال' },
              { title: 'المشتقة الأولى' }
            ]
          }
        ]
      }
    ]
  };
  const results = searchLessons({ curriculum: rankCurriculum, metas: [], query: 'النهايات' });
  assert.deepEqual(
    results.map(r => r.title),
    ['النهايات', 'النهايات والاتصال', 'تطبيقات النهايات']
  );
  assert.deepEqual(results.map(r => r.rank), [0, 1, 2]);

  // بحث باسم الباب بيلاقي دروسه بترتيب أضعف من مطابقة العنوان
  const byChapter = searchLessons({ curriculum: rankCurriculum, metas: [], query: 'التفاضل' });
  assert.equal(byChapter.length, 4);
  assert.ok(byChapter.every(r => r.rank === 3));
});

test('الدمج: درس المنهج والبنك بنفس العنوان المطبّع نتيجة واحدة بعدّاد وصفحات', () => {
  const results = searchLessons({
    curriculum,
    metas,
    filter: { stageId: 'sec-3', system: 'general', subjectIds: ['physics'] },
    query: 'قانون أوم'
  });
  assert.equal(results.length, 1);
  const hit = results[0];
  assert.equal(hit.source, 'both');
  assert.equal(hit.title, 'قانون أوم');
  assert.equal(hit.chapterTitleAr, 'التيار الكهربي');
  assert.equal(hit.questionCount, 15);
  assert.equal(hit.reviewCount, 3);
  assert.equal(hit.pageFrom, 15);
  assert.equal(hit.pageTo, 20);
  assert.equal(hit.bankLessonId, 'g|sec-3|physics|ar|0');
  // هوية المنهج بنفس صيغة مخطط الخطة بالحرف
  assert.equal(
    hit.curriculumLessonId,
    curriculumLessonId('sec-3', 'physics', 'sec-3-physics-m1', 2)
  );
  // مفيش أي حقل درجة في النتيجة
  assert.ok(!('score' in hit) && !('correct' in hit) && !('percent' in hit));
});

test('فلترة الطالب: نظام ومرحلة ومواد مختارة، والبنك لوحده بيظهر بمادته وصفحته', () => {
  const index = buildLessonSearchIndex({
    curriculum,
    metas,
    filter: { stageId: 'sec-3', system: 'general', subjectIds: ['physics'] }
  });
  // العربي برّه المواد المختارة، وبنك الأزهر وسنة تانية برّه الفلتر
  assert.equal(searchLessonIndex(index, 'المدرسة').length, 0);
  assert.equal(searchLessonIndex(index, 'الأزهري').length, 0);
  assert.equal(searchLessonIndex(index, 'القديم').length, 0);

  const bankOnly = searchLessonIndex(index, 'كيرشوف');
  assert.equal(bankOnly.length, 1);
  assert.equal(bankOnly[0].source, 'bank');
  assert.equal(bankOnly[0].subjectNameAr, 'الفيزياء');
  assert.equal(bankOnly[0].chapterTitleAr, undefined);
  assert.equal(bankOnly[0].questionCount, 8);
  assert.equal(bankOnly[0].pageFrom, 25);

  // درس بنك من غير أسئلة: صفر صريح مش غياب، ودرس منهج من غير بنك: غياب صريح
  const empty = searchLessonIndex(index, 'بلا أسئلة');
  assert.equal(empty[0]?.questionCount, 0);
  const noBank = searchLessonIndex(index, 'المقاومة النوعية');
  assert.equal(noBank[0]?.questionCount, undefined);
  assert.equal(noBank[0]?.pageFrom, 21);
  assert.equal(noBank[0]?.pageTo, undefined);

  // فلتر مادة واحدة فوق الفهرس
  assert.equal(searchLessonIndex(index, 'قانون', { subjectId: 'arabic' }).length, 0);
  assert.equal(searchLessonIndex(index, 'قانون', { subjectId: 'physics' }).length, 1);
});

test('حالة الخطة: خلص والنهاردة وجاي وفات ومش في الخطة، بالهوية والعنوان والصفحات', () => {
  const index = buildLessonSearchIndex({
    curriculum,
    metas,
    filter: { stageId: 'sec-3', system: 'general' }
  });
  const today = '2026-12-21';
  const ohmId = curriculumLessonId('sec-3', 'physics', 'sec-3-physics-m1', 2);

  const done = searchLessonIndex(index, 'قانون أوم', {
    today,
    sessions: [session({ lessonId: ohmId, isCompleted: true, completedAt: '2026-12-20', date: '2026-12-19' })]
  });
  assert.equal(done[0]?.planStatus, 'done');
  assert.equal(done[0]?.planDate, '2026-12-20');

  const todayHit = searchLessonIndex(index, 'قانون أوم', {
    today,
    sessions: [session({ lessonId: ohmId, date: today })]
  });
  assert.equal(todayHit[0]?.planStatus, 'today');

  const overdue = searchLessonIndex(index, 'قانون أوم', {
    today,
    sessions: [session({ lessonId: ohmId, date: '2026-12-18' })]
  });
  assert.equal(overdue[0]?.planStatus, 'overdue');
  assert.equal(overdue[0]?.planDate, '2026-12-18');

  // خطة قديمة من غير هوية: العنوان والمادة بيكفوا
  const legacy = searchLessonIndex(index, 'قانون أوم', {
    today,
    sessions: [session({ date: '2026-12-25' })]
  });
  assert.equal(legacy[0]?.planStatus, 'upcoming');
  assert.equal(legacy[0]?.planDate, '2026-12-25');

  // نفس العنوان في مادة تانية ما يسرقش الحالة
  const stolen = searchLessonIndex(index, 'قانون أوم', {
    today,
    sessions: [session({ subjectId: 'arabic', subjectNameAr: 'اللغة العربية', date: today })]
  });
  assert.equal(stolen[0]?.planStatus, 'not-in-plan');

  // درس بنك لوحده: نطاق صفحات الجلسة المحتوي بيوصله بخطته
  const byPages = searchLessonIndex(index, 'كيرشوف', {
    today,
    sessions: [
      session({
        titleAr: 'الفيزياء، التيار الكهربي: درس ما (ص 25–29)',
        title: 'Physics lesson',
        pageFrom: 25,
        pageTo: 29,
        date: today
      })
    ]
  });
  assert.equal(byPages[0]?.planStatus, 'today');

  // مراجعة متباعدة لوحدها مش مكان الدرس الأصلي لو فيه جلسة دراسة خلصت
  const spaced = searchLessonIndex(index, 'قانون أوم', {
    today,
    sessions: [
      session({ id: 'a', lessonId: ohmId, isCompleted: true, date: '2026-12-15', completedAt: '2026-12-15' }),
      session({ id: 'b', lessonId: ohmId, kind: 'revision', date: '2026-12-22' })
    ]
  });
  assert.equal(spaced[0]?.planStatus, 'done');

  const notInPlan = searchLessonIndex(index, 'قانون أوم', { today, sessions: [] });
  assert.equal(notInPlan[0]?.planStatus, 'not-in-plan');
  assert.equal(notInPlan[0]?.planDate, undefined);
});

test('باب تقديري من غير قايمة دروس: بيتلاقى بعنوانه وحالته من جلسات بابه', () => {
  const results = searchLessons({
    curriculum,
    metas: [],
    query: 'الفيزياء الحديثة',
    today: '2026-12-21',
    sessions: [
      session({
        chapterTitleAr: 'الفيزياء الحديثة',
        titleAr: 'الفيزياء، الفيزياء الحديثة (درس 1 من 2)',
        title: 'Physics — Modern Physics (1/2)',
        date: '2026-12-23'
      })
    ]
  });
  assert.equal(results.length, 1);
  assert.equal(results[0].source, 'curriculum');
  assert.equal(results[0].curriculumLessonId, undefined);
  assert.equal(results[0].pageFrom, undefined);
  assert.equal(results[0].planStatus, 'upcoming');
});

test('السقف والبحث القصير والفاضي', () => {
  const many: StageCurriculum = {
    ...curriculum,
    subjects: [
      {
        id: 'math',
        name: 'Math',
        nameAr: 'الرياضيات',
        chapters: [
          {
            id: 'c1',
            titleAr: 'الجبر',
            titleEn: 'Algebra',
            lessons: 80,
            lessonList: Array.from({ length: 80 }, (_, i) => ({ title: `درس الجبر رقم ${i + 1}` }))
          }
        ]
      }
    ]
  };
  const index = buildLessonSearchIndex({ curriculum: many, metas: [] });
  assert.equal(searchLessonIndex(index, 'الجبر').length, 20);
  assert.equal(searchLessonIndex(index, 'الجبر', { limit: 5 }).length, 5);
  assert.equal(
    searchLessonIndex(index, 'الجبر', { limit: 500 }).length,
    MAX_LESSON_SEARCH_LIMIT
  );
  assert.equal(searchLessonIndex(index, 'الجبر', { limit: Number.NaN }).length, 20);
  assert.deepEqual(searchLessonIndex(index, ''), []);
  assert.deepEqual(searchLessonIndex(index, 'ج'), []);
  assert.deepEqual(searchLessonIndex(index, '   '), []);
  assert.deepEqual(searchLessonIndex(null, 'الجبر'), []);
});

test('بيانات بايظة: ما بتوقعش البحث ولا بتخترع أرقام', () => {
  const broken = {
    curriculum: {
      stageId: 'sec-3',
      subjects: [
        null,
        { id: 'physics' },
        {
          id: 'physics',
          name: 'Physics',
          nameAr: 'الفيزياء',
          chapters: [
            null,
            { id: 'c1', titleAr: 'باب', titleEn: 'Chapter', lessons: 2, lessonList: [null, { title: '' }, { title: 'درس سليم', page: 'مش رقم' }] }
          ]
        }
      ]
    },
    metas: [
      null,
      { bookKey: 'g|sec-3|physics|ar', lessons: [null, ['0'], ['1', 'عنوان بنك آخر', 'x', null, Number.NaN, -3, 0, 0]] },
      { lessons: [['0', 'من غير مفتاح', 1, 2, 3, 0, 0, 3]] }
    ]
  } as unknown as Parameters<typeof buildLessonSearchIndex>[0];

  const index = buildLessonSearchIndex(broken);
  const good = searchLessonIndex(index, 'درس سليم', {
    today: 'مش تاريخ',
    sessions: [null, { kind: 'study', date: 'بايظ' }] as unknown as StudySession[]
  });
  assert.equal(good.length, 1);
  assert.equal(good[0].pageFrom, undefined);
  assert.equal(good[0].planStatus, 'not-in-plan');

  const bankGood = searchLessonIndex(index, 'بنك آخر');
  assert.equal(bankGood.length, 1);
  assert.equal(bankGood[0].questionCount, 0);
  assert.equal(bankGood[0].pageFrom, undefined);
  assert.equal(searchLessonIndex(index, 'من غير مفتاح').length, 0);

  assert.deepEqual(searchLessons({ curriculum: null, metas: null, query: 'أي حاجة' }), []);
});
