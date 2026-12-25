/**
 * بنوك الأسئلة اللي الطالب بيشوفها: المرحلة + المسار + المواد اللي اختارها.
 *
 * الباج اللي آدم بلّغ عنه (١٨/١٢): الطالب بيختار مواد، وشاشة الأسئلة بتوريه
 * أسئلة من كل مواد المرحلة. السبب إن الفلترة كانت على المرحلة بس في الريأكت
 * (`metasForStage`)، وعلى المسار بس في النيكست (`filterBanksForPath`)، ومفيش
 * أي كود بيقرا `subjectIds` اللي الطالب اختارها في معالج الخطة.
 *
 * الملف ده هو المكان الوحيد اللي بيحوّل اختيار الطالب لقايمة بنوك. الشاشتين
 * بينادوا `banksForStudent` ومش بيفلتروا لوحدهم، فأي قاعدة جديدة بتتكتب هنا مرة.
 *
 * القواعد، وكل واحدة ليها سبب:
 * 1. المرحلة: بنك مرحلة تانية بيتشال.
 * 2. النظام: البادئة هي الحقيقة — `g` عام · `a` أزهر · `b` بكالوريا. بنك بادئته
 *    مش معروفة بيفضل ظاهر بدل ما يختفي بالغلط. **النظام الغائب = عام**، مش «مفيش
 *    فلتر»: الحساب اللي اتفتح قبل ما أسئلة المسار تتضاف ماعندهوش `academicPath`،
 *    وكان بيشوف بنوك النظامين مع بعض (أزهر + عام) في نفس القايمة.
 * 3. البكالوريا: المسارات غير «آداب» مالهاش لغة تانية، فبنوك `second-*` بتتشال.
 * 4. اللغة التانية: مادة واحدة بس اللي بتظهر، ولو الطالب ماختارش لسه مفيش أي
 *    مادة `second-*` (الحقل الغايب = «لسه ماختارش»، مش «كل اللغات»).
 * 5. التربية الدينية: اختيار الطالب (`filterBanksByReligion`).
 * 6. المواد: لو `subjectIds` فيها حاجة، بنسيب بنوك موادها بس، **وبنقصّها على
 *    حد الباقة** (`maxSubjects`): مجاني مادتين، شاطر ٤، دحيح وبطل من غير حد.
 *    فاضية = كل مواد المرحلة على مستوى الدالة دي؛ شاشة «أسئلتي» مش بتناديها
 *    فاضية، لأنها بتسأل الطالب يختار مواده الأول (آدم ٢٣/١٢).
 * 7. لغة الكتاب: المادة الواحدة ليها أكتر من نسخة على قد لغات الكتاب
 *    (`ar`/`en`/`fr`)، والطالب بيذاكر بواحدة. طالب «عربي» بيشوف نسخة `ar`
 *    واحدة (وبعدها en ثم fr لو العربي مش موجود). طالب «لغات» بيفضل شايف كل
 *    النسخ لحد ما بيانات الطالب تسجّل **لغة دراسته** (إنجليزي/فرنساوي): مفيش
 *    حقل للغة الأولى في التطبيق، وتخمين «إنجليزي» بيدّي طالب فرنساوي كتب
 *    إنجليزي — نفس العيب اللي بنصلحه. النسخة اللي لغتها مش لغة كتاب
 *    (`any`/`ext`) مش نسخة لغوية، فبتفضل زي ما هي. `languageTrack` الغايب
 *    (حساب قديم قبل سؤال اللغة) = **عربي**، زي `system` الغايب = عام.
 *    وطالب عربي مابيشوفش كتاب بلغة تانية لو المادة مالهاش نسخة عربي: المادة
 *    بتتشال بدل ما يتعرض عليه كتاب إنجليزي (استثناء: `second-*` و البكالوريا).
 *
 * مادة في المنهج ومالهاش بنك (زي `geology` في تالتة علمي، و`english` في تالتة،
 * و`religion-islamic` في تالتة) مش بتزوّد حاجة ومش بتخفي حد: بتتشال من النتيجة
 * لوحدها والباقي بيفضل ظاهر.
 */
