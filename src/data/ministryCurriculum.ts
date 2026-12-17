/**
 * ربط فهارس كتب الوزارة (الترم الأول 2026/27) بمنهج التطبيق.
 * البيانات في ministry/term1-2026-27.ts (مولَّدة من ملف xlsx بالسكريبت scripts/build-ministry-curriculum.py).
 * Pure module — unit-tested with node --test.
 */
import type { AcademicPath } from '../types/index.ts';
import { RELIGIOUS_EDUCATION_SUBJECT } from './academicPath.ts';
import type { CurriculumChapter, CurriculumSubject } from './curriculum.ts';
import { estimateLessons } from './curriculum.ts';
import { MINISTRY_TERM1, type MinistryBookData } from './ministry/term1-2026-27.ts';

type Variant = 'ar' | 'en' | 'fr' | 'any';

/** مواد لغة تدريسها واحدة للكل (مش بتتفرّق بين عربي ولغات) */
const SHARED_LANGUAGE = new Set([
  'religion-islamic', 'religion-christian', 'media', 'theatre', 'library', 'industry-skills', 'agri-skills', 'philosophy',
  'arabic', 'english', 'social', 'history', 'geography', 'psychology',
  'second-english', 'second-french', 'second-german', 'second-italian', 'second-spanish', 'second-chinese'
]);

/** أسماء مواد البكالوريا في التطبيق → اسم المادة في مفاتيح الوزارة */
const BAC_SUBJECT_TO_MINISTRY: Record<string, string> = {
  'math-sec2': 'math', 'math-sec3': 'math', 'math-pure': 'math', 'math-general': 'math',
  'physics-sec2': 'physics', 'physics-sec3': 'physics',
  'chemistry-sec2': 'chemistry', 'chemistry-sec3': 'chemistry',
  'biology-sec2': 'biology', 'biology-sec3': 'biology',
  'egypt-history': 'history'
};

const variantsFor = (ministryId: string, path: Partial<AcademicPath>): Variant[] => {
  if (SHARED_LANGUAGE.has(ministryId)) return ['any', 'ar', 'en'];
  return path.languageTrack === 'languages' ? ['en', 'fr', 'ar'] : ['ar', 'any'];
};

export const findMinistryBook = (
  system: 'g' | 'b',
  stageId: string,
  ministryId: string,
  path: Partial<AcademicPath>
): MinistryBookData | undefined => {
  for (const v of variantsFor(ministryId, path)) {
    const hit = MINISTRY_TERM1[`${system}|${stageId}|${ministryId}|${v}`];
    if (hit) return hit;
  }
  return undefined;
};

/** id المادة في التطبيق → id الكتاب في ملف الوزارة (حسب المرحلة والمسار) */
export const ministryIdFor = (
  stageId: string,
  subjectId: string,
  path: Partial<AcademicPath>
): string | null => {
  const bac = path.system === 'baccalaureate';
  if (path.system === 'azhar') return null;

  // مواد البكالوريا بتيجي بأسماء مركّبة (math-sec2، chemistry-sec3، egypt-history)،
  // ومفاتيح الوزارة ليها أسماء أساسية، فبنوحّدها قبل البحث.
  const base = BAC_SUBJECT_TO_MINISTRY[subjectId] || subjectId;

  if (base === 'math') {
    if (bac) return 'math';
    if (stageId === 'sec-2') return path.generalStream === 'science' ? 'math-pure' : 'math-general';
    if (stageId === 'sec-3') return 'math-pure';
    return 'math';
  }
  const direct = new Set([
    'arabic', 'english', 'social', 'science', 'physics', 'chemistry', 'biology', 'history', 'geography',
    'psychology', 'statistics', 'programming', 'business-admin', 'accounting'
  ]);
  return direct.has(base) ? base : null;
};

const chapterFrom = (subjectId: string, stageId: string, c: MinistryBookData['chapters'][number], index: number): CurriculumChapter => {
  const lessonList = c.l.map(([title, page, pageTo]) => ({ title, ...(page ? { page } : {}), ...(pageTo && page && pageTo > page ? { pageTo } : {}) }));
  const estimated = lessonList.length === 0;
  return {
    id: `${stageId}-${subjectId}-m${index + 1}`,
    titleAr: c.t,
    titleEn: c.t,
    lessons: estimated ? estimateLessons(subjectId, c.t) : lessonList.length,
    lessonsEstimated: estimated || undefined,
    lessonList: estimated ? undefined : lessonList
  };
};

export const subjectFromBook = (base: CurriculumSubject, stageId: string, book: MinistryBookData): CurriculumSubject => ({
  ...base,
  verified: true,
  bookSource: book.src,
  chapters: book.chapters.map((c, i) => chapterFrom(base.id, stageId, c, i))
});

