/**
 * خريطة الدرس وطريقة مذاكرته (الطبقة اللي فوق الشرح والأسئلة).
 * =============================================================
 * لكل درس حاجتين:
 *
 * 1. **خريطة**: الفكرة المركزية، والفروع الرئيسية، والنقط اللي تحت كل فرع،
 *    والروابط بين الفروع. الخريطة بتتحرر من نص الدرس نفسه، فبتوصف محتواه
 *    مش فهرسه: ممنوع يكون الفرع اسم باب، وممنوع النقطة تكون نصيحة عامة.
 * 2. **طريقة مذاكرة**: مسار مرتّب بالدقايق (اقرأ، احفظ، اتمرّن، راجع)،
 *    وكل خطوة مربوطة بفرع من الخريطة، ومعاها اللي الطلبة بتغلط فيه.
 *
 * الملف ده نقي (من غير React ومن غير Firebase) عشان:
 * - الشاشة تستخدمه في العرض (`studyRoute`، `mapPointCount`)،
 * - والسكربت `scripts/build-lesson-maps.ts` يستخدم نفس الفحوص قبل ما
 *   يبني `manifest.json`، يعني نفس البوابة اللي الاختبارات بتشغلها.
 *
 * الهدف من الفحوص مش الشكل وبس: بوابة بتقع لو الخريطة بقت فهرس كتاب، أو
 * طريقة المذاكرة بقت كلام عام، أو المسار مش بيغطي فروع الخريطة. عشان
 * لما الشغل يتوسّع لـ٤٩٠٠ درس، اللي يكتب محتوى ضعيف ما يقدرش يسلّمه.
 */

/** لغة محتوى الدرس: لغة الكتاب نفسه، مش لغة واجهة التطبيق */
export type LessonMapLang = 'ar' | 'fr' | 'de' | 'it' | 'en';

/** العلاقات المسموحة بين فرعين. قائمة مقفولة عشان الرابط يبقى معنى مش سهم */
export const MAP_RELATIONS = [
  'يؤدي إلى',
  'ينتج عنه',
  'يعتمد على',
  'شرط في',
  'يدخل في',
  'يفسّر',
  'يقارن بين',
  'يحدّ من'
] as const;
export type MapRelation = (typeof MAP_RELATIONS)[number];

/** نفس فكرة العلاقات المقفولة، بالإنجليزي للكتب الإنجليزية */
export const MAP_RELATIONS_EN = [
  'leads to',
  'explains',
  'feeds into',
  'depends on',
  'compares with',
  'requires',
  'produces',
  'limits'
] as const;

const relationsFor = (lang: LessonMapLang): readonly string[] =>
  lang === 'ar' ? MAP_RELATIONS : MAP_RELATIONS_EN;

export interface MapBranch {
  /** معرّف ثابت جوه الدرس: b1، b2… بتربط الخريطة بخطوات المذاكرة */
  id: string;
  /** عنوان الفرع: مصطلح من الدرس، مش جملة */
  title: string;
  /** النقط اللي تحت الفرع: حقائق وأجزاء من الدرس */
  points: string[];
}

export interface MapLink {
  from: string;
  to: string;
  relation: MapRelation;
}

export interface LessonMindMap {
  /** الفكرة المركزية في سطر واحد: الدرس بيعمل إيه أو بيقول إيه */
  center: string;
  branches: MapBranch[];
  links: MapLink[];
}

export interface StudyStep {
  minutes: number;
  /** أمر مباشر للطالب: بيبدأ بفعل */
  do: string;
  /** الفرع اللي الخطوة دي بتشتغل عليه */
  branch: string;
}

export interface StudyPitfall {
  /** الغلطة زي ما بتحصل فعلًا */
  wrong: string;
  /** اللي يعمله بدالها */
  right: string;
}

/**
 * اللي يتحفظ بالحرف: يا جملة عربية، يا اسم قانون وقانونه في حقلين.
 * القانون في حقل لوحده عشان يتعرض LTR؛ لو اتكتب مع الاسم في سطر عربي
 * الأقواس بتتقلب والقانون بيتقرأ بالمقلوب.
 */
