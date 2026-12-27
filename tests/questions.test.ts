import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  gradeAnswer,
  gradeQuiz,
  canonicalAnswer,
  isAutoMarkable,
  normalizeAnswer,
  normalizeOption,
  collidingOptions,
  questionsForLesson,
  lessonForPages,
  visibleQuestionsForLesson,
  lessonQuestionCounts,
  lessonSourceCounts,
  questionsBySourceForLesson,
  startsWithNumber,
  lessonsWithAnyQuestions,
  validateBank,
  type GeneratedQuestion,
  type QuestionBank
} from '../src/lib/questions.ts';
import { dirProps, textDir } from '../src/lib/bidi.ts';

const q = (over: Partial<GeneratedQuestion> = {}): GeneratedQuestion => ({
  id: 'l1#1',
  lessonId: 'l1',
  format: 'blank',
  prompt: 'أكمل: الذكاء ______ هو القدرة على حل المشكلات.',
  answer: 'الواحد',
  generated: true,
  sourcePage: 5,
  source: 'authored',
  ...over
});

test('تطبيع الإجابة بيتجاهل الهمزات والتاء المربوطة والتشكيل', () => {
  assert.equal(normalizeAnswer('أسئلة'), normalizeAnswer('اسئله'));
  assert.equal(normalizeAnswer('مُتَعَدِّد'), normalizeAnswer('متعدد'));
  assert.equal(normalizeAnswer(' الواحد '), normalizeAnswer('الواحد'));
});

test('التطبيع الموسّع بيوحّد صيغ الأس نفسها', () => {
  assert.equal(canonicalAnswer('10⁻⁷'), '10-7');
  assert.equal(canonicalAnswer('10^-7'), '10-7');
  assert.equal(canonicalAnswer('10 - 7'), '10-7');
  assert.notEqual(canonicalAnswer('10⁻⁷'), canonicalAnswer('10^7'));
  assert.equal(canonicalAnswer('2⁹'), canonicalAnswer('2^9'));
  assert.equal(canonicalAnswer('2^{9}'), canonicalAnswer('2^9'));
  assert.equal(canonicalAnswer('2^9'), '29');
});

test('التطبيع الموسّع مش بيطلب من الطالب يكتب رموز مش لازمة', () => {
  assert.equal(canonicalAnswer('60°'), canonicalAnswer('60'));
  assert.equal(canonicalAnswer('42.5%'), canonicalAnswer('42.5'));
  assert.equal(canonicalAnswer('{5}'), canonicalAnswer('5'));
  assert.equal(canonicalAnswer('[-3, 4]'), canonicalAnswer('-34'));
  assert.equal(canonicalAnswer('1:2'), canonicalAnswer('1/2'));
  assert.equal(canonicalAnswer('x − 1'), canonicalAnswer('x-1'));
  assert.equal(canonicalAnswer('P2V2/T2'), canonicalAnswer('P2V2/T2'));
});

test('التطبيع الموسّع بيسيب الإشارة فاصلة، وبيعمل الحالتين اللي كانوا شغالين', () => {
  // الإشارة فاصلة: ده هدف التعديل
  assert.notEqual(canonicalAnswer('-1'), canonicalAnswer('1'));
  assert.equal(canonicalAnswer('-COOH'), canonicalAnswer('COOH'));
  // حالات كانت متساوية قبل كده وباقية متساوية: مفيش تضييق جديد
  assert.equal(canonicalAnswer('1/2'), canonicalAnswer('12'));
  // الجذر إلزامي: 3 مش إجابة √3
  assert.notEqual(canonicalAnswer('√3'), canonicalAnswer('3'));
  assert.equal(canonicalAnswer('√(3)'), canonicalAnswer('√3'));
  assert.equal(canonicalAnswer('√ 3'), canonicalAnswer('√3'));
});

