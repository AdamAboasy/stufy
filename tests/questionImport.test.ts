import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_IMPORT_CHARS,
  MAX_IMPORT_QUESTIONS,
  parseQuestionImport
} from '../src/lib/questionImport';

const existing = [
  { id: 'q1', prompt: 'ما عاصمة مصر؟' },
  { id: 'q2', prompt: 'اذكر أسباب قيام ثورة 1919 في مصر بالتفصيل', answer: 'نفي سعد زغلول ورفاقه إلى مالطا كان الشرارة المباشرة لقيام الثورة في البلاد كلها.' }
];

const mcq = (prompt: string, answer = 'ب') =>
  [prompt, 'أ) اختيار أول', 'ب) اختيار تاني', 'ج) اختيار تالت', 'د) اختيار رابع', `الإجابة: ${answer}`].join('\n');

test('استيراد: اختيارات بحروف وإجابة بحرف وصفحة بأرقام عربية', () => {
  const result = parseQuestionImport(
    ['ما أكبر كوكب في المجموعة الشمسية؟', 'أ) الأرض', 'ب) المشتري', 'ج) المريخ', 'د) الزهرة', 'الإجابة: ب', 'صفحة: ٤٥'].join('\n'),
    existing
  );
  assert.equal(result.validCount, 1);
  assert.equal(result.invalidCount, 0);
  const item = result.items[0];
  assert.equal(item.draft.format, 'mcq');
  assert.deepEqual(item.draft.options, ['الأرض', 'المشتري', 'المريخ', 'الزهرة']);
  assert.equal(item.draft.answer, 'المشتري');
  assert.equal(item.draft.page, 45);
});

test('استيراد: اختيارات بشرطة وإجابة بنصها بترجع لنص الاختيار بالحرف', () => {
  const result = parseQuestionImport(
    ['أي مدينة هي عاصمة فرنسا؟', '- لندن', '- باريس', '- روما', 'الإجابة: باريس'].join('\n'),
    []
  );
  assert.equal(result.items[0].valid, true);
  assert.equal(result.items[0].draft.answer, 'باريس');

  // همزة مختلفة في نص الإجابة لسه بتتلقط وبتتحفظ بنص الاختيار نفسه
  const tolerant = parseQuestionImport(
    ['ما اسم العملية التي تصنع بها النباتات غذاءها؟', 'أ) التنفس', 'ب) البناء الضوئي', 'الإجابة: البناء الضوئى'].join('\n'),
    []
  );
  assert.equal(tolerant.items[0].valid, true);
  assert.equal(tolerant.items[0].draft.answer, 'البناء الضوئي');
});

test('استيراد: فصل بسطر فاضي وبـ--- واختيارات في سطر واحد وسؤال على سطرين', () => {
  const text = [
    '١. ما ناتج جمع',
    'خمسة وسبعة؟',
    'أ) عشرة ب) أحد عشر ج) اثنا عشر د) ثلاثة عشر',
    'الإجابة: ج',
    '',
    '---',
    '',
    'ما لون السماء في يوم صاف؟',
    'أ) أزرق',
    'ب) أخضر',
    'الإجابة: أ'
  ].join('\n');
  const result = parseQuestionImport(text, []);
  assert.equal(result.totalBlocks, 2);
  assert.equal(result.validCount, 2);
  assert.equal(result.items[0].draft.prompt, 'ما ناتج جمع خمسة وسبعة؟');
  assert.equal(result.items[0].draft.answer, 'اثنا عشر');
  assert.equal(result.items[1].draft.answer, 'أزرق');
});

test('استيراد: سطر فاضي بين السؤال واختياراته ما بيكسرش البلوك', () => {
  const text = ['ما أول شهر في السنة الميلادية؟', '', 'أ) يناير', 'ب) مارس', '', 'الإجابة: أ'].join('\n');
  const result = parseQuestionImport(text, []);
  assert.equal(result.totalBlocks, 1);
  assert.equal(result.items[0].valid, true);
});

test('استيراد: أكمل بالفراغ ومقالي من غير اختيارات ونوع صريح وملاحظة', () => {
  const text = [
    'أكمل: ______ هي عاصمة مصر.',
    'الإجابة: القاهرة',
    'ملاحظة: أكبر مدينة في مصر كمان.',
    '',
    'اشرح أسباب تلوث الهواء في المدن الكبيرة.',
    'الإجابة: عوادم السيارات والمصانع وحرق المخلفات من أهم الأسباب.',
    '',
    'النوع: مقالي',
    'قارن بين النهر والبحر من حيث مصدر الماء.',
    'الإجابة: النهر ماؤه عذب من الأمطار، والبحر ماؤه مالح.'
  ].join('\n');
  const result = parseQuestionImport(text, []);
  assert.deepEqual(result.items.map(item => item.draft.format), ['blank', 'open', 'open']);
  assert.equal(result.validCount, 3);
  assert.equal(result.items[0].draft.answerNote, 'أكبر مدينة في مصر كمان.');
});