export type MemorizeItem = { label: string; formula: string } | { text: string };

export interface LessonStudy {
  totalMinutes: number;
  steps: StudyStep[];
  /** اللي يتحفظ بالحرف: قوانين، تعريفات، رموز */
  memorize: MemorizeItem[];
  /** تمرين محدد على الدرس */
  practice: string[];
  pitfalls: StudyPitfall[];
}

export interface LessonMap {
  /** نفس معرّف البنك: `<bookKey>|<رقم الدرس>` */
  lessonId: string;
  index: number;
  /** عنوان الدرس زي فهرس الوزارة بالحرف */
  title: string;
  /** صفحة البداية والنهاية المطبوعة */
  pages: [number, number];
  mindMap: LessonMindMap;
  study: LessonStudy;
}

/**
 * مشكلة في الكتاب نفسه (مش في الخريطة): نطاق صفحات غلط في فهرس الوزارة،
 * درس ناقص نص، إلخ. بتتسجّل هنا عشان تفضل ظاهرة في تقرير البناء بدل ما
 * تتصلّح في صمت أو تتنسى.
 */
export interface BookIssue {
  code: 'page-range' | 'thin-text' | 'missing-text';
  /** الدرس اللي المشكلة فيه، لو المشكلة في درس بعينه */
  lessonId?: string;
  note: string;
}

export interface LessonMapBook {
  bookKey: string;
  bookTitleAr: string;
  lang: LessonMapLang;
  /** مشاكل معروفة في الكتاب، بتتطبع مع كل بناء */
  bookIssues?: BookIssue[];
  /** كلمات لاتينية مسموحة في الكتاب ده (مصطلحات المادة: HTML، VB، bit…) */
  latinAllow?: string[];
  /**
   * دروس الفهرس اللي اتسابت عن قصد، وليه. صفحات «الأسئلة التقويمية للوحدة»
   * مثلاً مش درس بيتشرح، فخريطة ليها تبقى حشو. الدرس المسيب لازم يبقى
   * مذكور هنا بسبب مكتوب، وإلا البوابة بتقع.
   */
  skipped?: Array<{ lessonId: string; reason: string }>;
  lessons: LessonMap[];
}

/* ============================================================
   الحدود: بوابات الجودة الرقمية
   ============================================================ */

export const LIMITS = {
  centerMin: 20,
  centerMax: 95,
  branchesMin: 3,
  branchesMax: 6,
  pointsMin: 2,
  pointsMax: 6,
  pointMin: 12,
  pointMax: 130,
  branchTitleMax: 40,
  linksMin: 2,
  stepsMin: 4,
  stepsMax: 7,
  totalMinutesMin: 20,
  totalMinutesMax: 120,
  memorizeMin: 2,
  memorizeMax: 6,
  practiceMin: 1,
  practiceMax: 3,
  pitfallsMin: 2,
  pitfallsMax: 4
} as const;

/** أفعال الأمر اللي بتفتح خطوة مذاكرة. مقفولة عشان الخطوة تبقى أمر للطالب */
const IMPERATIVE_STARTS = [
  'اقرأ', 'اقرا', 'احفظ', 'احسب', 'حل', 'احلل', 'راجع', 'افهم', 'ارسم', 'رتّب', 'رتب',
  'عوّض', 'عوض', 'طبّق', 'طبق', 'طلّع', 'طلع', 'شوف', 'سمّع', 'سمع', 'لخّص', 'لخص',
  'قسّم', 'قسم', 'اربط', 'جرّب', 'جرب', 'ذاكر', 'سجّل', 'سجل', 'علّم', 'علم', 'كرّر', 'كرر',
  'ابدأ', 'ابدا', 'كمّل', 'كمل', 'اختبر', 'قارن', 'اشرح', 'استخدم', 'استخرج', 'ادرس',
  'اضرب', 'افتكر', 'حطّ', 'حط', 'امسك', 'عدّ', 'عد', 'اكتب', 'فرّق', 'فرق', 'اتمرن',
  'اشتغل', 'حدّد', 'حدد', 'اسأل', 'ركّز', 'ركز', 'غطّي', 'غطي', 'اقطع', 'افصل', 'احدد',
  'صنّف', 'صنف', 'برهن', 'أثبت', 'اثبت', 'اذكر', 'استنتج', 'فسّر', 'فسر', 'مثّل', 'مثل',
  'أكمل', 'اكمل', 'وزّع', 'وزع', 'لاحظ', 'دوّن', 'دون', 'اختصر', 'أضف', 'اضف', 'اقسم',
  'اطرح', 'اجمع', 'اختار', 'اختر', 'حوّل', 'حول', 'اضبط',
  'اعمل', 'اطلع', 'خد', 'اتأكد', 'افتح', 'عدّل', 'صلّح', 'صحح', 'نفّذ', 'نفذ'
];

