/**
 * فلترة بنوك الأسئلة حسب مسار الطالب.
 *
 * الباج اللي آدم بلّغ عنه: اختيار «عام» أو «بكالوريا» أو «أزهر» كان بيوري كل
 * مواد المرحلة. السبب إن `metasForStage` بتفلتر على المرحلة بس.
 *
 * بنك الأسئلة معرّفه في الفهرس بمفتاح `بادئة|مرحلة|مادة|مسار`:
 *   البادئة هي النظام — g = عام، a = أزهر، b = بكالوريا.
 * فالفصل ممكن من غير أي حقل جديد.
 *
 * القاعدة المتفق عليها: **البادئة هي الحقيقة**. بنك نظامه مختلف عن نظام الطالب
 * بيتشال، مهما كان عدد نسخ المادة. مادة ليها نسخة في نظامين (زي عربي:
 * `g|arabic` و`a|arabic`) كل نظام بيشوف نسخته. وبنك بادئته مش معروفة بيتساب
 * ظاهر بدل ما يختفي بالغلط.
 *
 * القواعد:
 * 1. المرحلة تفضل زي ما هي.
 * 2. بنك من نظام تاني → بيتشال.
 * 3. بنك بادئته مش معروفة → بيفضل ظاهر (ما نضيّعش محتوى).
 * 4. التربية الدينية: اللي اختار إسلامية بيشوف بنك الإسلامية بس، واللي اختار
 *    مسيحية المسيحية بس (`filterBanksByReligion`). من غير اختيار → الاتنين.
 * 5. المسار اللغوي (عربي/لغات) **مش مفلتر هنا**: التطبيق مفيهوش حقل «اللغة
 *    الأولى»، و`languageTrack` بيقول لغات/عربي بس. الفلترة عليه محتاجة قرار.
 */
import type { BankMeta } from '../../../src/lib/questionIndex';
import {
  filterBanksByReligion,
  RELIGIOUS_EDUCATION,
  RELIGIOUS_EDUCATION_SUBJECT,
  type ChoiceOption
} from '../../../src/data/academicPath';

export type EducationSystemKey = 'general' | 'azhar' | 'baccalaureate';

const PREFIX_SYSTEM: Record<string, EducationSystemKey> = {
  g: 'general',
  a: 'azhar',
  b: 'baccalaureate'
};

interface Parts {
  prefix: string;
  stage: string;
  subject: string;
  track: string;
}

export const partsOf = (bookKey: string): Parts => {
  const [prefix = '', stage = '', subject = '', track = ''] = bookKey.split('|');
  return { prefix, stage, subject, track };
};

export const systemOfBank = (bookKey: string): EducationSystemKey | null =>
  PREFIX_SYSTEM[partsOf(bookKey).prefix] ?? null;

/**
 * الأنظمة المتاحة لكل مرحلة. البكالوريا مالهاش بنوك غير في تانية ثانوي
 * (٢٣ بنك)، فاختيارها في مرحلة تانية مش هيوري حاجة — والاختيار نفسه ما
 * يتعرضش برّه المرحلة دي.
 */
export const availableSystemsFor = (stageId?: string): EducationSystemKey[] =>
  stageId === 'sec-2' ? ['general', 'azhar', 'baccalaureate'] : ['general', 'azhar'];

export type BacTrackKey = 'medicine-life' | 'engineering-computer' | 'business' | 'literature';

export type ReligiousEducationKey = keyof typeof RELIGIOUS_EDUCATION_SUBJECT;

export interface PathFilter {
  stageId?: string;
  system?: EducationSystemKey | null;
  /** اللغة التانية اللي الطالب اختارها فعليًا (`AcademicPath.secondLanguage`) */
  secondLanguage?: string | null;
  /** مسار البكالوريا (`AcademicPath.bacTrack`) */
  bacTrack?: BacTrackKey | null;
  /** مادة التربية الدينية اللي الطالب اختارها (`AcademicPath.religiousEducation`) */
  religiousEducation?: ReligiousEducationKey | null;
}

export const RELIGIOUS_EDUCATION_OPTIONS: ChoiceOption[] = RELIGIOUS_EDUCATION;

export const filterBanksForPath = (
  banks: BankMeta[],
  { stageId, system, secondLanguage, bacTrack, religiousEducation }: PathFilter
): BankMeta[] => {
  let picked = stageId ? banks.filter(bank => partsOf(bank.bookKey).stage === stageId) : banks;

  if (system) {
    picked = picked.filter(bank => {
      const bankSystem = systemOfBank(bank.bookKey);
      return bankSystem === null || bankSystem === system;
    });
  }

  // البكالوريا: مسارات طب/هندسة/أعمال مالهاش لغة تانية أصلًا، فبنشيل مواد
  // `second-*` كلها مهما كان الحقل متسجل. مسار آداب هو الوحيد اللي بياخدها.
  if (system === 'baccalaureate' && bacTrack && bacTrack !== 'literature') {
    picked = picked.filter(bank => !partsOf(bank.bookKey).subject.startsWith('second-'));
  }

  // اللغة التانية: الطالب بيدرس واحدة. المادة معرّفة `second-<اللغة>`،
  // و`secondLanguage` موجود في AcademicPath — فبنستخدمه بدل ما نعرض التلاتة.
  if (secondLanguage) {
    picked = picked.filter(bank => {
      const { subject } = partsOf(bank.bookKey);
      return !subject.startsWith('second-') || subject === 'second-' + secondLanguage;
    });
  }

  // التربية الدينية: بنك واحد بس بيتعرض حسب اختيار الطالب.
  picked = filterBanksByReligion(picked, religiousEducation);

  return picked;
};