/** لو فيه كتاب للوزارة للمادة دي بنستبدل أبوابها بفهرس الكتاب الحقيقي */
export const applyMinistry = (
  subject: CurriculumSubject,
  stageId: string,
  path: Partial<AcademicPath>
): CurriculumSubject => {
  const id = ministryIdFor(stageId, subject.id, path);
  if (!id) return subject;
  // البكالوريا مالهاش رجوع لكتب «عام»: منهجها مختلف، ولو مفيش كتاب بكالوريا
  // للمرحلة دي بنسيب الأبواب تقديرية ومعلّمة للطالب بدل ما ندّيله منهج مش منه.
  const book = findMinistryBook(path.system === 'baccalaureate' ? 'b' : 'g', stageId, id, path);
  return book ? subjectFromBook(subject, stageId, book) : subject;
};

/** العلوم المتكاملة (أولى ثانوي): بتحل محل فيزياء/كيمياء/أحياء */
export const integratedScience = (stageId: string, path: Partial<AcademicPath>): CurriculumSubject | null => {
  const book = findMinistryBook('g', stageId, 'integrated-science', path);
  if (!book) return null;
  return subjectFromBook(
    { id: 'integrated-science', name: 'Integrated Science', nameAr: 'العلوم المتكاملة', minutesPerLesson: 45, chapters: [] },
    stageId,
    book
  );
};

/** كتاب اللغة التانية (لو الوزارة نشرته للمرحلة دي) */
export const secondLanguageBook = (
  stageId: string,
  code: string,
  path: Partial<AcademicPath>
): MinistryBookData | undefined =>
  (path.system === 'baccalaureate' ? MINISTRY_TERM1[`b|${stageId}|second-${code}|any`] : undefined) ||
  MINISTRY_TERM1[`g|${stageId}|second-${code}|any`];

/** مواد الأزهر (كتب الوزارة/الأزهر) — الاسم بالعربي والإنجليزي */
export const AZHAR_SUBJECT_NAMES: Record<string, { ar: string; en: string }> = {
  arabic: { ar: 'اللغة العربية', en: 'Arabic' },
  'usul-din': { ar: 'أصول الدين', en: 'Usul al-Din' },
  tawhid: { ar: 'التوحيد', en: 'Tawhid' },
  tafsir: { ar: 'التفسير', en: 'Tafsir' },
  hadith: { ar: 'الحديث', en: 'Hadith' },
  'tawhid-tafsir': { ar: 'التوحيد والتفسير', en: 'Tawhid & Tafsir' },
  'hadith-sira': { ar: 'الحديث والسيرة', en: 'Hadith & Sira' },
  'islamic-culture': { ar: 'الثقافة الإسلامية', en: 'Islamic Culture' },
  fiqh: { ar: 'الفقه', en: 'Fiqh' },
  balagha: { ar: 'البلاغة', en: 'Balagha' },
  sarf: { ar: 'الصرف', en: 'Sarf' },
  nahw: { ar: 'النحو', en: 'Nahw' },
  mantiq: { ar: 'المنطق', en: 'Logic' },
  'tarikh-adab': { ar: 'تاريخ الأدب', en: 'History of Literature' },
  mutalaa: { ar: 'المطالعة والإنشاء', en: 'Reading & Composition' },
  arud: { ar: 'العروض والقافية', en: 'Arud & Qafiya' },
  mirath: { ar: 'الميراث', en: 'Mirath' },
  firaq: { ar: 'الفرق', en: 'Islamic Sects' }
};

const MADHHAB_AR: Record<string, string> = { hanafi: 'حنفي', shafii: 'شافعي', maliki: 'مالكي' };

/**
 * الأزهر: مواد الأزهر (دين/لغة عربية) بكتبها الحقيقية، والمواد المدنية (رياضيات/علوم/إنجليزي…) بتفضل زي ما هي.
 * - إعدادي: العربي بيتبدل بكتاب الأزهر.
 * - ثانوي: العربي العام بيتبدل بعلوم اللغة (بلاغة/نحو/صرف…).
 * - الفقه: بالمذهب اللي الطالب اختاره (من غير مذهب مبنضيفش الفقه).
 */