/** كلام بيحوّل الخطوة لتعليق بدل أمر. وجوده = الخطوة مش أمر */
const FILLER = [
  'في هذا الدرس', 'من المهم', 'بشكل عام', 'سوف', 'سوف تتعلم', 'يجب عليك', 'قم بـ',
  'باختصار', 'كما نرى', 'هذه الخريطة', 'نستنتج أن', 'من الجدير بالذكر', 'عليك أن'
];

/** حروف لاتينية مسموحة في كتاب عربي: رموز إحصائية وأسماء أدوات واردة في الكتاب */
const LATIN_ALLOWED = new Set([
  'r', 'n', 'x', 'y', 'z', 'p', 's', 'a', 'b', 'c', 'e', 'm', 'k',
  'spss', 'σ', 'μ', 'Σ', 'x̄', 'ȳ', 'pdf'
]);

export type MapIssueCode =
  | 'center-short'
  | 'center-long'
  | 'center-is-title'
  | 'branches-few'
  | 'branches-many'
  | 'branch-title-long'
  | 'branch-title-empty'
  | 'duplicate-branch-id'
  | 'points-few'
  | 'points-many'
  | 'point-short'
  | 'point-long'
  | 'links-few'
  | 'link-unknown-branch'
  | 'link-self'
  | 'link-relation'
  | 'link-duplicate'
  | 'steps-few'
  | 'steps-many'
  | 'step-branch-unknown'
  | 'step-not-imperative'
  | 'step-filler'
  | 'minutes-sum'
  | 'minutes-range'
  | 'branch-not-in-route'
  | 'memorize-few'
  | 'memorize-many'
  | 'practice-few'
  | 'practice-many'
  | 'pitfalls-few'
  | 'pitfalls-many'
  | 'pitfall-empty'
  | 'pitfall-same'
  | 'em-dash'
  | 'latin'
  | 'duplicate-lesson'
  | 'title-mismatch'
  | 'pages-mismatch'
  | 'missing-lesson'
  | 'extra-lesson'
  | 'lesson-id-shape';

export interface MapIssue {
  code: MapIssueCode;
  lessonId: string;
  detail: string;
}

const str = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const length = (value: string): number => [...value].length;

/** أول كلمة في الخطوة، من غير تشكيل ولا تطويل */
const firstWord = (text: string): string =>
  (text.replace(/[\u064B-\u0652\u0670\u0640]/g, '').trim().split(/[\s،.:؛!؟]+/u)[0] || '').toLowerCase();

const latinRuns = (text: string): string[] => (text.match(/[A-Za-z]+/g) || []).map(run => run.toLowerCase());

/** الفحوص النصية اللي بتنطبق على كل نص بيكتبه مؤلف الخريطة */
const textIssues = (
  lessonId: string,
  where: string,
  text: string,
  lang: LessonMapLang,
  extraLatin?: ReadonlySet<string>
): MapIssue[] => {
  const issues: MapIssue[] = [];
  if (text.includes('—') || text.includes('–')) {
    issues.push({ code: 'em-dash', lessonId, detail: `${where}: شرطة طويلة` });
  }
  if (lang === 'ar') {
    const bad = latinRuns(text).filter(run => !LATIN_ALLOWED.has(run) && !extraLatin?.has(run));
    if (bad.length > 0) {
      issues.push({ code: 'latin', lessonId, detail: `${where}: حروف لاتينية (${bad.join(', ')})` });
    }
  }
  return issues;
};

