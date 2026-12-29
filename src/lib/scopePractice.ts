/**
 * تدريب شامل على المنهج، وعلى جزء يختاره الطالب: منطق نقي بيتختبر لوحده.
 * =====================================================================
 * المشكلة اللي الملف ده بيحلها: صفحة «أسئلتي» كانت بتفتح **درس واحد** في المرة،
 * فمفيش طريقة يحل الطالب أسئلة على المنهج كله، ولا على باب كامل، ولا حتى يعرف
 * الأسئلة اللي بيحلها دي بتاعة أنهي درس وهو بيحل مختلط.
 *
 * ثلاث قواعد بتحكم الملف:
 *
 * 1. **النطاق من منهج الطالب هو**: الشجرة بتتبني من بنوك الطالب بعد فلتر
 *    `banksForStudent` (مرحلته ونظامه ولغته والمواد اللي اختارها وقصّها على
 *    باقته). مفيش مادة بره اختياره بتدخل الشجرة، ولو باقته اتغيّرت الشجرة
 *    بتتغيّر معاها، لأن الفلترة بتحصل قبل الشجرة مش بعدها.
 *
 * 2. **البوابات زي ما هي**: حد الدرس الواحد (`maxQuestionsPerLesson`) بيتطبق
 *    على كل درس جوه النطاق، وحد اليوم (`maxQuestionsPerDay`) بيقصّ حجم الجلسة
 *    كلها، والامتحان بيتحسب واحد زي كويز الدرس بالظبط. الباقة اللي من غير
 *    امتحانات (المجاني) بتاخد وضع مراجعة: الأسئلة بتتعرض وإجاباتها بتنكشف،
 *    من غير تصحيح ولا تسجيل. الأرقام كلها من `PLAN_LIMITS`، مفيش رقم هنا.
 *
 * 3. **الأسئلة بتتجدد**: الاختيار ببذرة ثابتة (هوية الطالب + اليوم + النطاق +
 *    عدّاد «بدّل»)، فالتحديث أو إعادة الرسم ما بيبدّلش الأسئلة، وكل يوم بتبقى
 *    مجموعة جديدة، وزرار «بدّل الأسئلة» بيغيّر البذرة فورًا. قبل كده كان
 *    الكويز بياخد أول N سؤال بترتيب البنك، فطالب المجاني بيشوف نفس العشرة للأبد.
 *
 * الأسئلة المقالية (إجابة نموذجية) مش بتدخل الجلسة المختلطة لأنها مش بتتصحح
 * آليًا، ومكانها كويز الدرس اللي بيعرضها للمراجعة. الدرس اللي كل أسئلته مقالية
 * مش بيتحسب في الشجرة بأسئلة قابلة للحل.
 *
 * التوزيع على الدروس round-robin بعد ترتيب بذرة: عشر أسئلة على خمس دروس بتديك
 * سؤالين من كل درس، مش عشرة من أول درس. ده معنى «شاملة» في الشاشة.
 */
import type { StageCurriculum } from '../data/curriculum.ts';
import type { PlanUsage } from '../types/index.ts';
import type { PlanLimits } from './plans.ts';
import { isUnlimited } from './plans.ts';
import { lessonViews, visibleCounts, type BankMeta, type HiddenByLesson } from './questionIndex.ts';
import { isAutoMarkable, type GeneratedQuestion, type QuestionBank } from './questions.ts';
import { bankSubjectsFor, partsOf } from './studentBanks.ts';
import { subjectLabel } from './subjects.ts';
import { capBankQuestions } from './questionPool.ts';
import { seededRank as hashRank } from './seededOrder.ts';
import { normalizeSearchText } from './teacherReviewQueue.ts';
import { examAllowance, lessonAttemptMode, normalizeUsage, type LimitReason } from './tierGates.ts';

/** أعداد الأسئلة اللي الطالب بيختار منها، زي محاكاة الامتحان بالظبط */
export const PRACTICE_COUNTS = [10, 20, 30] as const;

