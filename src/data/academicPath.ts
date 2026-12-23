/**
 * أسئلة المسار الدراسي — المنطق في مكان واحد (صفحة الإعدادات + صفحة التسجيل).
 * Pure module (no React/Firebase) so it is unit-testable with node --test.
 *
 * الأسئلة بالترتيب:
 *  1) لغات ولا عربي؟ — وطالب «لغات» بيختار لغة دراسته (إنجليزي/فرنساوي)
 *  2) النظام: عام / أزهر / (بكالوريا في تانية وتالتة ثانوي)
 *  3) تانية ثانوي عام: أدبي أو علمي — تالتة ثانوي عام: علم علوم / علم رياضة / أدبي
 *  4) بكالوريا: المسار (طب وعلوم حياة / هندسة وعلوم حاسب / أعمال / آداب) ثم مادة التخصص
 *  5) اللغة التانية — بتتسأل لكل الطلبة في آخر الأسئلة
 *  6) التربية الدينية (إسلامية/مسيحية) — اختيارية، بتحدد بنك الدين اللي بيظهر
 */
import type {
  AcademicPath,
  BacTrack,
  EducationSystem,
  GeneralStream,
  LanguageTrack,
  ReligiousEducation,
  StudyLanguage
} from '../types/index.ts';

export interface ChoiceOption {
  v: string;
  ar: string;
  en: string;
}

export const LANG_TRACKS: ChoiceOption[] = [
  { v: 'languages', ar: 'لغات', en: 'Languages' },
  { v: 'arabic', ar: 'عربي', en: 'Arabic' }
];

/**
 * لغة الدراسة لطالب «لغات» — آدم طلبها ١٦/١٢: «الطالب اللغات يختار هو اللغة
 * الأولى ايه انجليزي ولا فرنسي». طالب «عربي» مش بيتسأل: لغته ar تلقائي.
 */
export const STUDY_LANGUAGES: ChoiceOption[] = [
  { v: 'english', ar: 'إنجليزي', en: 'English' },
  { v: 'french', ar: 'فرنساوي', en: 'French' }
];

const SYSTEM_GENERAL: ChoiceOption = { v: 'general', ar: 'عام', en: 'General' };
export const FIQH_MADHHABS: ChoiceOption[] = [
  { v: 'hanafi', ar: 'حنفي', en: 'Hanafi' },
  { v: 'shafii', ar: 'شافعي', en: "Shafi'i" },
  { v: 'maliki', ar: 'مالكي', en: 'Maliki' }
];

const SYSTEM_AZHAR: ChoiceOption = { v: 'azhar', ar: 'أزهر', en: 'Al-Azhar' };
const SYSTEM_BAC: ChoiceOption = { v: 'baccalaureate', ar: 'بكالوريا', en: 'Baccalaureate' };

export const STREAMS_BY_STAGE: Record<string, ChoiceOption[]> = {
  'sec-2': [
    { v: 'literary', ar: 'أدبي', en: 'Literary' },
    { v: 'science', ar: 'علمي', en: 'Science' }
  ],
  'sec-3': [
    { v: 'science', ar: 'علم علوم', en: 'Science (Biology)' },
    { v: 'science-math', ar: 'علم رياضة', en: 'Science (Math)' },
    { v: 'literary', ar: 'أدبي', en: 'Literary' }
  ]
};

export const BAC_TRACKS: ChoiceOption[] = [
  { v: 'medicine-life', ar: 'طب وعلوم حياة', en: 'Medicine & Life Sciences' },
  { v: 'engineering-computer', ar: 'هندسة وعلوم حاسب', en: 'Engineering & Computer Science' },
  { v: 'business', ar: 'أعمال', en: 'Business' },
  { v: 'literature', ar: 'آداب', en: 'Arts & Humanities' }
];

/** مادة التخصص داخل كل مسار */
export const BAC_SPECS: Record<string, ChoiceOption[]> = {
  'medicine-life': [
    { v: 'math', ar: 'رياضة', en: 'Math' },
    { v: 'physics', ar: 'فيزياء', en: 'Physics' }
  ],
  'engineering-computer': [
    { v: 'chemistry', ar: 'كيمياء', en: 'Chemistry' },
    { v: 'programming', ar: 'برمجة', en: 'Programming' }
  ],
  business: [
    { v: 'business-admin', ar: 'إدارة أعمال', en: 'Business Administration' },
    { v: 'accounting', ar: 'محاسبة', en: 'Accounting' }
  ],
  literature: [
    { v: 'second-language', ar: 'لغة تانية', en: 'Second Language' },
    { v: 'psychology', ar: 'علم نفس', en: 'Psychology' }
  ]
};

