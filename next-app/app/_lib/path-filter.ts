/**
 * فلترة بنوك الأسئلة حسب مسار الطالب — واجهة رقيقة على `banksForStudent`.
 *
 * الباج اللي آدم بلّغ عنه: اختيار «عام» أو «بكالوريا» أو «أزهر» كان بيوري كل
 * مواد المرحلة، لأن `metasForStage` بتفلتر على المرحلة بس. الفلترة نفسها بقت
 * في `src/lib/studentBanks.ts` عشان الريأكت والنيكست يستخدموا نفس الكود بالظبط،
 * والفلتر هناك بقى بياخد المواد اللي الطالب اختارها كمان (`subjectIds`).
 *
 * الملف ده بيفضل موجود عشان أي كود قديم بينادي `filterBanksForPath` ما يتكسرش.
 */
import type { BankMeta } from '../../../src/lib/questionIndex';
import {
  banksForStudent,
  type BacTrackKey,
  type EducationSystemKey,
  type ReligiousEducationKey
} from '../../../src/lib/studentBanks';
import { RELIGIOUS_EDUCATION, type ChoiceOption } from '../../../src/data/academicPath';

export { availableSystemsFor, partsOf, systemOfBank } from '../../../src/lib/studentBanks';
export type { BacTrackKey, EducationSystemKey, ReligiousEducationKey } from '../../../src/lib/studentBanks';

export const RELIGIOUS_EDUCATION_OPTIONS: ChoiceOption[] = RELIGIOUS_EDUCATION;

export interface PathFilter {
  stageId?: string;
  system?: EducationSystemKey | null;
  /** اللغة التانية اللي الطالب اختارها فعليًا (`AcademicPath.secondLanguage`) */
  secondLanguage?: string | null;
  /** مسار البكالوريا (`AcademicPath.bacTrack`) */
  bacTrack?: BacTrackKey | null;
  /** مادة التربية الدينية اللي الطالب اختارها (`AcademicPath.religiousEducation`) */
  religiousEducation?: ReligiousEducationKey | null;
  /** المواد اللي الطالب اختار يذاكرها (`StudyProfile.subjectIds`). فاضية = كل مواد المرحلة */
  subjectIds?: string[] | null;
}

export const filterBanksForPath = (banks: BankMeta[], filter: PathFilter): BankMeta[] =>
  banksForStudent(banks, filter);