/** أقصى عدد بنوك بنحمّلها لجلسة واحدة. أكتر من كده معناه تحميل مش مبرر لاختبار قصير */
export const MAX_PRACTICE_BANKS = 6;

export type PracticeScopeKind = 'all' | 'subject' | 'chapter' | 'lesson';

/** النطاق اللي الطالب اختاره. كل نوع بيستخدم الحقول اللي تخصه بس */
export interface PracticeScope {
  kind: PracticeScopeKind;
  /** سلَج المادة في البنك (`arabic`، `chemistry`، `math-pure`…) */
  subject?: string;
  /** هوية الباب في المنهج (`stageId|subjectId|chapterId`) */
  chapterId?: string;
  /** كتاب ودرس البنك، لما النطاق درس واحد */
  bookKey?: string;
  lessonId?: string;
}

export interface PracticeLesson {
  bookKey: string;
  lessonId: string;
  lessonTitle: string;
  subject: string;
  chapterId?: string;
  chapterTitleAr?: string;
  chapterTitleEn?: string;
  /** أسئلة مصححة ظاهرة، بعد استبعاد اللي الإدارة شالته */
  graded: number;
  /** كل الأسئلة الظاهرة، بما فيها المقالي */
  total: number;
}

export interface PracticeChapter {
  id: string;
  titleAr: string;
  titleEn: string;
  lessons: PracticeLesson[];
  graded: number;
}

export interface PracticeSubject {
  /** سلَج المادة زي ما هو في مفتاح البنك */
  id: string;
  labelAr: string;
  labelEn: string;
  chapters: PracticeChapter[];
  /** دروس المادة اللي المنهج ما ربطهاش بباب (أو المنهج مش متاح) */
  loose: PracticeLesson[];
  lessons: number;
  graded: number;
}

export interface PracticeTree {
  subjects: PracticeSubject[];
  lessons: number;
  graded: number;
}

interface ChapterEntry {
  chapterId: string;
  titleAr: string;
  titleEn: string;
  subjectKeys: string[];
  /** عنوان الباب مطبّع — بيستعمل لمطابقة البادئة لما المنهج ما فيهوش قايمة دروس */
  normalizedTitle: string;
  /** دروس الباب من فهرس الوزارة: عنوان مطبّع → صفحاته */
  lessons: Map<string, { pageFrom?: number; pageTo?: number }>;
}

/**
 * أبواب منهج الطالب، مفهرسة بالمادة وعنوان الدرس.
 *
 * هوية درس المنهج (`مرحلة|مادة|باب|رقم`) وهوية درس البنك (`نظام|مرحلة|مادة|لغة|ترتيب`)
 * ترقيمين مختلفين، فالدمج بالعنوان المطبّع والمادة (والصفحات عند التكرار) — نفس
 * قاعدة `lessonSearch` بالحرف، عشان الشاشتين ما يختلفوش.
 *
 * فيه مادة زي الكيمياء في تالتة ثانوي فهرس الوزارة فيها عناوين الأبواب بس من غير
 * قايمة دروس، والبنك بيكتب عنوان الباب في أول عنوان كل درس («الباب الأول: العناصر
 * الانتقالية — الموقع والتقسيم…»). عشان كده المطابقة التانية بادئة عنوان الباب،
 * وإلا المادة دي كلها كانت هتبقى دروس مالهاش باب.
 */
