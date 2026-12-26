import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { bankSubjectsFor, banksForStudent, effectiveSubjectIds, partsOf } from '../src/lib/studentBanks.ts';
import type { BankMeta, Manifest } from '../src/lib/questionIndex.ts';

const DIR = 'src/data/questions';
const manifest = JSON.parse(readFileSync(join(DIR, 'manifest.json'), 'utf8')) as Manifest;
const banks = manifest.banks;

const total = (list: BankMeta[]): number => list.reduce((n, bank) => n + bank.questions, 0);
// الأرقام بتتحسب من ملفات البنوك نفسها مش رقم مكتوب بإيد — الرقم الثابت بيتقادم
// مع كل دفعة أسئلة وبيوقّع التست من غير ما يمسك عيب حقيقي.
const fileQuestions = (() => {
  const map = new Map<string, number>();
  for (const name of readdirSync(DIR)) {
    if (!name.endsWith('.json') || name === 'manifest.json') continue;
    const bank = JSON.parse(readFileSync(join(DIR, name), 'utf8')) as {
      bookKey?: string;
      questions?: { hidden?: boolean }[];
    };
    // السؤال المعلّم `hidden` مش بيتقدم للطالب، والفهرس بيعدّه برضه
    if (bank.bookKey) map.set(bank.bookKey, (bank.questions ?? []).filter(q => !q.hidden).length);
  }
  return map;
})();

const fileTotal = (list: BankMeta[]): number =>
  list.reduce((n, bank) => {
    const count = fileQuestions.get(bank.bookKey);
    assert.notEqual(count, undefined, `البنك ${bank.bookKey} مش موجود كملف في ${DIR}`);
    return n + (count as number);
  }, 0);

const subjects = (list: BankMeta[]): string[] => list.map(bank => partsOf(bank.bookKey).subject);

/**
 * الباج اللي آدم بلّغ عنه ١٨/١٢: طالب اختار مواده وشاف أسئلة كل مواد المرحلة.
 * الاختبارات دي بتفشل على الكود القديم، لأن القديم ما كانش فيه فلتر مواد خالص.
 */

test('تالتة عام علمي: بنوك مواده بس — ١١ بنك، مش ٢٦', () => {
  const picked = banksForStudent(banks, {
    stageId: 'sec-3',
    system: 'general',
    subjectIds: ['arabic', 'english', 'biology', 'chemistry', 'physics', 'geology']
  });
  assert.equal(picked.length, 11);
  assert.equal(total(picked), fileTotal(picked));

  // اللي كان بيحصل قبل الإصلاح: المرحلة كلها بكل نسخها اللغوية
  // ٢٠ مش ٢٢: تالتة عام فيها ٣ بنوك لغة تانية (english/german/italian)، والطالب
  // اللي ماختارش لغة تانية ما بيشوفهاش (٢٤/١٢).
  const stageOnly = banksForStudent(banks, { stageId: 'sec-3', system: 'general' });
  assert.equal(stageOnly.length, 21);
  assert.equal(total(stageOnly), fileTotal(stageOnly));

  assert.deepEqual([...new Set(subjects(picked))].sort(), ['arabic', 'biology', 'chemistry', 'english', 'physics']);
  for (const stranger of ['math-pure', 'math-applied', 'statistics', 'psychology', 'national-ed', 'ict']) {
    assert.ok(!subjects(picked).includes(stranger), `مادة مش من مواده ظهرت: ${stranger}`);
  }
});

test('رياضة تالتة: اختيار «math» يطلع math-pure بس، مش applied ولا general', () => {
  const picked = banksForStudent(banks, {
    stageId: 'sec-3',
    system: 'general',
    subjectIds: ['arabic', 'english', 'math', 'chemistry', 'physics']
  });
  assert.equal(picked.length, 11);
  assert.equal(total(picked), fileTotal(picked));
  assert.deepEqual([...new Set(subjects(picked))].sort(), ['arabic', 'chemistry', 'english', 'math-pure', 'physics']);
  assert.ok(!subjects(picked).includes('math-applied'));
});