test('العلامة العشرية فاصلة: 1.5 مش 15', () => {
  assert.notEqual(normalizeAnswer('1.5'), normalizeAnswer('15'));
  assert.notEqual(normalizeAnswer('١٫٥'), normalizeAnswer('١٥'));
  assert.notEqual(normalizeOption('1.5'), normalizeOption('15'));
  assert.deepEqual(collidingOptions(['1.5', '15']), []);
  assert.notEqual(canonicalAnswer('1.5'), canonicalAnswer('15'));
  assert.notEqual(canonicalAnswer('42.5'), canonicalAnswer('425'));
  assert.equal(canonicalAnswer('.5'), canonicalAnswer('0.5'));
  assert.notEqual(canonicalAnswer('-.5'), canonicalAnswer('.5'));
  assert.equal(canonicalAnswer('5.'), canonicalAnswer('5'));
  assert.equal(gradeAnswer(q({ format: 'blank', answer: '1.5' }), '15').correct, false);
  assert.equal(gradeAnswer(q({ format: 'blank', answer: '1.5' }), '1.5').correct, true);
  const mcq = q({ format: 'mcq', options: ['1.5', '15'], answer: '1.5', prompt: 'اختر: ______' });
  assert.equal(gradeAnswer(mcq, '15').correct, false);
  assert.equal(gradeAnswer(mcq, '1.5').correct, true);
});

test('الإجابة الصح بتتصحح صح حتى لو الطالب كتبها بهمزة مختلفة', () => {
  assert.equal(gradeAnswer(q(), 'الواحد').correct, true);
  assert.equal(gradeAnswer(q({ answer: 'الأسئلة' }), 'الاسئله').correct, true);
});

test('الإجابة الغلط بتتصحح غلط', () => {
  const g = gradeAnswer(q(), 'الثاني');
  assert.equal(g.correct, false);
  assert.equal(g.expected, 'الواحد');
});

test('الاختيار من متعدد لازم يختار خيار موجود، مش نص حر', () => {
  const mcq = q({ format: 'mcq', options: ['الواحد', 'الثاني', 'الثالث'], prompt: 'اختر: ______' });
  assert.equal(gradeAnswer(mcq, 'الثاني').correct, false);
  assert.equal(gradeAnswer(mcq, 'الواحد').correct, true);
  assert.equal(gradeAnswer(mcq, 'كلام من عندي').correct, false);
});

test('الاختيار من متعدد بيتقارن بمكان الخيار مش بنصه: 2.5 مش 25', () => {
  const mcq = q({ format: 'mcq', options: ['2.5', '25', '250'], answer: '25', prompt: 'اختر: ______' });
  assert.equal(gradeAnswer(mcq, '2.5').correct, false);
  assert.equal(gradeAnswer(mcq, '25').correct, true);
});

test('الاختيار من متعدد بيفرّق بين > و <', () => {
  const mcq = q({ format: 'mcq', options: ['T₁ > T₂', 'T₁ < T₂'], answer: 'T₁ < T₂', prompt: 'اختر: ______' });
  assert.equal(gradeAnswer(mcq, 'T₁ > T₂').correct, false);
  assert.equal(gradeAnswer(mcq, 'T₁ < T₂').correct, true);
});

test('الاختيار من متعدد بيفرّق بين × و ÷ وبين 125×10⁶ و1.25×10⁶', () => {
  const exp = q({ format: 'mcq', options: ['1.25×10⁶', '125×10⁶'], answer: '125×10⁶', prompt: 'اختر: ______' });
  assert.equal(gradeAnswer(exp, '1.25×10⁶').correct, false);
  assert.equal(gradeAnswer(exp, '125×10⁶').correct, true);
  const torque = q({ format: 'mcq', options: ['M = F×d', 'M = F/d'], answer: 'M = F/d', prompt: 'اختر: ______' });
  assert.equal(gradeAnswer(torque, 'M = F×d').correct, false);
  assert.equal(gradeAnswer(torque, 'M = F/d').correct, true);
});

test('لو الإجابة الصح مش موجودة حرفيًا في الخيارات، التصحيح بيرجع للسلوك القديم', () => {
  const mcq = q({ format: 'mcq', options: ['الأسئلة', 'الثاني'], answer: 'الاسئله' });
  assert.equal(gradeAnswer(mcq, 'الأسئلة').correct, true);
  assert.equal(gradeAnswer(mcq, 'الثاني').correct, false);
});