const chapterIndex = (
  curriculum: StageCurriculum | null | undefined,
  stageId?: string
): { byTitle: Map<string, ChapterEntry[]>; bySubject: Map<string, ChapterEntry[]> } => {
  const byTitle = new Map<string, ChapterEntry[]>();
  const bySubject = new Map<string, ChapterEntry[]>();
  const subjects = Array.isArray(curriculum?.subjects) ? curriculum.subjects : [];
  for (const subject of subjects) {
    if (!subject || typeof subject.id !== 'string' || !subject.id) continue;
    const subjectKeys = [subject.id, ...bankSubjectsFor(subject.id, stageId)];
    const chapters = Array.isArray(subject.chapters) ? subject.chapters : [];
    for (const chapter of chapters) {
      if (!chapter || typeof chapter.id !== 'string' || !chapter.id) continue;
      const entry: ChapterEntry = {
        chapterId: `${stageId ?? curriculum?.stageId ?? ''}|${subject.id}|${chapter.id}`,
        titleAr: String(chapter.titleAr ?? ''),
        titleEn: String(chapter.titleEn ?? ''),
        subjectKeys,
        normalizedTitle: normalizeSearchText(String(chapter.titleAr ?? chapter.titleEn ?? '')),
        lessons: new Map()
      };
      for (const key of subjectKeys) {
        const list = bySubject.get(key) ?? [];
        if (!list.includes(entry)) list.push(entry);
        bySubject.set(key, list);
      }
      const lessons = Array.isArray(chapter.lessonList) ? chapter.lessonList : [];
      for (const lesson of lessons) {
        const title = typeof lesson?.title === 'string' ? lesson.title.trim() : '';
        if (!title) continue;
        const key = normalizeSearchText(title);
        if (!key) continue;
        entry.lessons.set(key, {
          ...(typeof lesson.page === 'number' && lesson.page > 0 ? { pageFrom: lesson.page } : {}),
          ...(typeof lesson.pageTo === 'number' && lesson.pageTo > 0 ? { pageTo: lesson.pageTo } : {})
        });
        const list = byTitle.get(key) ?? [];
        list.push(entry);
        byTitle.set(key, list);
      }
    }
  }
  return { byTitle, bySubject };
};

/**
 * رقم الباب من عنوانه: «الباب الأول» / «الوحدة 3» / «Chapter One» / «Unit 2».
 *
 * بيستعمل لما عنوان الدرس في البنك بلغة غير عنوان الباب في المنهج: كتاب الكيمياء
 * الإنجليزي بيكتب «Chapter One: …» والمنهج مكتوب «الباب الأول: …»، فمطابقة
 * العنوان بتفشل والبادئة كمان، والرقم هو اللي بيوصل الاتنين.
 */
const AR_ORDINALS: Record<string, number> = {
  الاول: 1, الثاني: 2, الثالث: 3, الرابع: 4, الخامس: 5, السادس: 6,
  السابع: 7, الثامن: 8, التاسع: 9, العاشر: 10
};
const EN_ORDINALS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6,
  seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12
};
const UNIT_WORDS = new Set(['الباب', 'الوحده', 'الوحدة', 'الفصل', 'chapter', 'unit', 'part', 'theme', 'module']);

const chapterOrdinal = (normalized: string): number | null => {
  const words = normalized.split(' ').filter(Boolean);
  for (let i = 0; i < words.length - 1; i += 1) {
    if (!UNIT_WORDS.has(words[i])) continue;
    const next = words[i + 1];
    const digit = Number(next);
    if (Number.isInteger(digit) && digit > 0 && digit <= 40) return digit;
    if (EN_ORDINALS[next]) return EN_ORDINALS[next];
    // «الحادي عشر» / «الثاني عشر»
    if (next === 'الحادي' || next === 'الثاني') {
      if (words[i + 2] === 'عشر') return next === 'الحادي' ? 11 : 12;
    }
    if (AR_ORDINALS[next]) return AR_ORDINALS[next];
  }
  return null;
};