import type { BankMeta } from './questionIndex.ts';
import type { LanguageTrack, StudyLanguage } from '../types/index.ts';
import { filterBanksByReligion } from '../data/academicPath.ts';

export type EducationSystemKey = 'general' | 'azhar' | 'baccalaureate';
export type BacTrackKey = 'medicine-life' | 'engineering-computer' | 'business' | 'literature';
export type ReligiousEducationKey = 'islamic' | 'christian';

const PREFIX_SYSTEM: Record<string, EducationSystemKey> = {
  g: 'general',
  a: 'azhar',
  b: 'baccalaureate'
};

export interface BankParts {
  prefix: string;
  stage: string;
  subject: string;
  track: string;
}

/** مفتاح البنك `بادئة|مرحلة|مادة|مسار` — مثال: `g|sec-3|chemistry|ar` */
export const partsOf = (bookKey: string): BankParts => {
  const [prefix = '', stage = '', subject = '', track = ''] = bookKey.split('|');
  return { prefix, stage, subject, track };
};

export const systemOfBank = (bookKey: string): EducationSystemKey | null =>
  PREFIX_SYSTEM[partsOf(bookKey).prefix] ?? null;

/** الأنظمة المتاحة لكل مرحلة. البكالوريا مالهاش بنوك غير في تانية ثانوي. */
export const availableSystemsFor = (stageId?: string): EducationSystemKey[] =>
  stageId === 'sec-2' ? ['general', 'azhar', 'baccalaureate'] : ['general', 'azhar'];

/**
 * عائلة «رياضة»: الـid في المنهج واحد (`math`)، والبنوك مقسومة أربع:
 * `math` · `math-pure` · `math-applied` · `math-general`.
 *
 * - تالتة ثانوي: المسار الوحيد اللي فيه رياضة هو «علم رياضة» وكتابه `math-pure`.
 *   `math-applied` في تالتة (١,٩٦٢ سؤال) مفيش مسار في المنهج بياخده، فمش بيتعرض
 *   لحد — وده محتاج قرار آدم: يا يتحدد أنهي شعبة بتاخده، يا يتشال من البنوك.
 * - باقي المراحل: المنهج بيعتبر رياضة مادة واحدة والبنوك مقسومة (التقسيم بيتبع
 *   نسخة اللغة أكتر من الشعبة)، فبنسيب كل نسخ رياضة للمرحلة بدل ما نخمّن.
 */
const SUBJECT_FAMILY: Record<string, string[]> = {
  math: ['math', 'math-pure', 'math-applied', 'math-general']
};

/** id في المنهج مش زي سلَج البنك في الحالتين دول */
const SUBJECT_ALIAS: Record<string, string> = {
  'egypt-history': 'history'
};

/**
 * سلَجات البنوك اللي بتمثّل مادة اختارها الطالب.
 * `chemistry-sec3` و`math-sec2` بيفضلوا موجودين في بعض مسارات المنهج، فبنشيل
 * لاحقة المرحلة قبل المطابقة.
 */
export const bankSubjectsFor = (subjectId: string, stageId?: string | null): string[] => {
  const stripped = String(subjectId ?? '').trim().replace(/-(?:sec|prep)[0-9]+$/, '');
  if (!stripped) return [];
  const id = SUBJECT_ALIAS[stripped] ?? stripped;
  if (id === 'math' && stageId === 'sec-3') return ['math-pure'];
  return SUBJECT_FAMILY[id] ?? [id];
};