test('كل الأسئلة في البنك لازم تكون قابلة للتصحيح الآلي', () => {
  assert.equal(isAutoMarkable(q()), true);
  assert.equal(isAutoMarkable(q({ answer: '   ' })), false);
});

test('البنك الناقص بيترفض: سؤال من غير إجابة أو اختيار من متعدد بإجابة مش من خياراته', () => {
  const bank: QuestionBank = {
    bookKey: 'b',
    generated: true,
    perLesson: [{ lessonId: 'l1', title: 'درس', count: 3 }],
    questions: [
      q(),
      q({ id: 'l1#2', answer: '' }),
      q({ id: 'l1#3', format: 'mcq', options: ['أ', 'ب'], answer: 'ج', prompt: 'اختر ______' })
    ]
  };
  const problems = validateBank(bank);
  assert.equal(problems.length, 2);
  assert.ok(problems.some(p => p.includes('l1#2')));
  assert.ok(problems.some(p => p.includes('l1#3')));
});

test('السؤال المطبوع المقالي بيتقبل: سؤال زي ما هو وإجابة نموذجية من غير خيارات', () => {
  const open = q({
    format: 'open',
    prompt: 'علل لما يأتي: حدوث إجهاد للعضلة الهيكلية.',
    answer: 'تراكم حامض اللاكتيك الذي يسبب تعب العضلة واجهادها',
    source: 'printed'
  });
  assert.equal(isAutoMarkable(open), false);
  assert.deepEqual(validateBank({ bookKey: 'b', generated: true, perLesson: [{ lessonId: 'l1', title: 'درس', count: 1 }], questions: [open] }), []);
  const withOptions = { ...open, options: ['أ', 'ب'] };
  assert.ok(validateBank({ bookKey: 'b', generated: true, perLesson: [], questions: [withOptions] }).some(p => p.includes('options')));
});

test('answerSource: القيم التلاتة بتتقبل والقيمة الغلط بتترفض', () => {
  const mk = (v: string) => ({ ...q({ id: 'l1#7' }), answerSource: v });
  for (const v of ['generated', 'printed', 'printed_supplement'])
    assert.deepEqual(validateBank({ bookKey: 'b', generated: true, perLesson: [], questions: [mk(v) as never] }), []);
  const bad = validateBank({ bookKey: 'b', generated: true, perLesson: [], questions: [mk('authored') as never] });
  assert.ok(bad.some(p => p.includes('answerSource')));
});

test('سؤال من غير تصنيف مصدر بيترفض', () => {
  const unlabelled = { ...q({ id: 'l1#9' }), source: undefined };
  const problems = validateBank({ bookKey: 'b', generated: true, perLesson: [], questions: [unlabelled] });
  assert.ok(problems.some(p => p.includes('source label')));
});

test('التصحيح الجماعي بيرجّع النتيجة والأسئلة الغلط', () => {
  const qs = [q({ id: 'a' }), q({ id: 'b', answer: 'الثاني' })];
  const r = gradeQuiz(qs, { a: 'الواحد', b: 'الثالث' });
  assert.equal(r.total, 2);
  assert.equal(r.correct, 1);
  assert.equal(r.wrong.length, 1);
  assert.equal(r.wrong[0].question.id, 'b');
});

test('أسئلة الدرس بتيجي بترتيب ثابت ومحدش بيتكرر', () => {
  const bank: QuestionBank = {
    bookKey: 'b',
    generated: true,
    perLesson: [],
    questions: [q({ id: '1' }), q({ id: '2' }), q({ id: '3', lessonId: 'l2' })]
  };
  assert.deepEqual(questionsForLesson(bank, 'l1').map(x => x.id), ['1', '2']);
  assert.deepEqual(questionsForLesson(bank, 'l1').map(x => x.id), ['1', '2']);
});