/** الباب اللي الدرس بيخصه: عنوان من الفهرس، وبعدين رقم الباب، وبعدين بادئة العنوان */
const chapterFor = (
  index: ReturnType<typeof chapterIndex>,
  subject: string,
  normalizedTitle: string,
  pageFrom?: number,
  pageTo?: number
): ChapterEntry | null => {
  const exact = (index.byTitle.get(normalizedTitle) ?? []).filter(entry => entry.subjectKeys.includes(subject));
  if (exact.length > 0) {
    const byPages = exact.find(entry => {
      const pages = entry.lessons.get(normalizedTitle);
      if (!pages || pageFrom === undefined || pages.pageFrom === undefined) return false;
      return Math.min(pageTo ?? pageFrom, pages.pageTo ?? pages.pageFrom) >= Math.max(pageFrom, pages.pageFrom);
    });
    return byPages ?? exact[0];
  }
  const subjectChapters = index.bySubject.get(subject) ?? [];
  // نفس رقم الباب بعنوان بلغة تانية (كتاب إنجليزي مع منهج عربي)
  const ordinal = chapterOrdinal(normalizedTitle);
  if (ordinal !== null) {
    const sameOrdinal = subjectChapters.filter(entry => chapterOrdinal(entry.normalizedTitle) === ordinal);
    if (sameOrdinal.length === 1) return sameOrdinal[0];
  }
  // بادئة عنوان الباب: «الباب الأول: العناصر الانتقالية» ← «الباب الأول: العناصر الانتقالية — …»
  let best: ChapterEntry | null = null;
  for (const entry of index.bySubject.get(subject) ?? []) {
    if (!entry.normalizedTitle) continue;
    if (!normalizedTitle.startsWith(entry.normalizedTitle)) continue;
    if (!best || entry.normalizedTitle.length > best.normalizedTitle.length) best = entry;
  }
  return best;
};

/**
 * شجرة التدريب: مواد الطالب → أبواب المنهج → الدروس اللي عندها أسئلة مصححة.
 *
 * بتتبني من `metas` (بنوك الطالب المفلترة) بس، فالمواد اللي الطالب ماختارهاش
 * مش موجودة هنا من الأصل. الدروس اللي صفر أسئلة ظاهرة بتخرج (`visibleCounts`)،
 * واللي عندها مقالي بس بتفضل في `total` وبتبان صفر قابلة للحل.
 */
export const buildPracticeTree = (input: {
  metas: BankMeta[] | null | undefined;
  hiddenByLesson?: HiddenByLesson;
  curriculum?: StageCurriculum | null;
  stageId?: string;
}): PracticeTree => {
  const metas = (Array.isArray(input.metas) ? input.metas : []).filter(
    meta => meta && typeof meta.bookKey === 'string' && Array.isArray(meta.lessons)
  );
  const lookup = chapterIndex(input.curriculum, input.stageId);
  const subjects = new Map<string, PracticeSubject>();
  // عقدة الباب واحدة لكل (مادة في الشجرة + باب في المنهج): كتابين لنفس المادة
  // (كتاب الوزارة وكتاب خارجي) بيدخلوا نفس الباب، مش باب مكرر.
  const chapterNodes = new Map<string, PracticeChapter>();

  for (const meta of metas) {
    const { subject } = partsOf(meta.bookKey);
    if (!subject) continue;
    const existing = subjects.get(subject) ?? {
      id: subject,
      labelAr: subjectLabel(subject, true),
      labelEn: subjectLabel(subject, false),
      chapters: [],
      loose: [],
      lessons: 0,
      graded: 0
    };
    subjects.set(subject, existing);

    for (const view of lessonViews(meta)) {
      const counts = visibleCounts(view, input.hiddenByLesson);
      if (counts.total <= 0) continue;
      const pageFrom = view.printedPage > 0 ? view.printedPage : undefined;
      const pageTo = view.pageTo > 0 ? view.pageTo : undefined;
      const target = chapterFor(lookup, subject, normalizeSearchText(view.title), pageFrom, pageTo);

      const lesson: PracticeLesson = {
        bookKey: meta.bookKey,
        lessonId: view.lessonId,
        lessonTitle: view.title,
        subject,
        ...(target ? { chapterId: target.chapterId, chapterTitleAr: target.titleAr, chapterTitleEn: target.titleEn } : {}),
        graded: counts.graded,
        total: counts.total
      };

      existing.lessons += 1;
      existing.graded += counts.graded;
      if (!target) {
        existing.loose.push(lesson);
        continue;
      }
      const nodeKey = `${subject}|${target.chapterId}`;
      let chapter = chapterNodes.get(nodeKey);
      if (!chapter) {
        chapter = { id: target.chapterId, titleAr: target.titleAr, titleEn: target.titleEn, lessons: [], graded: 0 };
        chapterNodes.set(nodeKey, chapter);
        existing.chapters.push(chapter);
      }
      chapter.lessons.push(lesson);
      chapter.graded += counts.graded;
    }
  }

  const list = [...subjects.values()].filter(item => item.lessons > 0);
  return {
    subjects: list,
    lessons: list.reduce((n, item) => n + item.lessons, 0),
    graded: list.reduce((n, item) => n + item.graded, 0)
  };
};