export const SECOND_LANGUAGES: ChoiceOption[] = [
  { v: 'french', ar: 'فرنسي', en: 'French' },
  { v: 'german', ar: 'ألماني', en: 'German' },
  { v: 'italian', ar: 'إيطالي', en: 'Italian' },
  { v: 'spanish', ar: 'إسباني', en: 'Spanish' },
  { v: 'chinese', ar: 'صيني', en: 'Chinese' },
  { v: 'english', ar: 'إنجليزي', en: 'English' }
];

export type PathDraft = Partial<AcademicPath>;

/** المراحل اللي فيها مسارات تفصيلية (شعب/بكالوريا) */
export const isSecondaryTrackStage = (stageId?: string): boolean =>
  stageId === 'sec-2' || stageId === 'sec-3';

/** مراحل المدرسة (اللغة التانية بتتسأل فيها) — الجامعة لأ */
export const asksSecondLanguage = (stageId?: string): boolean => !!stageId && stageId !== 'university';

export const RELIGIOUS_EDUCATION: ChoiceOption[] = [
  { v: 'islamic', ar: 'إسلامية', en: 'Islamic' },
  { v: 'christian', ar: 'مسيحية', en: 'Christian' }
];

/**
 * التربية الدينية بتتسأل في مراحل المدرسة بس (الجامعة مالهاش بنوك دين).
 * **اختيارية مش إلزامية**: مش بنمنع التسجيل لو مااختارهاش.
 */
export const asksReligiousEducation = (stageId?: string): boolean => !!stageId && stageId !== 'university';

/** مادة التربية الدينية اللي بتظهر لكل اختيار */
export const RELIGIOUS_EDUCATION_SUBJECT: Record<ReligiousEducation, string> = {
  islamic: 'religion-islamic',
  christian: 'religion-christian'
};

/**
 * فلترة بنوك/مواد التربية الدينية على اختيار الطالب: اللي اختار إسلامية بيشوف
 * الإسلامية بس، واللي اختار مسيحية المسيحية بس. طالب مااختارش (حساب قديم أو
 * لسه) بيفضل شايف الاتنين زي الأول لحد ما يختار.
 */
export const filterBanksByReligion = <T extends { bookKey: string }>(
  banks: T[],
  religiousEducation?: string | null
): T[] => {
  const other =
    religiousEducation === 'islamic'
      ? RELIGIOUS_EDUCATION_SUBJECT.christian
      : religiousEducation === 'christian'
        ? RELIGIOUS_EDUCATION_SUBJECT.islamic
        : null;
  return other ? banks.filter(bank => bank.bookKey.split('|')[2] !== other) : banks;
};

/**
 * نص المسار للإشعارات والتقارير: التربية الدينية مش بتطلع برّه التطبيق
 * (مش في إيميل الفريق ولا أي تصدير).
 */
export const pathLabelForReport = (path: Partial<AcademicPath>): string =>
  Object.entries(path)
    .filter(([key]) => key !== 'religiousEducation')
    .map(([key, value]) => `${key}=${value}`)
    .join(' | ');

export const systemOptions = (stageId?: string): ChoiceOption[] =>
  isSecondaryTrackStage(stageId) ? [SYSTEM_GENERAL, SYSTEM_AZHAR, SYSTEM_BAC] : [SYSTEM_GENERAL, SYSTEM_AZHAR];

/** مسودة نضيفة: بتشيل أي إجابة مش منطقية للمرحلة/الإجابات اللي قبلها */
export const sanitizePath = (stageId: string | undefined, draft: PathDraft): PathDraft => {
  const next: PathDraft = { ...draft };
  const secondary = isSecondaryTrackStage(stageId);

  if (next.system && !systemOptions(stageId).some(o => o.v === next.system)) delete next.system;
  // لغة الدراسة تخص طالب «لغات» بس، وأي قيمة غريبة بتتشال
  if (next.languageTrack !== 'languages' || !STUDY_LANGUAGES.some(o => o.v === next.studyLanguage)) {
    delete next.studyLanguage;
  }

  const streams = (stageId && STREAMS_BY_STAGE[stageId]) || [];
  if (next.system !== 'general' || !streams.some(o => o.v === next.generalStream)) delete next.generalStream;

  if (next.system !== 'baccalaureate' || !secondary) {
    delete next.bacTrack;
    delete next.bacSpecialization;
  }
  if (next.bacTrack && !BAC_TRACKS.some(o => o.v === next.bacTrack)) delete next.bacTrack;
  if (!next.bacTrack) delete next.bacSpecialization;
  if (
    next.bacTrack &&
    next.bacSpecialization &&
    !(BAC_SPECS[next.bacTrack] || []).some(o => o.v === next.bacSpecialization)
  ) {
    delete next.bacSpecialization;
  }
  if (next.system !== 'azhar' || !FIQH_MADHHABS.some(o => o.v === next.fiqhMadhhab)) delete next.fiqhMadhhab;
  if (!asksSecondLanguage(stageId)) delete next.secondLanguage;
  if (!asksReligiousEducation(stageId) || !RELIGIOUS_EDUCATION.some(o => o.v === next.religiousEducation)) {
    delete next.religiousEducation;
  }
  return next;
};