test('الجلسة بتتربط بالدرس اللي صفحاته بتتقاطع أكتر معاها', () => {
  const bank: QuestionBank = {
    bookKey: 'b',
    generated: true,
    perLesson: [],
    questions: [],
    lessons: [
      { lessonId: 'a', title: 'أ', printedPage: 1, pageTo: 4 },
      { lessonId: 'b', title: 'ب', printedPage: 5, pageTo: 9 }
    ]
  };
  assert.equal(lessonForPages(bank, 5, 7)?.lessonId, 'b');
  assert.equal(lessonForPages(bank, 3, 6)?.lessonId, 'a');   // ٣ صفحات مقابل ٢
  assert.equal(lessonForPages(bank, 20, 25), null);          // مفيش تقاطع
  assert.equal(lessonForPages({ ...bank, lessons: [] }, 1, 3), null);
});

test('الأسئلة المشالة مش بتبان للطالب', () => {
  const bank: QuestionBank = {
    bookKey: 'b',
    generated: true,
    perLesson: [],
    questions: [q({ id: 'x1' }), q({ id: 'x2' })]
  };
  assert.equal(visibleQuestionsForLesson(bank, 'l1', new Set()).length, 2);
  assert.equal(visibleQuestionsForLesson(bank, 'l1', new Set(['x1'])).length, 1);
});

test('الفراغ لازم يستبدل كلمة كاملة: السابقة الملزوقة مقبولة، والكلمة المقطوعة مرفوضة', () => {
  const bankWith = (prompt: string, answer: string): QuestionBank => ({
    bookKey: 'b',
    generated: true,
    perLesson: [],
    questions: [q({ id: 'g1', prompt, answer })]
  });
  // الحرف جوه الإجابة: مقبول
  assert.deepEqual(validateBank(bankWith('للتنبؤ ______ المادة.', 'بحالة')), []);
  assert.deepEqual(validateBank(bankWith('النصب ______ .', 'والجزم')), []);
  // حرف جر أو عطف واحد ملزوق بالفراغ: الشكل الصحيح، مقبول
  for (const [prompt, answer] of [
    ['للتنبؤ ب______ المادة.', 'حالة'],
    ['لا تكتحل المحدة إلا ل______ .', 'ضرورة'],
    ['النصب و______ .', 'الجزم'],
    ['ف______ النكاح.', 'أجاز'],
    ['إشباع الدافع بال______ فإذا لم تتحقق.', 'الدافع'],
    ['وصفة لل______.', 'شفاء']
  ]) {
    assert.deepEqual(validateBank(bankWith(prompt, answer)), [], prompt);
  }
  // الحرف واقف لوحده بمسافة جانب الشرطات، أو حرفين ملزوقين: مرفوض
  for (const [prompt, answer] of [
    ['للتنبؤ ب ______ المادة.', 'حالة'],
    ['قابليته للوجود ول______ .', 'الوجود']
  ]) {
    assert.deepEqual(validateBank(bankWith(prompt, answer)), ['blank splits a word: g1'], prompt);
  }
  // الفراغ أكل أول الكلمة
  assert.deepEqual(validateBank(bankWith('الظاهرة ______ية.', 'واقع')), ['blank splits a word: g1']);
  // حرف ملزوق بكلمة (مش فراغ) مش مشكلة
  assert.deepEqual(validateBank(bankWith('المحلِّل ______ له.', 'والمحلَّل')), []);
});

test('قاعدة الفراغ واحدة: نفس الحالات في التطبيق وفي validate_bank.py', () => {
  const cases = JSON.parse(
    readFileSync(new URL('./fixtures/gap-cases.json', import.meta.url), 'utf8')
  ) as { prompt: string; defect: boolean; why: string }[];
  for (const c of cases) {
    const bank: QuestionBank = {
      bookKey: 'b',
      generated: true,
      perLesson: [],
      questions: [q({ id: 'gap1', prompt: c.prompt, answer: 'إجابة' })]
    };
    const defect = validateBank(bank).some(p => p.startsWith('blank splits a word'));
    assert.equal(defect, c.defect, `${c.why}: ${c.prompt}`);
  }
});