export const applyAzhar = (subjects: CurriculumSubject[], stageId: string, path: Partial<AcademicPath>): CurriculumSubject[] => {
  const prefix = `a|${stageId}|`;
  const ids = Object.keys(MINISTRY_TERM1)
    .filter(k => k.startsWith(prefix))
    .map(k => k.split('|')[2]);
  if (ids.length === 0) return subjects;
  let out = subjects.slice();
  const hasArabicSciences = ids.some(i => ['balagha', 'nahw', 'sarf', 'mutalaa', 'tarikh-adab'].includes(i));
  const make = (id: string, bookId: string, nameAr: string, name: string): CurriculumSubject | null => {
    const book = MINISTRY_TERM1[`${prefix}${bookId}|any`];
    return book ? subjectFromBook({ id, name, nameAr, minutesPerLesson: 45, chapters: [] }, stageId, book) : null;
  };
  const arabic = ids.includes('arabic') ? make('arabic', 'arabic', 'اللغة العربية', 'Arabic') : null;
  if (arabic) out = out.map(s => (s.id === 'arabic' ? arabic : s));
  else if (hasArabicSciences) out = out.filter(s => s.id !== 'arabic');

  for (const id of ids) {
    if (id === 'arabic' || id.startsWith('fiqh-')) continue;
    const n = AZHAR_SUBJECT_NAMES[id];
    const sub = n && make(id, id, n.ar, n.en);
    if (sub) out.push(sub);
  }
  const m = path.fiqhMadhhab;
  if (m) {
    const fiqh = make('fiqh', `fiqh-${m}`, `الفقه ${MADHHAB_AR[m]}`, `Fiqh (${m})`);
    if (fiqh) out.push(fiqh);
  }
  return out;
};

/**
 * مواد إضافية من فهرس الوزارة (دين، حاسب، أنشطة…). بتتضاف لو الوزارة نشرت كتاب لها في المرحلة دي.
 * optional=true: بتظهر في اختيار المواد لكن مش مفعّلة تلقائياً.
 */
export const EXTRA_SUBJECTS: { id: string; nameAr: string; name: string; optional: boolean; minutes?: number }[] = [
  { id: 'arabic-grammar', nameAr: 'القواعد الأساسية للنحو والصرف', name: 'Arabic Grammar', optional: false },
  { id: 'philosophy', nameAr: 'الفلسفة والمنطق', name: 'Philosophy & Logic', optional: false },
  { id: 'citizenship', nameAr: 'المواطنة وحقوق الإنسان', name: 'Citizenship & Human Rights', optional: true },
  { id: 'national-ed', nameAr: 'التربية الوطنية', name: 'National Education', optional: true },
  { id: 'financial-literacy', nameAr: 'الثقافة المالية', name: 'Financial Literacy', optional: true },
  { id: 'ict', nameAr: 'الكمبيوتر وتكنولوجيا المعلومات', name: 'Computer & ICT', optional: true },
  { id: 'religion-islamic', nameAr: 'التربية الدينية الإسلامية', name: 'Islamic Religious Education', optional: true },
  { id: 'religion-christian', nameAr: 'التربية الدينية المسيحية', name: 'Christian Religious Education', optional: true },
  { id: 'media', nameAr: 'الإعلام التربوي', name: 'Educational Media', optional: true },
  { id: 'theatre', nameAr: 'التربية المسرحية', name: 'Theatre Education', optional: true },
  { id: 'library', nameAr: 'المكتبات ومهارات البحث', name: 'Libraries & Research Skills', optional: true },
  { id: 'industry-skills', nameAr: 'مهارات الصناعة وريادة الأعمال', name: 'Industrial Skills & Entrepreneurship', optional: true },
  { id: 'agri-skills', nameAr: 'مهارات الزراعة وريادة الأعمال', name: 'Agricultural Skills & Entrepreneurship', optional: true }
];

export const addExtraSubjects = (
  subjects: CurriculumSubject[],
  stageId: string,
  path: Partial<AcademicPath>
): CurriculumSubject[] => {
  if (path.system === 'azhar') return subjects;
  const sys = path.system === 'baccalaureate' ? 'b' : 'g';
  const out = subjects.slice();
  // التربية الدينية: الطالب بيشوف مادة اختياره بس (ولو مااختارش، الاتنين زي الأول)
  const pickedReligion = path.religiousEducation ? RELIGIOUS_EDUCATION_SUBJECT[path.religiousEducation] : null;
  for (const x of EXTRA_SUBJECTS) {
    if (pickedReligion && (x.id === 'religion-islamic' || x.id === 'religion-christian') && x.id !== pickedReligion) continue;
    if (out.some(s => s.id === x.id)) continue;
    const book =
      findMinistryBook(sys, stageId, x.id, path) ||
      (sys === 'b' ? findMinistryBook('g', stageId, x.id, path) : undefined);
    if (!book) continue;
    const sub = subjectFromBook(
      { id: x.id, name: x.name, nameAr: x.nameAr, minutesPerLesson: x.minutes ?? 40, chapters: [] },
      stageId,
      book
    );
    out.push(x.optional ? { ...sub, optionalByDefault: true } : sub);
  }
  return out;
};
