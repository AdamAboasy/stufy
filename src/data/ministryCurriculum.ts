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
import { isNonLessonTitle, nonLessonRowIndices } from './ministry/nonLessons.ts';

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

/**
 * مفتاح الكتاب في فهرس الوزارة + الكتاب نفسه. المفتاح بيتنقل مع الكتاب لأن
 * سجل «الدروس اللي مش دروس» (ministry/nonLessons) مفتاحه هو نفسه.
 */
export const findMinistryBookEntry = (
  system: 'g' | 'b',
  stageId: string,
  ministryId: string,
  path: Partial<AcademicPath>
): { key: string; book: MinistryBookData } | undefined => {
  for (const v of variantsFor(ministryId, path)) {
    const key = `${system}|${stageId}|${ministryId}|${v}`;
    const hit = MINISTRY_TERM1[key];
    if (hit) return { key, book: hit };
  }
  return undefined;
};

export const findMinistryBook = (
  system: 'g' | 'b',
  stageId: string,
  ministryId: string,
  path: Partial<AcademicPath>
): MinistryBookData | undefined => findMinistryBookEntry(system, stageId, ministryId, path)?.book;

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

/**
 * باب واحد من فهرس الكتاب → باب في المنهج.
 *
 * الصفوف المسجّلة «مش درس» (فهرس، صفحة أهداف، جدول متابعة، نموذج إجابة، فاصل
 * وحدة، مراجع) بتتشال من قايمة دروس الباب ومن عدده — عشان الخطة والواجهة
 * يعدّوا الدروس الحقيقية بس. الصفوف نفسها بتفضل في فهرس الوزارة وفي البنوك
 * وعداداتها؛ ده فلتر عرض وتخطيط، مش حذف بيانات.
 *
 * `rowOffset` = ترتيب أول صف في الباب وسط صفوف الكتاب كلها، لأن السجل بيسجّل
 * الصفوف بالترتيب المسطّح (أبواب الكتاب ورا بعض).
 */
const chapterFrom = (
  subjectId: string,
  stageId: string,
  c: MinistryBookData['chapters'][number],
  index: number,
  dropRows: ReadonlySet<number>,
  rowOffset: number,
  droppedByTitle: boolean,
  bookTitles: { ar: string; en: string },
  bookKey?: string
): { chapter: CurriculumChapter; rows: number } => {
  const lessonList = c.l
    .map(([title, page, pageTo], row) => ({ row, title, page, pageTo }))
    .filter(entry => !dropRows.has(rowOffset + entry.row))
    .map(({ title, page, pageTo }) => ({ title, ...(page ? { page } : {}), ...(pageTo && page && pageTo > page ? { pageTo } : {}) }));
  // باب مافيهوش صفوف خالص: الفهرس بيعرض وحدات بس، فالعدد تقديري — إلا لو
  // العنوان نفسه مسجّل إنه مش درس، ساعتها الباب بيتشال قبل ما نوصل هنا.
  const estimated = c.l.length === 0 && !droppedByTitle;
  // باب عنوانه هو نفسه عنوان صف مسجّل «مش درس» (زي «الأهداف العامة للكتاب»)
  // بيفضل فيه دروس حقيقية، فبياخد اسم الكتاب بدل عنوان الصفحة اللي اتشالت —
  // وإلا صفحة الأهداف تفضل ظاهرة كعنوان الباب فوق كل درس.
  const retitle = c.l.length > 0 && isNonLessonTitle(bookKey, c.t);
  return {
    chapter: {
      id: `${stageId}-${subjectId}-m${index + 1}`,
      titleAr: retitle ? bookTitles.ar : c.t,
      titleEn: retitle ? bookTitles.en : c.t,
      lessons: estimated ? estimateLessons(subjectId, c.t) : lessonList.length,
      lessonsEstimated: estimated || undefined,
      lessonList: estimated ? undefined : lessonList
    },
    rows: c.l.length
  };
};