/**
 * فحص خريطة درس واحد. بيرجّع كل المشاكل، مش أول واحدة، عشان اللي بيصلّح
 * يشوف الشغل كله مرة واحدة.
 */
export const validateLessonMap = (
  map: LessonMap,
  lang: LessonMapLang = 'ar',
  extraLatin?: ReadonlySet<string>
): MapIssue[] => {
  const issues: MapIssue[] = [];
  const lessonId = str(map?.lessonId) || '(بدون معرّف)';
  const mindMap = map?.mindMap;
  const study = map?.study;
  const add = (code: MapIssueCode, detail: string) => issues.push({ code, lessonId, detail });

  const center = str(mindMap?.center);
  if (length(center) < LIMITS.centerMin) add('center-short', `الفكرة المركزية ${length(center)} حرف`);
  if (length(center) > LIMITS.centerMax) add('center-long', `الفكرة المركزية ${length(center)} حرف`);
  if (center && center === str(map?.title)) add('center-is-title', 'الفكرة المركزية هي عنوان الدرس بالحرف');
  issues.push(...textIssues(lessonId, 'الفكرة المركزية', center, lang, extraLatin));

  const branches = Array.isArray(mindMap?.branches) ? mindMap!.branches : [];
  if (branches.length < LIMITS.branchesMin) add('branches-few', `${branches.length} فروع`);
  if (branches.length > LIMITS.branchesMax) add('branches-many', `${branches.length} فروع`);

  const seenIds = new Set<string>();
  for (const branch of branches) {
    const id = str(branch?.id);
    if (!id) add('branch-title-empty', 'فرع بدون معرّف');
    if (seenIds.has(id)) add('duplicate-branch-id', `معرّف مكرر: ${id}`);
    seenIds.add(id);

    const title = str(branch?.title);
    if (!title) add('branch-title-empty', `${id}: عنوان فاضي`);
    if (length(title) > LIMITS.branchTitleMax) add('branch-title-long', `${id}: ${length(title)} حرف`);
    issues.push(...textIssues(lessonId, `${id}`, title, lang, extraLatin));

    const points = Array.isArray(branch?.points) ? branch.points : [];
    if (points.length < LIMITS.pointsMin) add('points-few', `${id}: ${points.length} نقطة`);
    if (points.length > LIMITS.pointsMax) add('points-many', `${id}: ${points.length} نقطة`);
    for (const point of points) {
      const text = str(point);
      if (length(text) < LIMITS.pointMin) add('point-short', `${id}: «${text}»`);
      if (length(text) > LIMITS.pointMax) add('point-long', `${id}: ${length(text)} حرف`);
      issues.push(...textIssues(lessonId, id, text, lang, extraLatin));
    }
  }

  const links = Array.isArray(mindMap?.links) ? mindMap!.links : [];
  if (links.length < LIMITS.linksMin) add('links-few', `${links.length} رابط`);
  const linkKeys = new Set<string>();
  for (const link of links) {
    const from = str(link?.from);
    const to = str(link?.to);
    if (!seenIds.has(from) || !seenIds.has(to)) add('link-unknown-branch', `${from} → ${to}`);
    if (from && from === to) add('link-self', `${from} → ${to}`);
    if (!relationsFor(lang).includes(str(link?.relation))) {
      add('link-relation', `${from} → ${to}: ${str(link?.relation)}`);
    }
    const key = `${from}|${to}`;
    if (linkKeys.has(key)) add('link-duplicate', key);
    linkKeys.add(key);
  }

  const steps = Array.isArray(study?.steps) ? study!.steps : [];
  if (steps.length < LIMITS.stepsMin) add('steps-few', `${steps.length} خطوة`);
  if (steps.length > LIMITS.stepsMax) add('steps-many', `${steps.length} خطوة`);
  const routeBranches = new Set<string>();
  let minutes = 0;
  for (const step of steps) {
    const minutesRaw = Number(step?.minutes);
    if (Number.isFinite(minutesRaw) && minutesRaw > 0) minutes += minutesRaw;
    const text = str(step?.do);
    const branch = str(step?.branch);
    if (branch) {
      if (!seenIds.has(branch)) add('step-branch-unknown', `خطوة على فرع مش موجود: ${branch}`);
      routeBranches.add(branch);
    }
    const word = firstWord(text);
    if (!IMPERATIVE_STARTS.includes(word)) add('step-not-imperative', `«${text.slice(0, 40)}»`);
    if (FILLER.some(filler => text.includes(filler))) add('step-filler', `«${text.slice(0, 40)}»`);
    issues.push(...textIssues(lessonId, 'خطوة', text, lang, extraLatin));
  }
  for (const branch of branches) {
    const id = str(branch?.id);
    if (id && !routeBranches.has(id)) add('branch-not-in-route', `الفرع ${id} مش في المسار`);
  }

  const total = Number(study?.totalMinutes);
  if (Number.isFinite(total)) {
    if (total !== minutes) add('minutes-sum', `${total} دقيقة معلنة و${minutes} في الخطوات`);
    if (total < LIMITS.totalMinutesMin || total > LIMITS.totalMinutesMax) {
      add('minutes-range', `${total} دقيقة`);
    }
  }

  const memorize = Array.isArray(study?.memorize) ? study!.memorize : [];
  if (memorize.length < LIMITS.memorizeMin) add('memorize-few', `${memorize.length}`);
  if (memorize.length > LIMITS.memorizeMax) add('memorize-many', `${memorize.length}`);
  for (const item of memorize) {
    const label = str((item as { label?: string })?.label);
    const formula = str((item as { formula?: string })?.formula);
    const text = str((item as { text?: string })?.text);
    if (!text && !formula) add('memorize-few', 'بند حفظ من غير نص');
    issues.push(...textIssues(lessonId, 'احفظ', `${label} ${formula} ${text}`.trim(), lang, extraLatin));
  }

  const practice = Array.isArray(study?.practice) ? study!.practice : [];
  if (practice.length < LIMITS.practiceMin) add('practice-few', `${practice.length}`);
  if (practice.length > LIMITS.practiceMax) add('practice-many', `${practice.length}`);
  for (const item of practice) issues.push(...textIssues(lessonId, 'اتمرّن', str(item), lang, extraLatin));

  const pitfalls = Array.isArray(study?.pitfalls) ? study!.pitfalls : [];
  if (pitfalls.length < LIMITS.pitfallsMin) add('pitfalls-few', `${pitfalls.length}`);
  if (pitfalls.length > LIMITS.pitfallsMax) add('pitfalls-many', `${pitfalls.length}`);
  for (const pitfall of pitfalls) {
    const wrong = str(pitfall?.wrong);
    const right = str(pitfall?.right);
    if (!wrong || !right) add('pitfall-empty', 'غلطة من غير طرفين');
    if (wrong && wrong === right) add('pitfall-same', wrong.slice(0, 30));
    issues.push(...textIssues(lessonId, 'غلطة', wrong, lang, extraLatin));
    issues.push(...textIssues(lessonId, 'صح', right, lang, extraLatin));
  }

  return issues;
};

