import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  answerBookQuestion,
  bookPageReference,
  parseBookQuestion
} from '../src/lib/bookAssistant.ts';
import { buildLessonSearchIndex } from '../src/lib/lessonSearch.ts';
import type { StageCurriculum } from '../src/data/curriculum.ts';
import type { BankMeta } from '../src/lib/questionIndex.ts';

/**
 * مساعد الكتاب: تحليل سؤال عربي، ترتيب دروس من المنهج والمانيفست،
 * مرجع صفحة من البيانات بس، وثقة صادقة عند المطابقة الجزئية والعدم.
 * مفيش درجات في الإجابة ومفيش شرح مخترع، والبنوك ما بتتحمّلش هنا.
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
          lessons: 2,
          lessonList: [{ title: 'الطبيعة الموجية' }]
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
          lessons: 1,
          lessonList: [{ title: 'المدرسة والهمزة' }]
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
      ['1', 'قاعدة كيرشوف', 25, 29, 8, 0, 0, 8]
    ]
  }
];

const index = buildLessonSearchIndex({ curriculum, metas });

test('تحليل السؤال: كلمات السؤال والحشو بتتشال وكلمات الموضوع بتفضل', () => {
  const parsed = parseBookQuestion('فين قانون أوم في كتاب الوزارة؟');
  assert.deepEqual(parsed.keywords, ['قانون', 'اوم']);
  assert.equal(parsed.phrase, 'قانون اوم');
  assert.equal(parsed.intent, 'where');

  const explain = parseBookQuestion('اشرح لي المقاومة النوعية');
  assert.deepEqual(explain.keywords, ['المقاومه', 'النوعيه']);
  assert.equal(explain.intent, 'explain');

  const which = parseBookQuestion('إيه الدرس اللي بيشرح قاعدة كيرشوف؟');
  assert.deepEqual(which.keywords, ['قاعده', 'كيرشوف']);

  const english = parseBookQuestion('Where is the lesson about electric current, page?');
  assert.deepEqual(english.keywords, ['electric', 'current']);
  assert.equal(english.intent, 'where');
});

test('سؤال من كلمات سؤال بس أو فاضي: مفيش كلمات ومفيش إجابة مخترعة', () => {
  assert.deepEqual(parseBookQuestion('فين الدرس؟').keywords, []);
  assert.deepEqual(parseBookQuestion('').keywords, []);
  assert.deepEqual(parseBookQuestion(null).keywords, []);
  assert.deepEqual(parseBookQuestion(undefined).keywords, []);
  assert.deepEqual(parseBookQuestion(42).keywords, []);

  const answer = answerBookQuestion(index, 'فين الدرس؟');
  assert.equal(answer.confidence, 'none');
  assert.equal(answer.best, undefined);
  assert.deepEqual(answer.related, []);
});

test('أرقام الصفحات والسنين مش كلمات بحث، والتكرار بيتمسح والسقف ثابت', () => {
  const parsed = parseBookQuestion('صفحة 15 قانون قانون أوم 2026');
  assert.deepEqual(parsed.keywords, ['قانون', 'اوم']);
  const long = parseBookQuestion('ا ب ج د ه و ز ح ط ي ك ل م ن س ع ف ص ق ر ش ت');
  assert.ok(long.keywords.length <= 8);
});

test('مطابقة قوية: العبارة في عنوان الدرس وصفحة الكتاب من البيانات', () => {
  const answer = answerBookQuestion(index, 'فين قانون أوم في كتاب الوزارة؟');
  assert.equal(answer.confidence, 'strong');
  assert.equal(answer.best?.title, 'قانون أوم');
  assert.equal(answer.best?.subjectNameAr, 'الفيزياء');
  assert.equal(answer.best?.chapterTitleAr, 'التيار الكهربي');
  assert.equal(answer.best?.hasPageReference, true);
  assert.equal(answer.best?.pageFrom, 15);
  assert.equal(answer.best?.pageTo, 20);
  assert.equal(bookPageReference(answer.best, true), 'ص 15–20 من كتاب الوزارة');
  assert.equal(bookPageReference(answer.best, false), 'p. 15–20 in the ministry book');
  // عدد الأسئلة من المانيفست بعد الدمج مع درس المنهج
  assert.equal(answer.best?.sampleQuestionCount, 15);
  assert.deepEqual(answer.best?.matchedKeywords, ['قانون', 'اوم']);
  assert.deepEqual(answer.suggestionTerms, []);
});

test('درس بنك لوحده بيتلاقى بصفحته وأسئلته من المانيفست', () => {
  const answer = answerBookQuestion(index, 'إيه الدرس اللي بيشرح قاعدة كيرشوف؟');
  assert.equal(answer.confidence, 'strong');
  assert.equal(answer.best?.title, 'قاعدة كيرشوف');
  assert.equal(answer.best?.pageFrom, 25);
  assert.equal(answer.best?.sampleQuestionCount, 8);
  assert.ok(answer.best?.bankLessonId);
});

test('غياب الصفحة بيتقال زي ما هو ومفيش رقم متخمن', () => {
  const answer = answerBookQuestion(index, 'الطبيعة الموجية فين؟');
  assert.equal(answer.best?.title, 'الطبيعة الموجية');
  assert.equal(answer.best?.hasPageReference, false);
  assert.equal(answer.best?.pageFrom, undefined);
  assert.equal(bookPageReference(answer.best, true), undefined);
  assert.equal(bookPageReference({ pageFrom: 0 }, true), undefined);
  assert.equal(bookPageReference(null, true), undefined);
  assert.equal(bookPageReference({ pageFrom: 21 }, true), 'ص 21 من كتاب الوزارة');
  // درس منهج من غير بنك: العدد غايب مش صفر
  assert.equal(answer.best?.sampleQuestionCount, undefined);
});

test('مطابقة جزئية ثقتها ضعيفة ودروس قريبة بعد الأفضل', () => {
  // «الكهربي» في الباب و«الزمن» مش موجودة: مطابقة ناقصة بتتقال ضعيفة
  const answer = answerBookQuestion(index, 'التيار الكهربي والزمن');
  assert.equal(answer.confidence, 'weak');
  assert.ok(answer.best);
  assert.ok(answer.best.matchedKeywords.length < answer.parsed.keywords.length);
  assert.ok(answer.related.length > 0);
  assert.ok(answer.related.every(lesson => lesson.id !== answer.best?.id));
});

test('مفيش مطابقة: ثقة none واقتراحات من كلمات الطالب نفسها', () => {
  const answer = answerBookQuestion(index, 'فين التكامل بالتجزئة؟');
  assert.equal(answer.confidence, 'none');
  assert.equal(answer.best, undefined);
  assert.deepEqual(answer.related, []);
  assert.deepEqual(answer.suggestionTerms, answer.parsed.keywords);
  assert.ok(answer.suggestionTerms.length > 0);
});

test('أسئلة عينة من الشاشة بس ولدرس الأفضل بس', () => {
  const samples = [
    { id: 'q1', prompt: 'طبق قانون أوم على الدائرة', lessonId: 'g|sec-3|physics|ar|0' },
    { id: 'q2', prompt: 'قانون أوم في درس تاني', lessonId: 'g|sec-3|physics|ar|1' },
    { id: 'q3', prompt: 'سؤال عن النحو والهمزة' },
    { id: 'q4', prompt: '' }
  ];
  const answer = answerBookQuestion(index, 'قانون أوم', { sampleQuestions: samples });
  assert.deepEqual(answer.sampleQuestions.map(q => q.id), ['q1']);
  // من غير عينات مفيش أسئلة بتتخترع، العدد من المانيفست بس
  const bare = answerBookQuestion(index, 'قانون أوم');
  assert.deepEqual(bare.sampleQuestions, []);
  assert.equal(bare.best?.sampleQuestionCount, 15);
});

test('بيانات بايظة ما بتوقعش المساعد', () => {
  assert.equal(answerBookQuestion(null, 'قانون أوم').confidence, 'none');
  assert.equal(answerBookQuestion(undefined, 'قانون أوم').confidence, 'none');
  const emptyIndex = buildLessonSearchIndex({ curriculum: null, metas: null });
  assert.equal(answerBookQuestion(emptyIndex, 'قانون أوم').confidence, 'none');
  const weird = answerBookQuestion(index, 'قانون أوم', {
    // @ts-expect-error عينات بايظة عن قصد
    sampleQuestions: [null, { id: 'x' }, 'نص'],
    relatedLimit: Number.NaN
  });
  assert.equal(weird.best?.title, 'قانون أوم');
  assert.deepEqual(weird.sampleQuestions, []);
});

test('الإجابة مفيهاش درجات ولا نسب', () => {
  const answer = answerBookQuestion(index, 'قانون أوم');
  const serialized = JSON.stringify(answer);
  assert.ok(!/score|grade|percent|نتيجتك|درجتك/.test(serialized));
});
