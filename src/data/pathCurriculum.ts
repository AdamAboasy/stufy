/**
 * المنهج حسب مسار الطالب (عام/أزهر/بكالوريا • لغات/عربي • لغة تانية)
 * =================================================================
 * - قوائم المواد لتانية وتالتة ثانوي (عام) مأخوذة من خطة الثانوية العامة
 *   المنشورة (اليوم السابع، أغسطس 2024: المواد المحسوبة وغير المحسوبة).
 * - مواد البكالوريا من «اليوم السابع» 2/8/2026: السنة الأولى (مواد عامة: عربي +
 *   تاريخ مصر + لغة أجنبية أولى، + مادة التخصص بالاختيار) والسنة التانية
 *   (مواد المسار المتقدمة).
 * - عناوين الأبواب تقديرية إلا فيزياء تالتة ثانوي (من ملف «مخرجات التعلم» على
 *   موقع الوزارة، 2021/2022) — وكل مادة معلّمة بـ `verified`.
 * - لو الطالب «لغات»: المواد العلمية بتتكتب بالإنجليزي.
 *
 * Pure module — unit-tested with node --test.
 */
import type { AcademicPath } from '../types/index.ts';
import {
  STAGE_CURRICULUM,
  minutesPerLessonFor,
  type CurriculumChapter,
  type CurriculumSubject,
  type StageCurriculum
} from './curriculum.ts';
import { addExtraSubjects, applyAzhar, applyMinistry, integratedScience, secondLanguageBook, subjectFromBook } from './ministryCurriculum.ts';

/** مواد بتتدرّس بالإنجليزي في مدارس اللغات */
export const ENGLISH_MEDIUM_SUBJECTS = new Set([
  'math', 'science', 'physics', 'chemistry', 'biology', 'geology',
  'programming', 'accounting', 'business-admin', 'economics', 'integrated-science'
]);

const SECOND_LANG_NAMES: Record<string, { ar: string; en: string }> = {
  french: { ar: 'اللغة الفرنسية', en: 'French' },
  german: { ar: 'اللغة الألمانية', en: 'German' },
  italian: { ar: 'اللغة الإيطالية', en: 'Italian' },
  spanish: { ar: 'اللغة الإسبانية', en: 'Spanish' },
  chinese: { ar: 'اللغة الصينية', en: 'Chinese' },
  english: { ar: 'اللغة الإنجليزية (لغة ثانية)', en: 'English (second language)' }
};

type Ch = [titleAr: string, titleEn: string, lessons: number];

const subject = (
  id: string,
  name: string,
  nameAr: string,
  chapters: Ch[],
  verified = false,
  idSuffix = ''
): CurriculumSubject => ({
  id,
  name,
  nameAr,
  minutesPerLesson: minutesPerLessonFor(id),
  verified,
  chapters: chapters.map(([titleAr, titleEn, lessons], i) => ({
    id: `${id}${idSuffix}-ch-${i + 1}`,
    titleAr,
    titleEn,
    lessons
  }))
});