export interface StudentBankFilter {
  stageId?: string | null;
  /** `AcademicPath.system` */
  system?: EducationSystemKey | null;
  /** `AcademicPath.languageTrack` — لغات ولا عربي */
  languageTrack?: LanguageTrack | null;
  /** `AcademicPath.studyLanguage` — لغة دراسة طالب «لغات» (إنجليزي/فرنساوي) */
  studyLanguage?: StudyLanguage | null;
  /** `AcademicPath.secondLanguage` */
  secondLanguage?: string | null;
  /** `AcademicPath.bacTrack` */
  bacTrack?: BacTrackKey | null;
  /** `AcademicPath.religiousEducation` */
  religiousEducation?: ReligiousEducationKey | null;
  /** `StudyProfile.subjectIds` — المواد اللي الطالب اختار يذاكرها */
  subjectIds?: string[] | null;
  /**
   * حد المواد في باقة الطالب (`PLAN_LIMITS[plan].maxSubjects`). غيابه = من غير
   * حد. لو الطالب اختار أكتر من باقته (اشتراك خلص أو تجربة انتهت) بنشيل الزيادة
   * بنفس ترتيب اختياره، زي `clampSubjects` في معالج الخطة بالظبط.
   */
  maxSubjects?: number | null;
}

/**
 * المواد اللي الطالب بيشوفها فعلًا: اختياره، مقصوص على حد باقته.
 * ترتيب الاختيار هو اللي بيحدد مين يفضل، عشان يبقى نفس اللي معالج الخطة بيعمله.
 */
export const effectiveSubjectIds = (
  subjectIds: string[] | null | undefined,
  maxSubjects?: number | null
): string[] => {
  const chosen = (subjectIds ?? []).filter(id => typeof id === 'string' && id.trim().length > 0);
  if (!Number.isFinite(maxSubjects as number)) return chosen;
  return chosen.slice(0, Math.max(0, Math.floor(maxSubjects as number)));
};

/**
 * ترتيب نسخ المادة حسب لغة الدراسة.
 *
 * «عربي»: العربي الأول، وبعده الإنجليزي والفرنساوي لو العربي مش موجود — القايمة
 * فيها كل لغات الكتاب، فالنسخة المختارة دايمًا موجودة لو المادة ليها نسخة واحدة
 * على الأقل: مفيش مادة بتختفي، الزيادة اللغوية بس هي اللي بتتشال.
 *
 * «لغات»: مفيش ترتيب. لغة الدراسة (إنجليزي/فرنساوي) مش مسجّلة في بيانات الطالب
 * — `languageTrack` بيقول «لغات» بس، ومفيش حقل للغة الأولى. تخمين «إنجليزي»
 * بيدّي طالب فرنساوي كتب إنجليزي، وده نفس الباج اللي بنصلحه بلغة تانية، فبنسيب
 * كل النسخ لحد ما الحقل ده يتضاف ويبقى هو اللي بيختار.
 */
const BOOK_LANGUAGE_ORDER: Partial<Record<LanguageTrack, string[]>> = {
  arabic: ['ar', 'en', 'fr']
};

/**
 * ترتيب نسخ المادة حسب لغة الدراسة المسجّلة لطالب «لغات»: الإنجليزي بياخد
 * الإنجليزي، والفرنساوي بياخد الفرنساوي، وبعد كده نسخة اللغة التانية (مادة
 * مالهاش نسخة بلغته)، وأخيرًا العربي — عشان مفيش مادة تختفي.
 */
const STUDY_LANGUAGE_ORDER: Record<StudyLanguage, string[]> = {
  english: ['en', 'fr', 'ar'],
  french: ['fr', 'en', 'ar']
};

/**
 * اللغات المعروفة اللي ممكن تبدأ بيها نسخة الكتاب. المفاتيح الخارجية بتحط اسم
 * الكتاب جوه خانة النسخة (`ar-moasser-t1`، `fr-tafawwoq`)، فلو أخدنا الجزء
 * الرابع زي ما هو مفيش فلتر لغة بيشتغل والطالب العربي بيشوف بنك إنجليزي.
 */
const KNOWN_LANGUAGES = new Set(['ar', 'en', 'fr', 'de', 'it', 'es', 'zh', 'la']);

/**
 * لغة نسخة البنك من الجزء الرابع: الجزء كله لو لغة، أو اللي قبل أول `-` لو
 * لغة معروفة. أي حاجة تانية (`any`، `ext`، `kyan-nahw`، `ar-adwaa` بادئة مش
 * لغة) بترجع `null` — يعني البنك مش نسخة لغوية، وما بيتشالش أبدًا.
 */