test('رياضة تانية ثانوي: العائلة كلها بتفضل (المنهج بيعتبرها مادة واحدة)', () => {
  const picked = banksForStudent(banks, { stageId: 'sec-2', system: 'general', subjectIds: ['math'] });
  // `math-general` بقى لها نسخة عربي (٢٤/١٢)، فبقت بتظهر لطالب عربي كمان
  assert.equal(picked.length, 3);
  assert.equal(total(picked), fileTotal(picked));
  assert.deepEqual([...new Set(subjects(picked))].sort(), ['math-applied', 'math-general', 'math-pure']);
  const general = picked.filter(bank => partsOf(bank.bookKey).subject === 'math-general');
  assert.deepEqual(general.map(bank => partsOf(bank.bookKey).track), ['ar']);
});

test('«arabic» مش بتسحب «arabic-grammar»', () => {
  const picked = banksForStudent(banks, { stageId: 'sec-2', system: 'general', subjectIds: ['arabic'] });
  assert.equal(picked.length, 1);
  assert.equal(total(picked), fileTotal(picked));
});

test('المادة المختارة بتظهر بنسخة لغتها: طالب عربي أحياء = ar بس', () => {
  const picked = banksForStudent(banks, { stageId: 'sec-3', system: 'general', subjectIds: ['biology'] });
  assert.equal(picked.length, 1);
  assert.equal(total(picked), fileTotal(picked));
  assert.deepEqual(picked.map(bank => partsOf(bank.bookKey).track), ['ar']);
});

test('مادة في المنهج ومالهاش بنك مش بتفضّي القايمة ولا بتوسّعها', () => {
  assert.equal(banksForStudent(banks, { stageId: 'sec-3', system: 'general', subjectIds: ['geology'] }).length, 0);
  const withArabic = banksForStudent(banks, { stageId: 'sec-3', system: 'general', subjectIds: ['geology', 'arabic'] });
  assert.equal(withArabic.length, 3);
  assert.equal(total(withArabic), fileTotal(withArabic));
  // إنجليزي تالتة: مفيش بنك إنجليزي للمرحلة، فبيفضل العربي بس
  const englishToo = banksForStudent(banks, {
    stageId: 'sec-3',
    system: 'general',
    subjectIds: ['english', 'arabic']
  });
  assert.equal(englishToo.length, 5);
});

test('subjectIds فاضية = نفس سلوك المسار القديم بالظبط', () => {
  const noSubjects = banksForStudent(banks, { stageId: 'sec-3', system: 'general', secondLanguage: 'english' });
  assert.equal(noSubjects.length, 22);
  assert.equal(total(noSubjects), fileTotal(noSubjects));

  const islamic = banksForStudent(banks, {
    stageId: 'sec-3',
    system: 'general',
    secondLanguage: 'english',
    religiousEducation: 'islamic'
  });
  assert.equal(islamic.length, 21);
  assert.equal(total(islamic), fileTotal(islamic));
});

test('النظام والمرحلة لسه بيفلتروا: أزهر تانية ١٣ بنك', () => {
  const azhar = banksForStudent(banks, { stageId: 'sec-2', system: 'azhar' });
  assert.equal(azhar.length, 13);
  assert.equal(total(azhar), fileTotal(azhar));
});

