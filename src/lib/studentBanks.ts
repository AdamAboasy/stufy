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
 * 4. اللغة التانية: مادة واحدة بس اللي بتظهر.
 * 5. التربية الدينية: اختيار الطالب (`filterBanksByReligion`).
 * 6. المواد: لو `subjectIds` فيها حاجة، بنسيب بنوك موادها بس، **وبنقصّها على
 *    حد الباقة** (`maxSubjects`): مجاني مادتين، شاطر ٤، دحيح وبطل من غير حد.
 *    فاضية = كل مواد المرحلة على مستوى الدالة دي؛ شاشة «أسئلتي» مش بتناديها
 *    فاضية، لأنها بتسأل الطالب يختار مواده الأول (آدم ٢٣/١٢).
 * 7. نسخ اللغة (`ar`/`en`/`fr`): بنسيب كل نسخ المادة المختارة. الفلترة على لغة
 *    الدراسة محتاجة حقل «لغة كتاب الطالب» وده مش موجود في التطبيق لسه.
 *
 * مادة في المنهج ومالهاش بنك (زي `geology` في تالتة علمي، و`english` في تالتة،
 * و`religion-islamic` في تالتة) مش بتزوّد حاجة ومش بتخفي حد: بتتشال من النتيجة
 * لوحدها والباقي بيفضل ظاهر.
 */
import type { BankMeta } from './questionIndex.ts';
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

export const banksForStudent = (banks: BankMeta[], filter: StudentBankFilter): BankMeta[] => {
  const { stageId, secondLanguage, bacTrack, religiousEducation, subjectIds } = filter;

  // النظام الغائب بيتعامل كـ«عام» مش كـ«مفيش فلتر». «عام» هي الافتراضي اللي
  // التطبيق بيعتمده في نفس الحالة في مكانين تانيين (صفحة المسار واختيار الدين)،
  // و«مفيش فلتر» كانت بتخلّي الطالب يشوف بنوك النظامين مع بعض.
  const system = filter.system ?? 'general';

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
  if (secondLanguage) {
    picked = picked.filter(bank => {
      const { subject } = partsOf(bank.bookKey);
      return !subject.startsWith('second-') || subject === 'second-' + secondLanguage;
    });
  }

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

  return picked;
};