test('استيراد: إجابة برقم عربي وحرف مع نصه', () => {
  const byDigit = parseQuestionImport(mcq('أي رقم هو الرقم الزوجي الوحيد الأولي؟', '٢'), []);
  assert.equal(byDigit.items[0].draft.answer, 'اختيار تاني');
  const byLetterText = parseQuestionImport(mcq('أي اختيار هو التالت في الترتيب؟', 'ج) اختيار تالت'), []);
  assert.equal(byLetterText.items[0].valid, true);
  assert.equal(byLetterText.items[0].draft.answer, 'اختيار تالت');
});

test('استيراد: أخطاء كل سؤال لوحده بالعربي والسليم بيعدي', () => {
  const text = [
    mcq('سؤال سليم تماما عن الجغرافيا؟'),
    ['سؤال من غير سطر إجابة خالص؟', 'أ) واحد', 'ب) اتنين'].join('\n'),
    mcq('سؤال إجابته بحرف مش موجود؟', 'هـ'),
    ['سؤال باختيار واحد بس؟', 'أ) وحيد', 'الإجابة: أ'].join('\n'),
    ['سؤال اختياراته مكررة؟', 'أ) نفس النص', 'ب) نفس النص', 'الإجابة: أ'].join('\n'),
    ['سؤال فيه اختيار فاضي؟', 'أ) مليان', 'ب)', 'ج) مليان تاني', 'الإجابة: أ'].join('\n'),
    ['سؤال حروف اختياراته ناقصة؟', 'أ) واحد', 'ج) تلاتة', 'الإجابة: أ'].join('\n'),
    ['سؤال صفحته مش رقم؟', 'أ) واحد', 'ب) اتنين', 'الإجابة: أ', 'صفحة: كتير'].join('\n'),
    ['النوع: أكمل', 'سؤال أكمل من غير فراغ خالص هنا؟', 'الإجابة: كلمة'].join('\n'),
    ['النوع: مقالي', 'سؤال مقالي بس شايل اختيارات؟', 'أ) واحد', 'ب) اتنين', 'الإجابة: أ'].join('\n')
  ].join('\n\n');
  const result = parseQuestionImport(text, []);
  assert.equal(result.validCount, 1);
  assert.equal(result.invalidCount, 9);
  const codes = result.items.map(item => item.errors.map(entry => entry.code));
  assert.deepEqual(codes[0], []);
  assert.ok(codes[1].includes('answer-missing'));
  assert.ok(codes[2].includes('answer-letter-out-of-range'));
  assert.ok(codes[3].includes('options-few'));
  assert.ok(codes[4].includes('options-duplicate'));
  assert.ok(codes[5].includes('option-empty'));
  assert.ok(codes[6].includes('choice-label-order'));
  assert.ok(codes[7].includes('page-invalid'));
  assert.ok(codes[8].includes('blank-no-gap'));
  assert.ok(codes[9].includes('type-choices-mismatch'));
  for (const item of result.items.slice(1)) {
    assert.ok(item.errors.every(entry => entry.ar.length > 0 && entry.en.length > 0));
  }
});

test('استيراد: إجابة بره الاختيارات وحرف مش ماشي مع نصه بيقفوا', () => {
  const outside = parseQuestionImport(mcq('سؤال إجابته مش من اختياراته؟', 'إجابة غريبة'), []);
  assert.ok(outside.items[0].errors.some(entry => entry.code === 'answer-not-in-options'));
  const mismatch = parseQuestionImport(mcq('سؤال حرف إجابته غير نصها؟', 'ب) اختيار تالت'), []);
  assert.ok(mismatch.items[0].errors.some(entry => entry.code === 'answer-letter-text-mismatch'));
});

test('استيراد: تكرار قصاد الدرس وتكرار جوّه اللزقة، والأول بيعدي', () => {
  const text = [
    mcq('ما عاصمه مصر؟'),
    mcq('سؤال جديد عن نهر النيل وطوله؟'),
    mcq('سؤال جديد عن نهر النيل وطوله؟')
  ].join('\n\n');
  const result = parseQuestionImport(text, existing);
  assert.ok(result.items[0].errors.some(entry => entry.code === 'duplicate-existing'));
  assert.equal(result.items[1].valid, true);
  assert.ok(result.items[2].errors.some(entry => entry.code === 'duplicate-batch'));
  assert.match(result.items[2].errors[0].ar, /رقم 2/);
});