test('طالب من غير مسار: بنوك عام بس — نفس صف «عام»، مش اتحاد النظامين', () => {
  for (const stageId of ['prep-2', 'prep-3', 'sec-1', 'sec-2', 'sec-3']) {
    const noSystem = banksForStudent(banks, { stageId });
    const general = banksForStudent(banks, { stageId, system: 'general' });
    assert.deepEqual(
      noSystem.map(bank => bank.bookKey),
      general.map(bank => bank.bookKey),
      `${stageId}: من غير مسار مش نفس صف «عام»`
    );
    assert.ok(
      noSystem.every(bank => partsOf(bank.bookKey).prefix !== 'a'),
      `${stageId}: بنك أزهري ظهر لطالب من غير مسار`
    );
    assert.ok(
      noSystem.every(bank => partsOf(bank.bookKey).prefix !== 'b'),
      `${stageId}: بنك بكالوريا ظهر لطالب من غير مسار`
    );
  }

  // نفس الحاجة لما النظام يتبعت null صريح (الحساب القديم من غير academicPath)
  // ١٤ مش ٢٠، لسببين مع بعض:
  // - `ict` مالهاش نسخة عربي وطالب عربي مابيشوفهاش (#329). `math-general` بقى
  //   لها نسخة عربي (٢٤/١٢) فبقت داخلة في العدّ
  // - بنوك `second-*` مابتظهرش قبل ما الطالب يختار لغته التانية (#328)
  const sec2 = banksForStudent(banks, { stageId: 'sec-2', system: null });
  assert.equal(sec2.length, 15);
  assert.equal(total(sec2), fileTotal(sec2));
  assert.notEqual(total(sec2), 26743); // الاتحاد اللي كان بيحصل قبل الإصلاح
});

test('الدين بيتفلتر حتى لو المادة نفسها في قايمة اختياره', () => {
  const picked = banksForStudent(banks, {
    stageId: 'sec-2',
    system: 'general',
    subjectIds: ['arabic', 'religion-islamic', 'religion-christian'],
    religiousEducation: 'islamic'
  });
  assert.deepEqual(subjects(picked).sort(), ['arabic', 'religion-islamic']);
});

test('مادة نظام تاني مش بتظهر للطالب حتى لو مختارة', () => {
  const general = banksForStudent(banks, { stageId: 'sec-2', system: 'general', subjectIds: ['nahw'] });
  assert.equal(general.length, 0);
  const azhar = banksForStudent(banks, { stageId: 'sec-2', system: 'azhar', subjectIds: ['nahw'] });
  assert.equal(azhar.length, 1);
  assert.equal(partsOf(azhar[0].bookKey).prefix, 'a');
});

test('بنك بادئته مش معروفة بيفضل ظاهر بدل ما يختفي', () => {
  const unknown: BankMeta[] = [
    { bookKey: 'x|sec-3|arabic|ar', file: 'x.json', questions: 5, problems: 0, lessons: [] }
  ];
  const picked = banksForStudent(unknown, { stageId: 'sec-3', system: 'general', subjectIds: ['arabic'] });
  assert.equal(picked.length, 1);
});

test('الفلتر مش بيعدّل القايمة الأصلية', () => {
  const before = banks.length;
  const snapshot = banks.map(bank => bank.bookKey).join(',');
  banksForStudent(banks, { stageId: 'sec-3', system: 'general', subjectIds: ['arabic'] });
  assert.equal(banks.length, before);
  assert.equal(banks.map(bank => bank.bookKey).join(','), snapshot);
});

test('تحويل id المنهج لسلَج البنك', () => {
  assert.deepEqual(bankSubjectsFor('chemistry-sec3'), ['chemistry']);
  assert.deepEqual(bankSubjectsFor('egypt-history'), ['history']);
  assert.deepEqual(bankSubjectsFor('math', 'sec-3'), ['math-pure']);
  assert.deepEqual(bankSubjectsFor('math', 'sec-2'), ['math', 'math-pure', 'math-applied', 'math-general']);
  assert.deepEqual(bankSubjectsFor('  '), []);
});