/* ------------------------- مكتبة المواد (ثانوي) ------------------------- */
const LIB: Record<string, () => CurriculumSubject> = {
  arabic: () =>
    subject('arabic', 'Arabic', 'اللغة العربية', [
      ['النصوص الأدبية', 'Literary Texts', 8],
      ['القصة', 'The Story', 5],
      ['النحو', 'Grammar', 8],
      ['البلاغة', 'Rhetoric', 6],
      ['التعبير', 'Composition', 4]
    ]),
  english: () =>
    subject('english', 'English', 'اللغة الإنجليزية', [
      ['Units 1–3', 'Units 1–3', 9],
      ['Units 4–6', 'Units 4–6', 9],
      ['Grammar', 'Grammar', 5],
      ['Writing', 'Writing', 4],
      ['Novel', 'Novel', 5]
    ]),
  'physics-sec3': () =>
    subject(
      'physics',
      'Physics',
      'الفيزياء',
      [
        ['التيار الكهربي وقانونا أوم وكيرشوف', 'Electric current, Ohm and Kirchhoff laws', 6],
        ['التأثير المغناطيسي للتيار وأجهزة القياس', 'Magnetic effect of current & instruments', 6],
        ['الحث الكهرومغناطيسي', 'Electromagnetic induction', 5],
        ['دوائر التيار المتردد', 'AC circuits', 5],
        ['ازدواجية الموجة والجسيم', 'Wave–particle duality', 4],
        ['الأطياف الذرية', 'Atomic spectra', 4],
        ['الليزر', 'Laser', 3],
        ['الإلكترونيات الحديثة', 'Modern electronics', 4]
      ],
      true
    ),
  'physics-sec2': () =>
    subject('physics', 'Physics', 'الفيزياء', [
      ['الحركة والقوى', 'Motion & forces', 7],
      ['الشغل والطاقة والقدرة', 'Work, energy & power', 5],
      ['خواص المادة', 'Properties of matter', 6],
      ['الحرارة', 'Heat', 6],
      ['الموجات والضوء', 'Waves & light', 6]
    ]),
  'chemistry-sec3': () =>
    subject('chemistry', 'Chemistry', 'الكيمياء', [
      ['الاتزان الكيميائي', 'Chemical equilibrium', 7],
      ['الأحماض والقواعد والمحاليل', 'Acids, bases & solutions', 7],
      ['الكيمياء الكهربية', 'Electrochemistry', 6],
      ['الهيدروكربونات', 'Hydrocarbons', 7],
      ['مشتقات الهيدروكربونات', 'Hydrocarbon derivatives', 7],
      ['الكيمياء التحليلية', 'Analytical chemistry', 4]
    ]),
  'chemistry-sec2': () =>
    subject('chemistry', 'Chemistry', 'الكيمياء', [
      ['الجدول الدوري', 'Periodic table', 6],
      ['الروابط الكيميائية', 'Chemical bonds', 6],
      ['الحسابات الكيميائية (المول)', 'Stoichiometry (mole)', 7],
      ['الغازات والمحاليل', 'Gases & solutions', 6],
      ['الكيمياء الحرارية', 'Thermochemistry', 5]
    ]),
  'biology-sec3': () =>
    subject('biology', 'Biology', 'الأحياء', [
      ['التنسيق الهرموني والعصبي', 'Hormonal & nervous coordination', 7],
      ['الجهاز المناعي', 'Immune system', 5],
      ['الوراثة', 'Genetics', 7],
      ['DNA والهندسة الوراثية', 'DNA & genetic engineering', 6],
      ['التكاثر', 'Reproduction', 6]
    ]),
  'biology-sec2': () =>
    subject('biology', 'Biology', 'الأحياء', [
      ['التغذية والهضم', 'Nutrition & digestion', 6],
      ['التنفس والنقل', 'Respiration & transport', 7],
      ['الإخراج', 'Excretion', 4],
      ['الدعامة والحركة', 'Support & movement', 5],
      ['الخلية وتنفسها', 'The cell & cellular respiration', 5]
    ]),
  geology: () =>
    subject('geology', 'Geology & Environmental Science', 'الجيولوجيا وعلوم البيئة', [
      ['المعادن', 'Minerals', 4],
      ['الصخور', 'Rocks', 5],
      ['الجيولوجيا التاريخية', 'Historical geology', 5],
      ['علوم البيئة', 'Environmental science', 4]
    ]),
  'math-pure': () =>
    subject('math', 'Pure Mathematics', 'الرياضيات البحتة', [
      ['التفاضل', 'Differentiation', 10],
      ['التكامل', 'Integration', 8],
      ['الجبر', 'Algebra', 8],
      ['الهندسة الفراغية', 'Solid geometry', 6]
    ]),
  'math-sec2': () =>
    subject('math', 'Mathematics', 'الرياضيات', [
      ['الجبر', 'Algebra', 8],
      ['حساب المثلثات', 'Trigonometry', 6],
      ['الهندسة التحليلية', 'Coordinate geometry', 6],
      ['التفاضل (مقدمة)', 'Intro to calculus', 5]
    ]),
  history: () =>
    subject('history', 'History', 'التاريخ', [
      ['مصر الحديثة والمعاصرة', 'Modern & contemporary Egypt', 8],
      ['العالم الحديث', 'The modern world', 7],
      ['القضايا المعاصرة', 'Contemporary issues', 5]
    ]),
  'egypt-history': () =>
    subject('history', 'Egyptian History', 'تاريخ مصر', [
      ['مصر القديمة', 'Ancient Egypt', 5],
      ['مصر الإسلامية', 'Islamic Egypt', 5],
      ['مصر الحديثة', 'Modern Egypt', 6]
    ]),
  geography: () =>
    subject('geography', 'Geography', 'الجغرافيا', [
      ['الخرائط والمعلومات الجغرافية', 'Maps & geographic information', 5],
      ['جغرافية مصر والوطن العربي', 'Egypt & the Arab world', 8],
      ['جغرافية العالم', 'World geography', 7]
    ]),
  psychology: () =>
    subject('psychology', 'Psychology', 'علم النفس', [
      ['مدخل لعلم النفس', 'Introduction', 4],
      ['التعلم والذاكرة', 'Learning & memory', 5],
      ['الشخصية والدوافع', 'Personality & motivation', 5]
    ]),
  statistics: () =>
    subject('statistics', 'Statistics', 'الإحصاء', [
      ['الإحصاء الوصفي', 'Descriptive statistics', 6],
      ['الاحتمالات', 'Probability', 6],
      ['الارتباط والانحدار', 'Correlation & regression', 5]
    ]),
  programming: () =>
    subject('programming', 'Programming', 'البرمجة', [
      ['أساسيات البرمجة', 'Programming fundamentals', 8],
      ['الهياكل والتحكم', 'Control structures & data', 8],
      ['تطبيقات ومشاريع', 'Applications & projects', 6]
    ]),
  accounting: () =>
    subject('accounting', 'Accounting', 'المحاسبة', [
      ['المعادلة المحاسبية والقيود', 'Accounting equation & entries', 7],
      ['دفاتر الأستاذ والميزان', 'Ledgers & trial balance', 7],
      ['القوائم المالية', 'Financial statements', 6]
    ]),
  'business-admin': () =>
    subject('business-admin', 'Business Administration', 'إدارة الأعمال', [
      ['مبادئ الإدارة', 'Principles of management', 6],
      ['التسويق والتمويل', 'Marketing & finance', 7],
      ['ريادة الأعمال', 'Entrepreneurship', 5]
    ]),
  economics: () =>
    subject('economics', 'Economics (advanced)', 'الاقتصاد (مستوى متقدم)', [
      ['الاقتصاد الجزئي', 'Microeconomics', 8],
      ['الاقتصاد الكلي', 'Macroeconomics', 8],
      ['التجارة والنمو', 'Trade & growth', 5]
    ])
};