test('الدرس اللي فيه مقالي بس مش درس فاضي، والعدّاد بيفرّق مصحح عن للمراجعة', () => {
  const bank: QuestionBank = {
    bookKey: 'b',
    generated: true,
    questions: [
      q({ id: 'l1#1', lessonId: 'l1', prompt: 'أكمل ______ هنا.', answer: 'الكلمة' }),
      q({ id: 'l2#1', lessonId: 'l2', format: 'open', prompt: 'علل: لماذا؟', answer: 'لأن كذا' }),
      q({ id: 'l2#2', lessonId: 'l2', format: 'open', prompt: 'فسر: كيف؟', answer: 'بكذا' })
    ],
    perLesson: [
      { lessonId: 'l1', title: 'درس فيه فراغ', count: 1 },
      { lessonId: 'l2', title: 'درس مقالي', count: 0 }
    ],
    lessons: [
      { lessonId: 'l1', title: 'درس فيه فراغ', printedPage: 1, pageTo: 4 },
      { lessonId: 'l2', title: 'درس مقالي', printedPage: 5, pageTo: 8 }
    ]
  };
  assert.deepEqual(lessonQuestionCounts(bank, 'l1'), { graded: 1, reviewed: 0 });
  assert.deepEqual(lessonQuestionCounts(bank, 'l2'), { graded: 0, reviewed: 2 });
  assert.deepEqual(lessonsWithAnyQuestions(bank).map(l => l.lessonId), ['l1', 'l2']);
  // المخفي بيتشال من العدّاد زي ما بيتشال من الأسئلة
  assert.deepEqual(lessonQuestionCounts(bank, 'l2', new Set(['l2#1'])), { graded: 0, reviewed: 1 });
  assert.deepEqual(lessonQuestionCounts(bank, 'l2', new Set(['l2#1', 'l2#2'])), { graded: 0, reviewed: 0 });
  assert.deepEqual(lessonsWithAnyQuestions(bank, new Set(['l1#1', 'l2#1', 'l2#2'])), []);
});

test('المطبوع والمؤلَّف بيتقسموا قسمين: الكتاب لوحده والتدريب الإضافي لوحده', () => {
  const bank: QuestionBank = {
    bookKey: 'b',
    generated: true,
    questions: [
      q({ id: 'l1#1', lessonId: 'l1', source: 'printed' }),
      q({ id: 'l1#2', lessonId: 'l1', source: 'authored' }),
      q({ id: 'l1#3', lessonId: 'l1', format: 'open', prompt: 'علل: لماذا؟', answer: 'لأن كذا', source: 'printed' }),
      q({ id: 'l1#4', lessonId: 'l1', format: 'open', prompt: 'فسر: كيف؟', answer: 'بكذا', source: 'authored' }),
      q({ id: 'l2#1', lessonId: 'l2', source: 'printed' }),
      q({ id: 'l3#1', lessonId: 'l3', source: 'authored' })
    ],
    perLesson: [
      { lessonId: 'l1', title: 'مختلط', count: 2 },
      { lessonId: 'l2', title: 'مطبوع بس', count: 1 },
      { lessonId: 'l3', title: 'مؤلَّف بس', count: 1 }
    ],
    lessons: []
  };
  const mixed = questionsBySourceForLesson(bank, 'l1');
  assert.deepEqual(mixed.printed.graded.map(x => x.id), ['l1#1']);
  assert.deepEqual(mixed.printed.reviewed.map(x => x.id), ['l1#3']);
  assert.deepEqual(mixed.authored.graded.map(x => x.id), ['l1#2']);
  assert.deepEqual(mixed.authored.reviewed.map(x => x.id), ['l1#4']);
  // درس مطبوع بس: مفيش تدريب إضافي خالص، فالشاشة ما تعرضش قسم فاضي
  const printedOnly = questionsBySourceForLesson(bank, 'l2');
  assert.deepEqual(printedOnly.printed.graded.map(x => x.id), ['l2#1']);
  assert.equal(printedOnly.authored.graded.length + printedOnly.authored.reviewed.length, 0);
  // درس مؤلَّف بس: مفيش أسئلة كتاب
  const authoredOnly = questionsBySourceForLesson(bank, 'l3');
  assert.equal(authoredOnly.printed.graded.length + authoredOnly.printed.reviewed.length, 0);
  assert.deepEqual(authoredOnly.authored.graded.map(x => x.id), ['l3#1']);
  // العدّاد لكل مصدر، والمخفي بيتشال منه زي الأسئلة
  assert.deepEqual(lessonSourceCounts(bank, 'l1'), {
    printed: { graded: 1, reviewed: 1 },
    authored: { graded: 1, reviewed: 1 }
  });
  assert.deepEqual(lessonSourceCounts(bank, 'l1', new Set(['l1#2'])), {
    printed: { graded: 1, reviewed: 1 },
    authored: { graded: 0, reviewed: 1 }
  });
  // سؤال من غير تصنيف مصدره مش معروف: ما ينفعش يظهر كسؤال وزارة
  const unlabelled: QuestionBank = {
    bookKey: 'b',
    generated: true,
    questions: [q({ id: 'x#1', lessonId: 'x', source: undefined })],
    perLesson: [{ lessonId: 'x', title: 'بلا تصنيف', count: 1 }],
    lessons: []
  };
  const split = questionsBySourceForLesson(unlabelled, 'x');
  assert.equal(split.printed.graded.length, 0);
  assert.deepEqual(split.authored.graded.map(x => x.id), ['x#1']);
});