test('استيراد: تنبيهات الجودة بتظهر ومش بتمنع، والقريب من موجود بيتنبه', () => {
  const near = parseQuestionImport(
    ['اذكر أسباب قيام ثورة 1919 في مصر بالتفصيل والشرح', 'الإجابة: نفي سعد زغلول ورفاقه إلى مالطا كان الشرارة المباشرة لقيام الثورة في البلاد كلها.'].join('\n'),
    existing
  );
  assert.equal(near.items[0].valid, true);
  assert.ok(near.items[0].warnings.some(flag => flag.code === 'near-duplicate-stem'));

  const noPage = parseQuestionImport(mcq('سؤال من غير صفحة كتاب خالص؟'), []);
  assert.equal(noPage.items[0].valid, true);
  assert.ok(noPage.items[0].warnings.some(flag => flag.code === 'missing-page'));
  const withDefault = parseQuestionImport(mcq('سؤال من غير صفحة كتاب خالص؟'), [], { defaultPage: 12 });
  assert.ok(!withDefault.items[0].warnings.some(flag => flag.code === 'missing-page'));
});

test('استيراد: سقف خمسين سؤال والزيادة بتتعد ومش بتتاخد في صمت', () => {
  const blocks = Array.from({ length: MAX_IMPORT_QUESTIONS + 3 }, (_, at) =>
    mcq(`سؤال رقم ${at + 1} عن موضوع مختلف تماما؟`)
  );
  const result = parseQuestionImport(blocks.join('\n\n'), []);
  assert.equal(result.totalBlocks, MAX_IMPORT_QUESTIONS + 3);
  assert.equal(result.items.length, MAX_IMPORT_QUESTIONS);
  assert.equal(result.overflow, 3);
});

test('استيراد: نص فاضي أو بايظ ما بيوقعش وبيتقال سببه', () => {
  assert.deepEqual(parseQuestionImport('', []).items, []);
  assert.deepEqual(parseQuestionImport('   \n\n  ', []).items, []);
  const garbage = parseQuestionImport('؟؟؟\n---\nأ) بس اختيار\n---\nالإجابة: أ', []);
  assert.equal(garbage.invalidCount, garbage.items.length);
  assert.ok(garbage.items.every(item => item.errors.length > 0));
  const huge = parseQuestionImport('س'.repeat(MAX_IMPORT_CHARS + 1), []);
  assert.ok(huge.batchError);
  assert.deepEqual(huge.items, []);
});

test('استيراد: أسئلة مرقمة ورا بعض من غير سطر فاضي ومسافات زايدة', () => {
  const text = [
    '  1)   ما أول أيام الأسبوع؟  ',
    '  أ) السبت   ',
    '  ب) الأحد',
    '  الإجابة:   أ  ',
    '  2) ما آخر أيام الأسبوع؟',
    '  أ) الخميس',
    '  ب) الجمعة',
    '  الإجابة: ب'
  ].join('\r\n');
  const result = parseQuestionImport(text, []);
  assert.equal(result.totalBlocks, 2);
  assert.equal(result.validCount, 2);
  assert.equal(result.items[0].draft.prompt, 'ما أول أيام الأسبوع؟');
  assert.equal(result.items[1].draft.answer, 'الجمعة');
});

test('استيراد: إجابة مقالية على كذا سطر واختيار مكمل على سطرين', () => {
  const open = parseQuestionImport(
    ['اشرح دورة الماء في الطبيعة بالتفصيل.', 'الإجابة: الماء بيتبخر من البحار والأنهار،', 'وبعدين بيتكثف في السحاب وينزل مطر.'].join('\n'),
    []
  );
  assert.equal(open.items[0].valid, true);
  assert.match(open.items[0].draft.answer, /بيتكثف/);

  const wrapped = parseQuestionImport(
    ['أي جملة صح عن الشمس؟', 'أ) الشمس نجم متوسط الحجم', 'وبيضيء الأرض كل يوم', 'ب) الشمس كوكب صغير', 'الإجابة: أ'].join('\n'),
    []
  );
  assert.equal(wrapped.items[0].valid, true);
  assert.match(wrapped.items[0].draft.options?.[0] ?? '', /بيضيء/);
});