export const bookLanguage = (track: string): string | null => {
  if (!track) return null;
  if (KNOWN_LANGUAGES.has(track)) return track;
  const head = track.split('-')[0];
  return KNOWN_LANGUAGES.has(head) ? head : null;
};

/**
 * لغة **محتوى** البنك، مش لغة اسمه بس.
 *
 * الجزء الرابع بيقول لغة النسخة لما تكون نسخة لغوية (`ar`/`en`/`fr`). لكن فيه
 * بنوك كتير الجزء الرابع بتاعها اسم كتاب أو `any` (`ext-tafawwoq`، `khabir`،
 * `ar-moasser-t1`)، و`bookLanguage` بترجع لهم `null`. الكود القديم كان بيعمل
 * `continue` عليهم: يعني بيتخطوا التجميع خالص فبيعدّوا لكل الطلاب — وده اللي
 * خلى طالب إنجليزي يشوف بنك فيزياء عربي (٢٣٦٨ سؤال) وبنك رياضة عربي.
 *
 * القاعدة: لغة النسخة لو معروفة، وإلا لغة المادة نفسها لو المادة لغة
 * (`english`، `second-french`…)، وإلا **عربي** — لأن كل مادة تانية في المنهج
 * (رياضة، علوم، كيمياء، فيزياء، دين، دراسات، عربي، أزهر) كتابها عربي.
 */
const SUBJECT_LANGUAGE: Record<string, string> = {
  english: 'en',
  'second-english': 'en',
  'second-french': 'fr',
  'second-german': 'de',
  'second-italian': 'it',
  'second-spanish': 'es',
  'second-chinese': 'zh'
};

export const bankLanguage = (bookKey: string): string => {
  const { subject, track } = partsOf(bookKey);
  return bookLanguage(track) ?? SUBJECT_LANGUAGE[subject] ?? 'ar';
};

/**
 * هل لغة البنك من المادة نفسها؟ المواد اللي بطبيعتها لغة واحدة (`english`،
 * `second-french`) مالهاش «نسخة» تانية تتقارن بيها، فمبتتشالش أبدًا: طالب
 * عربي بيدرس إنجليزي، وطالب «لغات» بيدرس العربي.
 */
const languageIsIntrinsic = (bookKey: string): boolean => {
  const { subject, track } = partsOf(bookKey);
  return !bookLanguage(track) && subject in SUBJECT_LANGUAGE;
};

/**
 * نسخة واحدة من كل مادة بلغة دراسة الطالب.
 *
 * الباج اللي آدم بلّغ عنه (٢٣/١٢): طالب عربي في تالتة ثانوي كان بيشوف الأحياء
 * تلات مرات (عربي/إنجليزي/فرنسي)، وكل نسخة ليها نفس الدروس. البادئة والمرحلة
 * والمادة هي هوية المادة، واللغة هي اللي بتختار النسخة.
 *
 * لغة غايبة = عربي (زي `system` الغايب = عام). «لغات» من غير لغة دراسة مسجّلة =
 * مفيش أسئلة لحد ما الطالب يختارها (الشاشة بتسأله مرة واحدة).
 */