export interface BookExpectation {
  /** دروس الكتاب بترتيب الفهرس: معرّف + عنوان + صفحات، من ملف الوزارة */
  lessons: Array<{ lessonId: string; title: string; pages: [number, number] }>;
}

/**
 * فحص كتاب كامل: كل درس في الفهرس له خريطة، ومفيش دروس زيادة، والعنوان
 * والصفحات مطابقين لفهرس الوزارة بالحرف (مصدر واحد للحقيقة).
 */
export const validateLessonMapBook = (
  book: LessonMapBook,
  expected: BookExpectation | null
): MapIssue[] => {
  const issues: MapIssue[] = [];
  const bookKey = str(book?.bookKey);
  const lang: LessonMapLang = (['ar', 'fr', 'de', 'it', 'en'] as const).includes(book?.lang) ? book.lang : 'ar';
  if (!bookKey) issues.push({ code: 'lesson-id-shape', lessonId: '(الكتاب)', detail: 'bookKey فاضي' });

  const extraLatin = new Set((book?.latinAllow ?? []).map(word => word.toLowerCase()));
  const seen = new Set<string>();
  for (const lesson of Array.isArray(book?.lessons) ? book.lessons : []) {
    const id = str(lesson?.lessonId);
    if (!bookKey || !id.startsWith(`${bookKey}|`)) {
      issues.push({ code: 'lesson-id-shape', lessonId: id, detail: `المعرّف مش من الكتاب ${bookKey}` });
    }
    if (seen.has(id)) issues.push({ code: 'duplicate-lesson', lessonId: id, detail: 'الدرس مكرر' });
    seen.add(id);
    issues.push(...validateLessonMap(lesson, lang, extraLatin));
  }

  if (expected) {
    const wanted = new Map(expected.lessons.map(item => [item.lessonId, item]));
    const skipped = new Map((book?.skipped ?? []).map(item => [str(item.lessonId), str(item.reason)]));
    for (const [lessonId, reason] of skipped) {
      if (!reason) issues.push({ code: 'missing-lesson', lessonId, detail: 'درس مسيب من غير سبب' });
      if (!wanted.has(lessonId)) issues.push({ code: 'extra-lesson', lessonId, detail: 'درس مسيب مش في الفهرس' });
    }
    for (const item of expected.lessons) {
      if (seen.has(item.lessonId) || skipped.has(item.lessonId)) continue;
      issues.push({ code: 'missing-lesson', lessonId: item.lessonId, detail: item.title });
    }
    for (const lesson of book?.lessons ?? []) {
      const id = str(lesson?.lessonId);
      const want = wanted.get(id);
      if (!want) {
        issues.push({ code: 'extra-lesson', lessonId: id, detail: 'درس مش في فهرس الوزارة' });
        continue;
      }
      if (str(lesson.title) !== want.title) {
        issues.push({ code: 'title-mismatch', lessonId: id, detail: `«${str(lesson.title)}» مقابل «${want.title}»` });
      }
      const pages = lesson.pages;
      if (!Array.isArray(pages) || pages[0] !== want.pages[0] || pages[1] !== want.pages[1]) {
        issues.push({ code: 'pages-mismatch', lessonId: id, detail: `${String(pages)} مقابل ${want.pages.join('-')}` });
      }
    }
  }

  return issues;
};