export const subjectFromBook = (
  base: CurriculumSubject,
  stageId: string,
  book: MinistryBookData,
  bookKey?: string
): CurriculumSubject => {
  const dropRows = nonLessonRowIndices(bookKey);
  const noRows = new Set<number>();
  const build = (dropNonLessons: boolean): CurriculumChapter[] => {
    let rowOffset = 0;
    const chapters: CurriculumChapter[] = [];
    book.chapters.forEach((c, i) => {
      // الكتب اللي فهرسها جاي أبواب من غير صفوف: الصف المسجّل «مش درس» بيظهر
      // كباب بعنوانه، فبيتشال بالعنوان
      const droppedByTitle = dropNonLessons && c.l.length === 0 && isNonLessonTitle(bookKey, c.t);
      const { chapter, rows } = chapterFrom(
        base.id,
        stageId,
        c,
        i,
        dropNonLessons ? dropRows : noRows,
        rowOffset,
        droppedByTitle,
        { ar: base.nameAr, en: base.name },
        bookKey
      );
      rowOffset += rows;
      if (droppedByTitle) return;
      // باب كل صفوفه مسجّلة «مش درس» مالوش لازمة في قايمة الطالب
      if (dropNonLessons && rows > 0 && chapter.lessons === 0) return;
      chapters.push(chapter);
    });
    return chapters;
  };
  const filtered = build(true);
  // كتاب كل صفوفه مسجّلة «مش درس» (زي كتب البكالوريا اللي فهرسها فاضي): مينفعش
  // المادة تختفي من الخطة، فبنرجع لصفوف الكتاب زي ما هي بدل ما نسيبها من غير أبواب.
  const chapters = filtered.length > 0 || book.chapters.length === 0 ? filtered : build(false);
  return { ...base, verified: true, bookSource: book.src, chapters };
};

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
  const entry = findMinistryBookEntry(path.system === 'baccalaureate' ? 'b' : 'g', stageId, id, path);
  return entry ? subjectFromBook(subject, stageId, entry.book, entry.key) : subject;
};

/** العلوم المتكاملة (أولى ثانوي): بتحل محل فيزياء/كيمياء/أحياء */
export const integratedScience = (stageId: string, path: Partial<AcademicPath>): CurriculumSubject | null => {
  const entry = findMinistryBookEntry('g', stageId, 'integrated-science', path);
  if (!entry) return null;
  return subjectFromBook(
    { id: 'integrated-science', name: 'Integrated Science', nameAr: 'العلوم المتكاملة', minutesPerLesson: 45, chapters: [] },
    stageId,
    entry.book,
    entry.key
  );
};

/** كتاب اللغة التانية (لو الوزارة نشرته للمرحلة دي) */
export const secondLanguageBook = (
  stageId: string,
  code: string,
  path: Partial<AcademicPath>
): { key: string; book: MinistryBookData } | undefined => {
  const key =
    (path.system === 'baccalaureate' && MINISTRY_TERM1[`b|${stageId}|second-${code}|any`]
      ? `b|${stageId}|second-${code}|any`
      : null) || (MINISTRY_TERM1[`g|${stageId}|second-${code}|any`] ? `g|${stageId}|second-${code}|any` : null);
  return key ? { key, book: MINISTRY_TERM1[key] } : undefined;
};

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
    const key = `${prefix}${bookId}|any`;
    const book = MINISTRY_TERM1[key];
    return book ? subjectFromBook({ id, name, nameAr, minutesPerLesson: 45, chapters: [] }, stageId, book, key) : null;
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
    const entry =
      findMinistryBookEntry(sys, stageId, x.id, path) ||
      (sys === 'b' ? findMinistryBookEntry('g', stageId, x.id, path) : undefined);
    if (!entry) continue;
    const sub = subjectFromBook(
      { id: x.id, name: x.name, nameAr: x.nameAr, minutesPerLesson: x.minutes ?? 40, chapters: [] },
      stageId,
      entry.book,
      entry.key
    );
    out.push(x.optional ? { ...sub, optionalByDefault: true } : sub);
  }
  return out;
};