export const filterBanksByLanguage = (
  banks: BankMeta[],
  languageTrack?: LanguageTrack | null,
  studyLanguage?: StudyLanguage | null
): BankMeta[] => {
  // طالب «لغات» قبل ما يحدد لغة دراسته: مفيش أسئلة خالص لحد ما يختار.
  // من غير كده كل شاشة (قايمة، محاكاة امتحان، حزمة أوفلاين) كانت بتشوف نسخ
  // المادة كلها — وده «المهرجان» اللي آدم رفضه ٢٣/١٢.
  if (languageTrack === 'languages' && !studyLanguage) return [];

  // لغة الدراسة المسجّلة أولًا (طالب «لغات»)، وبعدها ترتيب لغة المسار.
  // `languageTrack` الفاضي = عربي، زي `system` الفاضي = عام بالظبط: أغلب
  // الحسابات القديمة اتفتحت قبل سؤال اللغة، ولو سيبناها من غير فلتر بتشوف
  // نفس المادة تلات مرات — وده اللي آدم بلّغ عنه ٢٣/١٢ مساءً.
  const order =
    (studyLanguage ? STUDY_LANGUAGE_ORDER[studyLanguage] : null) ??
    BOOK_LANGUAGE_ORDER[languageTrack ?? 'arabic'] ??
    null;
  if (!order) return banks;

  // التجميع على (المرحلة، المادة) مش على البادئة: بنك `ext|…|khabir` وبنك
  // `g|…|physics|ar` نفس المادة ونفس المرحلة، ولازم يتقارنوا ببعض عشان الطالب
  // الإنجليزي مايشوفش العربي. الفلتر ده بيتنادى بعد فلتر النظام، فاللي واصل
  // هنا كلهم نظام الطالب (أو بنوك `ext` اللي مالهاش نظام) — مفيش خلط بين أنظمة.
  const groups = new Map<string, BankMeta[]>();
  for (const bank of banks) {
    const { stage, subject } = partsOf(bank.bookKey);
    const key = `${stage}|${subject}`;
    const list = groups.get(key);
    if (list) list.push(bank);
    else groups.set(key, [bank]);
  }

  // طالب عربي: ترتيب اللغات بيبدأ بالعربي، فأي مادة مالقهاش نسخة عربي معناها
  // إن اللي هيظهر له كتاب بلغة تانية. آدم ٢٤/١٢: `g|sec-2|math-general` (٢٠٤)
  // و`g|sec-2|ict` (٢٦٦) كانوا بيظهروا بالإنجليزي لطالب عربي. القاعدة: المادة
  // بتتشال بدل ما تتعرض بلغة مش لغته.
  //
  // استثناءين مقصودين:
  // - مواد `second-*`: لغتها هي اختيار الطالب نفسه (`second-english|en` مالهاش
  //   نسخة عربي بطبيعتها)، وفلترها في `banksForStudent` لوحده.
  // - البكالوريا: مناهجها إنجليزي/فرنساوي أصلًا (`b|sec-2|business-admin`
  //   en/fr)، فطالب بكالوريا ميتحرمش من مادة التخصص بتاعته.
  const arabicTrack = !studyLanguage && (languageTrack ?? 'arabic') === 'arabic';

  const drop = new Set<string>();
  for (const group of groups.values()) {
    // المواد اللي لغتها من المادة نفسها (`english`، `second-*`) مالهاش نسخ،
    // فبتفضل دايمًا — هي المادة نفسها بلغتها.
    const versioned = group.filter(bank => !languageIsIntrinsic(bank.bookKey));
    if (versioned.length === 0) continue;

    let best = Number.POSITIVE_INFINITY;
    for (const bank of versioned) {
      const rank = order.indexOf(bankLanguage(bank.bookKey));
      if (rank >= 0 && rank < best) best = rank;
    }
    if (!Number.isFinite(best)) continue;

    const { prefix, subject } = partsOf(group[0].bookKey);
    const foreignFallback = arabicTrack && best !== 0 && prefix !== 'b' && !subject.startsWith('second-');
    if (foreignFallback) {
      for (const bank of versioned) drop.add(bank.bookKey);
      continue;
    }

    for (const bank of versioned) {
      if (order.indexOf(bankLanguage(bank.bookKey)) !== best) drop.add(bank.bookKey);
    }
  }

  return drop.size > 0 ? banks.filter(bank => !drop.has(bank.bookKey)) : banks;
};