test('حد المواد في الباقة بيقصّ اختيار الطالب: مجاني مادتين مهما اختار', () => {
  // طالب كان على باقة أعلى واختار ٤ مواد، ثم التجربة/الاشتراك خلص ورجع لمجاني
  const chosen = ['arabic', 'chemistry', 'physics', 'biology'];
  const free = banksForStudent(banks, { stageId: 'sec-3', system: 'general', subjectIds: chosen, maxSubjects: 2 });
  assert.deepEqual([...new Set(subjects(free))].sort(), ['arabic', 'chemistry']);
  // عربي تالتة ٢,٧٥٨ + كيمياء عربي ٤,٨٣١ + كيمياء خارجي ٢٢٠ (النسخ الإنجليزية
  // والفرنساوية بتتشال لأن الطالب عربي)
  assert.equal(total(free), fileTotal(free));

  // شاطر ٤ مواد: الاختيار كله بيفضل
  const basic = banksForStudent(banks, { stageId: 'sec-3', system: 'general', subjectIds: chosen, maxSubjects: 4 });
  assert.deepEqual([...new Set(subjects(basic))].sort(), ['arabic', 'biology', 'chemistry', 'physics']);

  // دحيح وبطل من غير حد
  for (const unlimited of [Infinity, undefined, null]) {
    const picked = banksForStudent(banks, {
      stageId: 'sec-3',
      system: 'general',
      subjectIds: chosen,
      maxSubjects: unlimited as number | null | undefined
    });
    assert.equal(new Set(subjects(picked)).size, 4);
  }
});

test('القص بيحافظ على ترتيب اختيار الطالب', () => {
  assert.deepEqual(effectiveSubjectIds(['physics', 'arabic', 'chemistry'], 2), ['physics', 'arabic']);
  assert.deepEqual(effectiveSubjectIds(['physics', 'arabic'], Infinity), ['physics', 'arabic']);
  assert.deepEqual(effectiveSubjectIds([], 2), []);
  assert.deepEqual(effectiveSubjectIds(['  ', 'arabic'], 2), ['arabic']);
});

/**
 * الباج اللي آدم بلّغ عنه ٢٣/١٢: طالب عربي كان بيشوف الأحياء ثلاث مرات
 * (عربي/إنجليزي/فرنسي) لأن الفلترة على لغة الكتاب ما كانتش موجودة.
 * القاعدة: نسخة واحدة لكل مادة حسب `languageTrack`، والغايب = من غير فلتر.
 */
test('لغة الكتاب: طالب عربي بيشوف نسخة عربي واحدة للأحياء، مش ثلاث نسخ', () => {
  const base = {
    stageId: 'sec-3',
    system: 'general' as const,
    subjectIds: ['arabic', 'english', 'biology', 'chemistry', 'physics', 'geology']
  };
  const arabic = banksForStudent(banks, { ...base, languageTrack: 'arabic' });
  const biology = arabic.filter(bank => partsOf(bank.bookKey).subject === 'biology');
  assert.deepEqual(biology.map(bank => bank.bookKey), ['g|sec-3|biology|ar']);
  assert.equal(arabic.length, 11);
  assert.equal(total(arabic), fileTotal(arabic));

});

test('لغة الكتاب: «لغات» من غير لغة دراسة = مفيش أسئلة لحد ما يختار', () => {
  // مفيش تخمين إنجليزي (بيدّي طالب فرنساوي كتب إنجليزي)، ومفيش «مهرجان» نسخ:
  // الشاشة بتسأله لغة دراسته مرة واحدة، وده اللي بيحل النتيجة.
  const languages = banksForStudent(banks, {
    stageId: 'sec-3',
    system: 'general',
    subjectIds: ['arabic', 'english', 'biology', 'chemistry', 'physics', 'geology'],
    languageTrack: 'languages'
  });
  assert.equal(languages.length, 0);
  assert.equal(total(languages), fileTotal(languages));
});

test('لغة الكتاب: الحساب القديم اللي مالوش لغة بيتعامل كـ«عربي» (زي system الفاضي = عام)', () => {
  const noLanguage = banksForStudent(banks, {
    stageId: 'sec-3',
    system: 'general',
    subjectIds: ['arabic', 'english', 'biology', 'chemistry', 'physics', 'geology']
  });
  assert.equal(noLanguage.length, 11);
  assert.equal(total(noLanguage), fileTotal(noLanguage));
  assert.deepEqual(
    noLanguage.filter(bank => partsOf(bank.bookKey).subject === 'biology').map(bank => bank.bookKey),
    ['g|sec-3|biology|ar']
  );
});