/* ============================================================
   قراءة للشاشة
   ============================================================ */

/** الخطوات بعنوان الفرع، عشان الشاشة تربط الخطوة بالفرع من غير خريطة تانية */
export const studyRoute = (map: LessonMap | null | undefined): Array<StudyStep & { branchTitle: string }> => {
  const branches = new Map((map?.mindMap?.branches ?? []).map(branch => [branch.id, branch.title]));
  return (map?.study?.steps ?? []).map(step => ({
    ...step,
    branchTitle: branches.get(step.branch) ?? ''
  }));
};

/** عدد النقط اللي في الخريطة كلها: بيتكتب جنب العنوان عشان الطالب يعرف الحجم */
export const mapPointCount = (map: LessonMap | null | undefined): number =>
  (map?.mindMap?.branches ?? []).reduce((total, branch) => total + (branch?.points?.length ?? 0), 0);

/** روابط الخريطة بعنواني الفرعين */
export const mapLinks = (map: LessonMap | null | undefined): Array<MapLink & { fromTitle: string; toTitle: string }> => {
  const branches = new Map((map?.mindMap?.branches ?? []).map(branch => [branch.id, branch.title]));
  return (map?.mindMap?.links ?? []).map(link => ({
    ...link,
    fromTitle: branches.get(link.from) ?? link.from,
    toTitle: branches.get(link.to) ?? link.to
  }));
};

/** «٤٥ دقيقة» بالعربي السليم من غير صيغة جمع غلط */
export const minutesLabel = (minutes: number, isArabic: boolean): string => {
  const value = Math.max(0, Math.round(Number(minutes) || 0));
  if (!isArabic) return `${value} min`;
  if (value === 1) return 'دقيقة واحدة';
  if (value === 2) return 'دقيقتين';
  if (value <= 10) return `${value} دقايق`;
  return `${value} دقيقة`;
};