/** تحديث جزئي + تنظيف الإجابات اللي بقت مش صالحة */
export const patchPath = (stageId: string | undefined, prev: PathDraft, patch: PathDraft): PathDraft => {
  const next: PathDraft = { ...prev, ...patch };
  if ('system' in patch) {
    delete next.generalStream;
    delete next.bacTrack;
    delete next.bacSpecialization;
  }
  if ('bacTrack' in patch) delete next.bacSpecialization;
  return sanitizePath(stageId, next);
};

export type PathQuestion =
  | 'languageTrack'
  | 'studyLanguage'
  | 'system'
  | 'fiqhMadhhab'
  | 'generalStream'
  | 'bacTrack'
  | 'bacSpecialization'
  | 'secondLanguage';

/** الأسئلة المطلوبة حالياً (بالترتيب) — اللي لسه ما اتجاوبش بيتحدد في validatePath */
export const requiredQuestions = (stageId: string | undefined, path: PathDraft): PathQuestion[] => {
  const q: PathQuestion[] = ['languageTrack'];
  // لغة الدراسة بتتسأل لطالب «لغات» بس، وبتيجي بعد اختيار لغته على طول
  if (path.languageTrack === 'languages') q.push('studyLanguage');
  q.push('system');
  if (isSecondaryTrackStage(stageId)) {
    if (path.system === 'general') q.push('generalStream');
    if (path.system === 'baccalaureate') q.push('bacTrack', 'bacSpecialization');
  }
  if (path.system === 'azhar') q.push('fiqhMadhhab');
  if (asksSecondLanguage(stageId)) q.push('secondLanguage');
  return q;
};

export const firstMissingQuestion = (stageId: string | undefined, path: PathDraft): PathQuestion | null => {
  const clean = sanitizePath(stageId, path);
  for (const key of requiredQuestions(stageId, clean)) {
    if (!clean[key]) return key;
  }
  return null;
};

/** المسار النهائي المحفوظ (أو null لو لسه فيه سؤال ناقص) */
export const finalizePath = (stageId: string | undefined, path: PathDraft): AcademicPath | null => {
  if (firstMissingQuestion(stageId, path)) return null;
  const clean = sanitizePath(stageId, path);
  const out: AcademicPath = {
    languageTrack: clean.languageTrack as LanguageTrack,
    system: clean.system as EducationSystem
  };
  if (clean.studyLanguage) out.studyLanguage = clean.studyLanguage as StudyLanguage;
  if (clean.generalStream) out.generalStream = clean.generalStream as GeneralStream;
  if (clean.bacTrack) out.bacTrack = clean.bacTrack as BacTrack;
  if (clean.bacSpecialization) out.bacSpecialization = clean.bacSpecialization;
  if (clean.secondLanguage) out.secondLanguage = clean.secondLanguage;
  if (clean.fiqhMadhhab) out.fiqhMadhhab = clean.fiqhMadhhab;
  if (clean.religiousEducation) out.religiousEducation = clean.religiousEducation as ReligiousEducation;
  return out;
};

export const QUESTION_ERRORS: Record<PathQuestion, { ar: string; en: string }> = {
  languageTrack: { ar: 'اختار لغتك: لغات ولا عربي.', en: 'Choose Languages or Arabic.' },
  studyLanguage: {
    ar: 'اختار لغة دراستك: إنجليزي ولا فرنساوي.',
    en: 'Choose your study language: English or French.'
  },
  system: { ar: 'اختار النظام الدراسي.', en: 'Choose your education system.' },
  fiqhMadhhab: { ar: 'اختار مذهب الفقه: حنفي، شافعي أو مالكي.', en: 'Choose your Fiqh school: Hanafi, Shafi\'i or Maliki.' },
  generalStream: { ar: 'اختار شعبتك في العام.', en: 'Choose your general stream.' },
  bacTrack: {
    ar: 'اختار مسار البكالوريا: طب وعلوم حياة، هندسة وعلوم حاسب، أعمال أو آداب.',
    en: 'Choose your Baccalaureate track.'
  },
  bacSpecialization: { ar: 'اختار مادة التخصص داخل المسار.', en: 'Choose your specialization subject.' },
  secondLanguage: {
    ar: 'اختار لغتك التانية: فرنسي، ألماني، إيطالي، إسباني، صيني أو إنجليزي.',
    en: 'Choose your second language.'
  }
};