test('اتجاه النص: اللاتيني ltr والعربي rtl والمخلوط عربي', () => {
  assert.equal(textDir('Why are Mariam\'s customers choosing her?'), 'ltr');
  assert.equal(textDir('Pourquoi les clients choisissent-ils?'), 'ltr');
  assert.equal(textDir('الزوايا الخاصة التي تُستنتج نسبها المثلثية'), 'rtl');
  // مخلوط: مصطلح إنجليزي جوّه جملة عربية يفضل عربي
  assert.equal(textDir('اشرح معنى Business Model في الدرس'), 'rtl');
  // أرقام ورموز بس: مفيش حروف، يفضل rtl زي الكارت
  assert.equal(textDir('12 + 45 = ?'), 'rtl');
  assert.deepEqual(dirProps('Hello there'), { dir: 'ltr', style: { textAlign: 'left' } });
  assert.deepEqual(dirProps('مرحبا'), { dir: 'rtl', style: { textAlign: 'right' } });
});

test('صورة السؤال: مسارها تحت /questions/ وبامتداد صورة، والسؤال من غير صورة زي ما هو', () => {
  const bankWith = (image?: string): QuestionBank => ({
    bookKey: 'b', generated: true, perLesson: [],
    questions: [q({ id: 'img1', image })]
  });
  assert.deepEqual(validateBank(bankWith(undefined)), []);
  assert.deepEqual(validateBank(bankWith('/questions/g_sec-1_arabic_ar/p121-geometry-triangle.webp')), []);
  assert.deepEqual(validateBank(bankWith('/questions/b/p1-figure.jpg')), []);
  for (const bad of ['questions/p1.webp', '/other/p1.webp', '/questions/p1.gif', '/questions/../secret.webp', '']) {
    assert.ok(
      validateBank(bankWith(bad)).some(p => p.startsWith('bad image path')),
      bad
    );
  }
});

test('الترقيم المكرر: السؤال اللي بيبدأ برقمه المطبوع ما بياخدش رقم التطبيق', () => {
  assert.equal(startsWithNumber('1. Cochez la bonne case'), true);
  assert.equal(startsWithNumber('١- اذكر القولين'), true);
  assert.equal(startsWithNumber('(2) ما نوع التفاعل؟'), true);
  assert.equal(startsWithNumber('2) ما نوع التفاعل؟'), true);
  assert.equal(startsWithNumber('2.5 kg من الماء'), false); // رقم حقيقي مش ترقيم
  assert.equal(startsWithNumber('ما الفكرة التي يريد عمرو إبرازها؟'), false);
  assert.equal(startsWithNumber('  3 – علل لما يأتي'), true);
});