/** دروس النطاق المختار، بترتيب الشجرة */
export const scopeLessons = (tree: PracticeTree, scope: PracticeScope): PracticeLesson[] => {
  const all: PracticeLesson[] = [];
  for (const subject of tree.subjects) {
    for (const chapter of subject.chapters) all.push(...chapter.lessons);
    all.push(...subject.loose);
  }
  switch (scope?.kind) {
    case 'subject':
      return all.filter(lesson => lesson.subject === scope.subject);
    case 'chapter':
      return all.filter(lesson => lesson.chapterId === scope.chapterId);
    case 'lesson':
      return all.filter(lesson => lesson.lessonId === scope.lessonId);
    default:
      return all;
  }
};

export type PracticeCap = 'request' | 'daily' | 'per-lesson' | 'scope';

export interface PracticePlan {
  /**
   * امتحان بياخد من حد الباقة، ولا تدريب مصحّح في باقة مفيهاش امتحانات أصلاً
   * (المجاني) فبيتصحح ويتسجل من غير ما يتحسب امتحان، ولا مراجعة بإجابات
   * مكشوفة لما الباقة يكون حدها خلص.
   */
  mode: 'exam' | 'practice' | 'review';
  /** سبب وضع المراجعة، لما يكون بسبب الباقة */
  examReason?: LimitReason;
  /** اللي الطالب طلبه بعد التطبيع لاختيار معروف */
  requested: number;
  /** الأسئلة القابلة للسحب في النطاق ده بعد حد الدرس */
  available: number;
  /** حجم الجلسة الفعلي */
  served: number;
  dailyLeft: number;
  perLessonCap: number;
  cappedBy: PracticeCap[];
}

export const normalizePracticeCount = (value: unknown): number => {
  const n = Math.floor(Number(value));
  return (PRACTICE_COUNTS as readonly number[]).includes(n) ? n : PRACTICE_COUNTS[0];
};

/**
 * حجم الجلسة ووضعها من الباقة الحالية.
 *
 * السقف = أقل حاجة بين: اللي طلبه الطالب، اللي النطاق بيسمح بيه بعد حد الدرس،
 * والباقي من حد اليوم. الباقة اللي من غير امتحانات بتاخد وضع التدريب المصحّح
 * (زي تدريب الدرس بالظبط)، واللي امتحاناتها خلصت بتاخد وضع مراجعة، والاتنين
 * بيتقالوا للطالب قبل ما يبدأ.
 */