const get = (key: string): CurriculumSubject => {
  const make = LIB[key];
  if (!make) throw new Error(`unknown subject ${key}`);
  return make();
};

/** مادة اللغة التانية (للجميع في المراحل المدرسية) */
export const secondLanguageSubject = (code: string, heavy = false): CurriculumSubject => {
  const names = SECOND_LANG_NAMES[code] || { ar: 'اللغة الثانية', en: 'Second language' };
  const mult = heavy ? 2 : 1;
  return subject('second-language', names.en, names.ar, [
    ['القواعد والمفردات', 'Grammar & vocabulary', 5 * mult],
    ['القراءة والمحادثة', 'Reading & speaking', 4 * mult],
    ['الكتابة والمراجعة', 'Writing & review', 3 * mult]
  ]);
};

/** إجبارياً: المواد بتتحدد من (المرحلة + المسار) */
const secondarySubjectKeys = (stageId: string, path: Partial<AcademicPath>): string[] | null => {
  const sec3 = stageId === 'sec-3';
  if (path.system === 'baccalaureate') {
    const track = path.bacTrack;
    const spec = path.bacSpecialization;
    if (!track) return null;
    if (!sec3) {
      // السنة الأولى: مواد عامة + مادة التخصص بالاختيار
      const specKey: Record<string, string> = {
        math: 'math-sec2', physics: 'physics-sec2', chemistry: 'chemistry-sec2',
        programming: 'programming', 'business-admin': 'business-admin',
        accounting: 'accounting', psychology: 'psychology'
      };
      const keys = ['arabic', 'egypt-history', 'english'];
      if (spec && specKey[spec]) keys.push(specKey[spec]);
      return keys;
    }
    const year2: Record<string, string[]> = {
      'medicine-life': ['biology-sec3', 'chemistry-sec3'],
      'engineering-computer': ['math-pure', 'physics-sec3'],
      business: ['economics', 'math-sec2'],
      literature: ['geography', 'statistics']
    };
    return ['arabic', 'english', ...(year2[track] || [])];
  }
  if (path.system === 'general') {
    const stream = path.generalStream;
    if (!stream) return null;
    if (!sec3) {
      return stream === 'science'
        ? ['arabic', 'english', 'math-sec2', 'biology-sec2', 'chemistry-sec2', 'physics-sec2']
        : ['arabic', 'english', 'history', 'geography', 'psychology', 'math-sec2'];
    }
    if (stream === 'science') return ['arabic', 'english', 'biology-sec3', 'chemistry-sec3', 'physics-sec3', 'geology'];
    if (stream === 'science-math') return ['arabic', 'english', 'math-pure', 'chemistry-sec3', 'physics-sec3'];
    return ['arabic', 'english', 'history', 'geography', 'statistics', 'psychology'];
  }
  return null;
};