test('لغة الكتاب: مادة مالهاش نسخة بلغة الطالب بتفضل ظاهرة (مفيش مادة بتختفي)', () => {
  // بكالوريا تانية: أعمال فيها نسخة إنجليزي وفرنساوي بس، مفيش عربي
  const picked = banksForStudent(banks, {
    stageId: 'sec-2',
    system: 'baccalaureate',
    subjectIds: ['business-admin'],
    languageTrack: 'arabic'
  });
  assert.equal(picked.length, 1);
  assert.equal(partsOf(picked[0].bookKey).subject, 'business-admin');
});

test('لغة الكتاب: البنوك اللي لغتها مش لغة كتاب (`any`/`ext`) ما بتتشالش', () => {
  const picked = banksForStudent(banks, {
    stageId: 'prep-1',
    system: 'azhar',
    subjectIds: ['arabic', 'usul-din'],
    languageTrack: 'arabic'
  });
  assert.ok(picked.length > 0);
  for (const bank of picked) assert.ok(['any', 'ar'].includes(partsOf(bank.bookKey).track), bank.bookKey);
});


test('لغة الدراسة المسجّلة لطالب «لغات»: إنجليزي ياخد en وفرنساوي ياخد fr', () => {
  const base = {
    stageId: 'sec-3',
    system: 'general' as const,
    languageTrack: 'languages' as const,
    subjectIds: ['arabic', 'english', 'biology', 'chemistry', 'physics', 'geology']
  };
  const en = banksForStudent(banks, { ...base, studyLanguage: 'english' });
  assert.deepEqual(
    en.filter(bank => partsOf(bank.bookKey).subject === 'biology').map(bank => bank.bookKey),
    ['g|sec-3|biology|en']
  );
  // ٨ مش ١١: بنك الفيزياء العربي (`ext|sec-3|physics|khabir`)، وكيمياء `ext`،
  // وتفوق الفيزياء (`ext-tafawwoq`) كانوا بيعدّوا للطالب الإنجليزي لأن الجزء
  // الرابع بتاعهم مش لغة فكانوا بيتخطوا التجميع. اتصلح ٢٥/١٢.
  assert.equal(en.length, 8);

  const fr = banksForStudent(banks, { ...base, studyLanguage: 'french' });
  assert.deepEqual(
    fr.filter(bank => partsOf(bank.bookKey).subject === 'biology').map(bank => bank.bookKey),
    ['g|sec-3|biology|fr']
  );
  assert.equal(fr.length, 8);
});

/**
 * آدم ٢٥/١٢: «في أسئلة عربي موجودة في الإنجليزي». السبب: أي بنك الجزء الرابع
 * بتاعه مش لغة (`ext`، `khabir`، `ext-tafawwoq`، `any`) كان بيتخطى التجميع
 * كله فيعدّي لكل الطلاب. دلوقتي لغته بتتقرا من المادة (عربي افتراضيًا)، فطالب
 * إنجليزي أو فرنساوي مابيشوفش بنك محتواه عربي في مادة ليها نسخة بلغته.
 */
test('طالب إنجليزي/فرنساوي مش بيشوف بنك محتواه عربي في مادة ليها نسخة بلغته', () => {
  const en = banksForStudent(banks, { stageId: 'sec-3', system: 'general', languageTrack: 'languages', studyLanguage: 'english' }).map(bank => bank.bookKey);
  assert.ok(!en.includes('ext|sec-3|physics|khabir'), 'فيزياء الخبير العربي ظهرت لطالب إنجليزي');
  assert.ok(!en.includes('g|sec-3|chemistry|ext'), 'كيمياء ext العربي ظهرت لطالب إنجليزي');
  assert.ok(!en.includes('g|sec-3|physics|ext-tafawwoq'), 'تفوق الفيزياء العربي ظهر لطالب إنجليزي');
  assert.ok(en.includes('g|sec-3|physics|en'));

  // وطالب عربي لسه شايفهم — الإصلاح شال العربي من الإنجليزي، مش من العربي.
  const ar = banksForStudent(banks, { stageId: 'sec-3', system: 'general' }).map(bank => bank.bookKey);
  assert.ok(ar.includes('ext|sec-3|physics|khabir'));
  assert.ok(ar.includes('g|sec-3|chemistry|ext'));
  assert.ok(ar.includes('g|sec-3|physics|ext-tafawwoq'));

  // ونفس الحكاية مع بنوك `ext` اللي اسمها فيه اللغة: فرنساوي مايشوفش نسخة إنجليزي
  // لمادة ليها نسخة فرنساوي (العلوم المتكاملة تانية/أولى ثانوي).
  const fr = banksForStudent(banks, { stageId: 'sec-1', system: 'general', languageTrack: 'languages', studyLanguage: 'french' }).map(bank => bank.bookKey);
  assert.ok(!fr.includes('ext|sec-1|integrated-science|en-moasser-t1'));
  assert.ok(fr.includes('g|sec-1|integrated-science|fr'));
});