export const planPractice = (input: {
  lessons: PracticeLesson[] | null | undefined;
  limits: PlanLimits;
  usage: PlanUsage | null | undefined;
  requested: number;
  now: Date;
}): PracticePlan => {
  const requested = normalizePracticeCount(input.requested);
  const perLessonCap = isUnlimited(input.limits.maxQuestionsPerLesson)
    ? Infinity
    : Math.max(0, Math.floor(input.limits.maxQuestionsPerLesson));
  const lessons = Array.isArray(input.lessons) ? input.lessons : [];
  const available = lessons.reduce((sum, lesson) => sum + Math.max(0, Math.min(lesson.graded, perLessonCap)), 0);
  const usage = normalizeUsage(input.usage, input.now);
  const dailyLeft = isUnlimited(input.limits.maxQuestionsPerDay)
    ? Infinity
    : Math.max(0, input.limits.maxQuestionsPerDay - usage.qCount);
  const served = Math.max(0, Math.min(requested, available, dailyLeft));

  const exams = examAllowance(input.limits, input.usage, input.now);
  const cappedBy: PracticeCap[] = [];
  if (served < requested) {
    if (available <= 0) cappedBy.push('scope');
    else if (dailyLeft <= served) cappedBy.push('daily');
    else cappedBy.push('per-lesson');
  }

  return {
    mode: lessonAttemptMode(exams),
    ...(exams.allowed ? {} : { examReason: exams.reason }),
    requested,
    available,
    served,
    dailyLeft,
    perLessonCap,
    cappedBy
  };
};

export interface PracticeAllocation {
  lesson: PracticeLesson;
  count: number;
}


/**
 * توزيع الجلسة على الدروس: ترتيب ببذرة، وبعدين دورة على الدروس (واحد لكل درس
 * في كل لفة) عشان الأسئلة تتوزع على النطاق كله بدل ما تتكدس في أول درس.
 *
 * الدروس المرشحة بتتقص على `MAX_PRACTICE_BANKS` كتاب: الجلسة القصيرة مش
 * محتاجة تحميل عشرة بنوك على موبايل، والكتب بتتاخد بالتناوب على المواد عشان
 * «المنهج كله» يبقى فعلاً من أكتر من مادة.
 */
export const allocatePractice = (input: {
  plan: PracticePlan;
  lessons: PracticeLesson[] | null | undefined;
  seed: string;
}): PracticeAllocation[] => {
  const plan = input.plan;
  if (!plan || plan.served <= 0) return [];
  const seed = String(input.seed ?? '');
  const lessons = (Array.isArray(input.lessons) ? input.lessons : [])
    .map(lesson => ({ lesson, room: Math.max(0, Math.min(lesson.graded, plan.perLessonCap)) }))
    .filter(item => item.room > 0)
    .sort(
      (a, b) =>
        hashRank(seed, a.lesson.lessonId) - hashRank(seed, b.lesson.lessonId) ||
        a.lesson.lessonId.localeCompare(b.lesson.lessonId)
    );
  if (lessons.length === 0) return [];

  // كتب بالتناوب على المواد، وبعدين دروس بالتناوب: أوسع تغطية بأقل تحميل
  const booksBySubject = new Map<string, string[]>();
  for (const { lesson } of lessons) {
    const books = booksBySubject.get(lesson.subject) ?? [];
    if (!books.includes(lesson.bookKey)) books.push(lesson.bookKey);
    booksBySubject.set(lesson.subject, books);
  }
  const allowedBooks = new Set<string>();
  let round = 0;
  while (allowedBooks.size < MAX_PRACTICE_BANKS) {
    let added = false;
    for (const books of booksBySubject.values()) {
      if (allowedBooks.size >= MAX_PRACTICE_BANKS) break;
      const book = books[round];
      if (!book || allowedBooks.has(book)) continue;
      allowedBooks.add(book);
      added = true;
    }
    round += 1;
    if (!added && round > 64) break;
  }

  const usable = lessons.filter(item => allowedBooks.has(item.lesson.bookKey));
  const counts = new Map<string, number>();
  let left = Math.min(plan.served, usable.reduce((sum, item) => sum + item.room, 0));
  // لفة ورا لفة: كل درس بياخد سؤال في كل دورة لحد ما الحد أو الطلب يخلص
  while (left > 0) {
    let given = 0;
    for (const item of usable) {
      if (left <= 0) break;
      const current = counts.get(item.lesson.lessonId) ?? 0;
      if (current >= item.room) continue;
      counts.set(item.lesson.lessonId, current + 1);
      left -= 1;
      given += 1;
    }
    if (given === 0) break;
  }

  return usable
    .map(item => ({ lesson: item.lesson, count: counts.get(item.lesson.lessonId) ?? 0 }))
    .filter(item => item.count > 0);
};