/** تعريب/تغيير اللغة: مواد اللغات العلمية بالإنجليزي */
const localizeForLanguages = (s: CurriculumSubject): CurriculumSubject => {
  if (!ENGLISH_MEDIUM_SUBJECTS.has(s.id)) return s;
  return {
    ...s,
    nameAr: s.name,
    chapters: s.chapters.map(c => ({ ...c, titleAr: c.titleEn }))
  };
};

export interface PathCurriculumInput {
  stageId?: string;
  path?: Partial<AcademicPath> | null;
}

/**
 * المنهج الكامل للطالب بحسب مرحلته ومساره.
 * بيرجّع null لو المرحلة مش معروفة.
 */
export const buildPathCurriculum = ({ stageId, path }: PathCurriculumInput): StageCurriculum | null => {
  if (!stageId) return null;
  const base = STAGE_CURRICULUM[stageId];
  if (!base) return null;
  const p = path || {};
  const school = stageId !== 'university';

  let subjects: CurriculumSubject[];
  const keys = stageId === 'sec-2' || stageId === 'sec-3' ? secondarySubjectKeys(stageId, p) : null;
  if (keys) {
    subjects = keys.map(get);
  } else {
    subjects = base.subjects.map(s => ({ ...s, chapters: s.chapters.map(c => ({ ...c })) }));
  }

  // فهارس كتب الوزارة (الترم الأول 2026/27) بتحل محل التقدير لو متوفرة
  if (p.system !== 'azhar') {
    if (stageId === 'sec-1') {
      const sci = integratedScience(stageId, p);
      if (sci) {
        subjects = subjects.filter(s => !['physics', 'chemistry', 'biology'].includes(s.id));
        subjects.push(sci);
      }
    }
    subjects = addExtraSubjects(subjects.map(s => applyMinistry(s, stageId, p)), stageId, p);
  } else {
    subjects = applyAzhar(subjects, stageId, p);
  }

  // اللغة التانية: لكل طالب مدرسة. لو تخصصه «لغة تانية» (بكالوريا آداب) بتبقى مادة تخصص بوزن أكبر.
  if (school && p.secondLanguage) {
    const sl = secondLanguageSubject(p.secondLanguage, p.bacSpecialization === 'second-language');
    const slBook = p.system === 'azhar' ? undefined : secondLanguageBook(stageId, p.secondLanguage, p);
    subjects.push(slBook ? subjectFromBook(sl, stageId, slBook.book, slBook.key) : sl);
  }

  if (p.languageTrack === 'languages') subjects = subjects.map(localizeForLanguages);

  const note =
    subjects.some(s => s.verified)
      ? {
          sourceNoteAr:
            'قوائم المواد من الخطة المنشورة. الأبواب المكتوب جنبها «من فهرس كتاب الوزارة» ماخوذة من كتاب الوزارة نفسه، واللي مكتوب عليها «تقديري» فهرس كتابها مش منشور للترم ده.',
          sourceNoteEn:
            'Subject lists follow the published plan. Topics marked "from the ministry book index" come from the ministry book itself; "estimated" means that book index is not published for this term.'
        }
      : { sourceNoteAr: base.sourceNoteAr, sourceNoteEn: base.sourceNoteEn };

  return { ...base, subjects, ...note };
};