export const banksForStudent = (banks: BankMeta[], filter: StudentBankFilter): BankMeta[] => {
  const { stageId, secondLanguage, bacTrack, religiousEducation, subjectIds } = filter;

  // النظام الغائب بيتعامل كـ«عام» مش كـ«مفيش فلتر». «عام» هي الافتراضي اللي
  // التطبيق بيعتمده في نفس الحالة في مكانين تانيين (صفحة المسار واختيار الدين)،
  // و«مفيش فلتر» كانت بتخلّي الطالب يشوف بنوك النظامين مع بعض.
  const system = filter.system ?? 'general';

  // مفتاح بتلات أجزاء (`ext|<كتاب>|<مادة>` زي `ext|kyan-nahw|nahw`) الجزء التاني
  // فيه اسم الكتاب مش مرحلة، فبيسقط من الفلتر ده ومش بيظهر لحد. بنوك الكتب
  // الخارجية اللي بتظهر اسمها `<نظام>|<مرحلة>|<مادة>|ext-<الكتاب>`
  // (`g|sec-3|arabic|ext-kayan-balagha`، `g|sec-3|physics|ext-tafawwoq`).
  // `ext|kyan-nahw|nahw` سايب كده بقصد (٢٤/١٢): ٢,٠٠٦ من أسئلته الـ٢,١٢٩
  // موجودين أصلاً جوّه `g|sec-3|arabic|ar`، فظهوره كبنك تاني بيوري الطالب نفس
  // السؤال مرتين. مصيره (يتشال ولا يتدمج) قرار آدم.
  let picked = stageId ? banks.filter(bank => partsOf(bank.bookKey).stage === stageId) : banks;

  picked = picked.filter(bank => {
    const bankSystem = systemOfBank(bank.bookKey);
    return bankSystem === null || bankSystem === system;
  });

  // البكالوريا: مسارات طب/هندسة/أعمال مالهاش لغة تانية أصلًا، فبنشيل مواد
  // `second-*` كلها مهما كان الحقل متسجل. مسار آداب هو الوحيد اللي بياخدها.
  if (system === 'baccalaureate' && bacTrack && bacTrack !== 'literature') {
    picked = picked.filter(bank => !partsOf(bank.bookKey).subject.startsWith('second-'));
  }

  // اللغة التانية: الطالب بيدرس واحدة. المادة معرّفة `second-<اللغة>`.
  //
  // الحقل الغايب = «لسه ماختارش»، مش «كل اللغات»: الحسابات اللي اتفتحت قبل
  // سؤال اللغة (`missingNextPathField` بيطلبه عند الحفظ، فالجديد دايمًا مسجّل)
  // كانت بتشوف كل مواد اللغة التانية في مرحلتها مرة واحدة — نفس «المهرجان»
  // اللي آدم رفضه في نسخ اللغة. مفيش بنك `second-ar` في البنوك أصلًا، فطالب
  // العربي مش بيخسر حاجة، والاختيار متاح في شاشة المسار.
  //
  // عدّ الحسابات القديمة اللي `academicPath.secondLanguage` فاضي عندها محتاج
  // قراءة Firestore بحساب أدمن (`firestore.rules` بتسمح للأدمن بقراءة كل
  // `students`): سطر واحد في جدول الطلاب في `(admin)` مقسّم على المرحلة. الرقم
  // مش شرط للشحن — الإصلاح صح سواء الحسابات القديمة كتير ولا قليلة.
  picked = picked.filter(bank => {
    const { subject } = partsOf(bank.bookKey);
    if (!subject.startsWith('second-')) return true;
    return !!secondLanguage && subject === 'second-' + secondLanguage;
  });

  // التربية الدينية: بنك واحد بس بيتعرض حسب اختيار الطالب.
  picked = filterBanksByReligion(picked, religiousEducation);

  // المواد المختارة: آخر فلتر، وبعد كل حاجة تانية عشان ما يوسّعش اللي قبلها.
  const chosen = effectiveSubjectIds(subjectIds, filter.maxSubjects);
  if (chosen.length > 0) {
    const wanted = new Set<string>();
    for (const id of chosen) {
      for (const slug of bankSubjectsFor(id, stageId)) wanted.add(slug);
    }
    picked = picked.filter(bank => wanted.has(partsOf(bank.bookKey).subject));
  }

  // لغة الكتاب: نسخة واحدة لكل مادة، وآخر خطوة بعد كل الفلاتر عشان ما توسّعش
  // اللي قبلها وما تختارش نسخة لمادة اتشالت أصلًا.
  return filterBanksByLanguage(picked, filter.languageTrack, filter.studyLanguage);
};