export interface PracticeQuestion {
  question: GeneratedQuestion;
  lessonId: string;
  lessonTitle: string;
  bookKey: string;
  subject: string;
  chapterTitleAr?: string;
  chapterTitleEn?: string;
}

/**
 * الأسئلة الفعلية من البنوك المحمّلة. المصحح آليًا بس، من غير تكرار، وبترتيب
 * ثابت من البذرة. درس بنكه ما وصلش بيتشال بهدوء بدل ما نكسر الجلسة كلها،
 * والعدد اللي ناقص بيتقال للطالب في الشاشة (`served` بيتبني من التوزيع).
 */
export const selectPracticeQuestions = (input: {
  allocations: PracticeAllocation[] | null | undefined;
  pools: Map<string, QuestionBank> | Record<string, QuestionBank>;
  seed: string;
  /**
   * حد أسئلة الدرس في باقة الطالب. لما يكون محدود، الاختيار بيتم من **نفس**
   * المجموعة اللي السيرفر بيرجّع إجاباتها (أول N لكل درس بترتيب البنك)،
   * والبذرة بتغيّر الترتيب جوه المجموعة دي بس.
   */
  perLessonCap?: number;
}): PracticeQuestion[] => {
  const seed = String(input.seed ?? '');
  const allocations = Array.isArray(input.allocations) ? input.allocations : [];
  const bankOf = (bookKey: string): QuestionBank | null => {
    const pools = input.pools;
    const bank = pools instanceof Map ? pools.get(bookKey) : pools?.[bookKey];
    return bank && Array.isArray(bank.questions) ? bank : null;
  };
  const seen = new Set<string>();
  const selected: PracticeQuestion[] = [];

  for (const allocation of allocations) {
    const { lesson } = allocation;
    const raw = bankOf(lesson.bookKey);
    if (!raw) continue;
    const cap = Number(input.perLessonCap);
    const bank = Number.isFinite(cap) ? capBankQuestions(raw, cap) : raw;
    const pool = bank.questions
      .filter(question => {
        if (!question || typeof question.id !== 'string' || !question.id.trim()) return false;
        if (question.lessonId !== lesson.lessonId) return false;
        if (!isAutoMarkable(question)) return false;
        return !seen.has(question.id);
      })
      .sort((a, b) => hashRank(seed, a.id) - hashRank(seed, b.id) || a.id.localeCompare(b.id));
    for (const question of pool.slice(0, Math.max(0, allocation.count))) {
      seen.add(question.id);
      selected.push({
        question,
        lessonId: lesson.lessonId,
        lessonTitle: lesson.lessonTitle,
        bookKey: lesson.bookKey,
        subject: lesson.subject,
        ...(lesson.chapterTitleAr ? { chapterTitleAr: lesson.chapterTitleAr } : {}),
        ...(lesson.chapterTitleEn ? { chapterTitleEn: lesson.chapterTitleEn } : {})
      });
    }
  }

  return selected.sort(
    (a, b) =>
      hashRank(`${seed}|order`, a.question.id) - hashRank(`${seed}|order`, b.question.id) ||
      a.question.id.localeCompare(b.question.id)
  );
};

/** بذرة الجلسة: هوية الطالب + اليوم + النطاق + عدّاد «بدّل الأسئلة» */
export const practiceSeed = (input: {
  studentId?: string | null;
  day: string;
  scope: PracticeScope;
  nonce?: number;
}): string => {
  const scope = input.scope ?? { kind: 'all' };
  const key = [scope.kind, scope.subject ?? '', scope.chapterId ?? '', scope.lessonId ?? ''].join('~');
  return `${input.studentId || 'student'}|${input.day}|${key}|${Math.max(0, Math.floor(Number(input.nonce) || 0))}`;
};