test('لغة الدراسة بتغلب لغة المسار: طالب «لغات» فرنساوي مش بيشوف الإنجليزي', () => {
  const picked = banksForStudent(banks, {
    stageId: 'sec-3',
    system: 'general',
    languageTrack: 'languages',
    studyLanguage: 'french',
    subjectIds: ['biology']
  });
  assert.equal(picked.length, 1);
  assert.equal(partsOf(picked[0].bookKey).track, 'fr');
});

/**
 * آدم ٢٤/١٢: `g|sec-2|math-general` (٢٠٤) و`g|sec-2|ict` (٢٦٦) مالهومش نسخة
 * عربي، والفلتر كان بيسيب النسخة الوحيدة الموجودة فالطالب العربي يشوفهم
 * بالإنجليزي. المادة بتتشال بدل ما تتعرض بلغة مش لغته.
 */
test('طالب عربي مش بيشوف كتاب بلغة تانية لمادة مالهاش نسخة عربي', () => {
  const arabic = banksForStudent(banks, { stageId: 'sec-2', system: 'general' });
  const arabicSubjects = subjects(arabic);
  // `math-general` بقى لها نسخة عربي (٢٤/١٢): بتظهر، بس بالعربي مش بالإنجليزي
  assert.ok(arabicSubjects.includes('math-general'), 'math-general مش ظاهر لطالب عربي');
  assert.deepEqual(
    arabic.filter(bank => partsOf(bank.bookKey).subject === 'math-general').map(bank => partsOf(bank.bookKey).track),
    ['ar'],
    'math-general ظهر بالإنجليزي لطالب عربي'
  );
  assert.ok(!arabicSubjects.includes('ict'), 'ict ظهر بالإنجليزي لطالب عربي');

  // نفس المواد بتفضل ظاهرة لطالب «لغات» إنجليزي: النسخة الإنجليزية هي لغته
  const english = banksForStudent(banks, {
    stageId: 'sec-2',
    system: 'general',
    languageTrack: 'languages',
    studyLanguage: 'english'
  });
  const englishSubjects = subjects(english);
  assert.ok(englishSubjects.includes('math-general'));
  assert.ok(englishSubjects.includes('ict'));
});

test('استثناء مواد second-*: الطالب بيشوف مادة لغته التانية حتى لو مالهاش نسخة عربي', () => {
  const picked = banksForStudent(banks, {
    stageId: 'prep-3',
    system: 'general',
    secondLanguage: 'english'
  });
  assert.deepEqual(
    picked.filter(bank => partsOf(bank.bookKey).subject === 'second-english').map(bank => bank.bookKey),
    ['g|prep-3|second-english|en']
  );
});

test('استثناء البكالوريا: مادة التخصص الإنجليزي بتفضل لطالب البكالوريا', () => {
  const picked = banksForStudent(banks, {
    stageId: 'sec-2',
    system: 'baccalaureate',
    bacTrack: 'business'
  });
  assert.ok(subjects(picked).includes('business-admin'), 'business-admin اتشالت من طالب بكالوريا');
});
