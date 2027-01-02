/**
 * بحث الطالب عن درس: منهجه + بنك الأسئلة + مكانه في خطته.
 *
 * المصدرين اللي بيتبني منهم الفهرس خفاف عن قصد: منهج مرحلة الطالب
 * (`StageCurriculum`، وفيه دروس الباب وصفحاتها من فهرس كتاب الوزارة لما
 * تكون موجودة) ومانيفست بنوك الأسئلة (عناوين الدروس وصفحاتها وأعداد
 * أسئلتها). البنوك نفسها ما بتتحمّلش للبحث أبدًا، بتتحمّل لما الطالب
 * يفتح درس من النتائج بنفس مسار الكويز الموجود.
 *
 * حدود صريحة:
 * - مفيش درجات ولا نسب في النتيجة: البحث بيقول الدرس فين في الخطة
 *   وعنده كام سؤال، مش الطالب عمل فيه إيه. بوابات الاختبار والضعف
 *   زي ما هي، والمدرس مش طرف هنا خالص.
 * - هوية درس المنهج (`مرحلة|مادة|باب|رقم`) وهوية درس البنك
 *   (`نظام|مرحلة|مادة|لغة|ترتيب`) ترقيمين مختلفين، فالدمج بينهم
 *   بالعنوان المطبّع والمادة (والصفحات عند التكرار)، مش بمساواة
 *   مخترعة بين الهويتين. اللي ما اتدمجش بيظهر كمصدر واحد بصراحة.
 * - صفحة الكتاب بتتاخد من البيانات بس: درس المنهج الأول، وبعده درس
 *   البنك. غيابها معناه مفيش مرجع صفحة في النتيجة، مش رقم متخمن.
 * - الباب اللي مالوش قايمة دروس حقيقية بيظهر كباب قابل للبحث
 *   بعنوانه، من غير دروس مخترعة جواه.
 *
 * منطق خالص من غير React ولا Firebase، عشان يتختبر لوحده.
 */
import type { StageCurriculum } from '../data/curriculum.ts';
import type { StudySession } from '../types/index.ts';
import {
  lessonViews,
  visibleCounts,
  type BankMeta,
  type HiddenByLesson,
  type LessonView
} from './questionIndex.ts';
import { isNonLessonLessonId } from '../data/ministry/nonLessons.ts';
import { banksForStudent, bankSubjectsFor, partsOf, type StudentBankFilter } from './studentBanks.ts';
import { subjectLabel } from './subjects.ts';
import { normalizeSearchText } from './teacherReviewQueue.ts';

/**
 * نفس تطبيع بحث طابور المدرس بالحرف: همزات وتاء مربوطة وألف مقصورة
 * وتشكيل وتطويل وأرقام عربية مشرقية ومغربية. معاد تصديره هنا عشان
 * مستهلك البحث ما يستوردش ملف المدرس كله في دماغه، والتنفيذ واحد.
 */
export { normalizeSearchText };

/** أقل طول بحث بعد التطبيع: حرف واحد بيطابق نص المنهج ومالوش معنى */
export const MIN_LESSON_SEARCH_LENGTH = 2;
/** سقف النتائج الافتراضي والأقصى: قايمة قصيرة تتقري، مش المنهج كله */
export const DEFAULT_LESSON_SEARCH_LIMIT = 20;
export const MAX_LESSON_SEARCH_LIMIT = 50;

export type LessonPlanStatus = 'done' | 'today' | 'upcoming' | 'overdue' | 'not-in-plan';

export interface LessonSearchResult {
  /** مفتاح ثابت للعرض: هوية درس المنهج أو هوية درس البنك */
  id: string;
  title: string;
  subjectId: string;
  subjectNameAr: string;
  subjectNameEn: string;
  /** الباب من المنهج بس؛ درس البنك لوحده مالوش باب في المانيفست */
  chapterTitleAr?: string;
  chapterTitleEn?: string;
  /** هوية درس المنهج لو الدرس من المنهج (بتروح مع نتيجة الكويز) */
  curriculumLessonId?: string;
  /** هوية درس البنك وكتابه لو ليه أسئلة أو مكان في البنك */
  bankLessonId?: string;
  bookKey?: string;
  /**
   * الأسئلة الظاهرة للطالب من المانيفست بعد استبعاد المشال.
   * غايب = الدرس مالوش درس بنك مطابق أصلًا، وصفر = ليه درس بنك
   * بس مفيش أسئلة ظاهرة لسه. الفرق مقصود عشان النص يبقى صادق.
   */
  questionCount?: number;
  /** منهم كام مقالي للمراجعة (من المانيفست برضه) */
  reviewCount?: number;
  /** صفحة كتاب الوزارة من البيانات بس، غايبة لو البيانات ما قالتهاش */
  pageFrom?: number;
  pageTo?: number;
  planStatus: LessonPlanStatus;
  /** تاريخ جلسة الخطة المطابقة (YYYY-MM-DD) لو الحالة ليها تاريخ */
  planDate?: string;
  source: 'curriculum' | 'bank' | 'both';
  /** 0 عنوان مطابق، 1 بداية عنوان، 2 جوّه العنوان، 3 باب أو مادة */
  rank: number;
}

interface IndexEntry {
  id: string;
  title: string;
  subjectId: string;
  subjectNameAr: string;
  subjectNameEn: string;
  chapterTitleAr?: string;
  chapterTitleEn?: string;
  curriculumLessonId?: string;
  bankLessonId?: string;
  bookKey?: string;
  questionCount?: number;
  reviewCount?: number;
  pageFrom?: number;
  pageTo?: number;
  source: 'curriculum' | 'bank' | 'both';
  /** ترتيب الظهور الأصلي (منهج ثم بنك) عشان الترتيب يفضل ثابت */
  order: number;
  normalizedTitle: string;
  normalizedChapter: string;
  normalizedSubjectNameAr: string;
  /** باب تقديري عنوانه هو الدرس نفسه، فمطابقة باب الجلسة تكفيه */
  isChapterEntry: boolean;
  normalizedSubject: string;
  /** سلَجات المادة اللي بتطابق جلسات الخطة وبنوكها */
  subjectKeys: Set<string>;
}

export interface LessonSearchIndex {
  entries: IndexEntry[];
  /** عدد دروس المنهج اللي دخلت الفهرس (لرسالة صادقة عند الفراغ) */
  curriculumLessons: number;
  /** عدد دروس البنك اللي دخلت الفهرس */
  bankLessons: number;
}

export interface LessonSearchIndexInput {
  curriculum?: StageCurriculum | null;
  /** بنوك المانيفست؛ لو اتبعت فلتر الطالب بتتفلتر بيه هنا كمان */
  metas?: BankMeta[] | null;
  hiddenByLesson?: HiddenByLesson;
  /**
   * فلتر الطالب (مرحلة ونظام ومواد مختارة). الشاشة بتبعت بنوك
   * متفلترة أصلًا، وإعادة الفلترة هنا حارس لو حد بعت المانيفست كله.
   */
  filter?: StudentBankFilter;
}

const asText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const asPage = (value: unknown): number | undefined => {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : undefined;
};

const asCount = (value: unknown): number => {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * هوية درس المنهج بنفس صيغة `curriculumLessonId` في curriculumPlanner.
 * مكتوبة هنا بدل استيرادها عشان صفحة الأسئلة ما تسحبش محرك الخطة
 * والمنهج كله في حزمتها؛ الاختبار بيقارن الصيغتين ببعض.
 */
const curriculumIdOf = (stageId: string, subjectId: string, chapterId: string, lessonNo: number): string =>
  `${stageId}|${subjectId}|${chapterId}|${lessonNo}`;

/**
 * بناء الفهرس مرة واحدة لكل (منهج + بنوك طالب): التطبيع بيتحسب هنا
 * مش مع كل حرف بيكتبه الطالب. الشاشة بتخزّنه بـuseMemo وتبنيه بس
 * لما البحث يبدأ فعلًا.
 */
export const buildLessonSearchIndex = (input: LessonSearchIndexInput): LessonSearchIndex => {
  const entries: IndexEntry[] = [];
  let order = 0;
  const filter = input?.filter;
  const chosenSubjects = (filter?.subjectIds ?? []).filter(
    (id): id is string => typeof id === 'string' && id.trim().length > 0
  );

  // ---- دروس المنهج: درس حقيقي من قايمة الباب، أو الباب نفسه لو مفيش قايمة
  const curriculum = isRecord(input?.curriculum) ? (input.curriculum as StageCurriculum) : null;
  const stageId = asText(curriculum?.stageId) || asText(filter?.stageId);
  let curriculumLessons = 0;
  const subjects = Array.isArray(curriculum?.subjects) ? curriculum.subjects : [];
  for (const subject of subjects) {
    if (!isRecord(subject)) continue;
    const subjectId = asText(subject.id);
    const subjectNameAr = asText(subject.nameAr);
    const subjectNameEn = asText(subject.name);
    if (!subjectId || (!subjectNameAr && !subjectNameEn)) continue;
    // مواد الطالب المختارة بس لو اختار؛ ما اختارش = منهجه كله قابل للبحث
    if (chosenSubjects.length > 0 && !chosenSubjects.includes(subjectId)) continue;
    const chapters = Array.isArray(subject.chapters) ? subject.chapters : [];
    for (const chapter of chapters) {
      if (!isRecord(chapter)) continue;
      const chapterId = asText(chapter.id);
      const chapterTitleAr = asText(chapter.titleAr);
      const chapterTitleEn = asText(chapter.titleEn);
      if (!chapterId || (!chapterTitleAr && !chapterTitleEn)) continue;
      const lessonList = Array.isArray(chapter.lessonList) ? chapter.lessonList : [];
      const realLessons = lessonList
        .map((lesson, i) => ({ lesson, lessonNo: i + 1 }))
        .filter(({ lesson }) => isRecord(lesson) && asText(lesson.title).length > 0);
      const push = (title: string, lessonNo: number | null, page?: number, pageTo?: number) => {
        const curriculumLessonId =
          lessonNo !== null && stageId ? curriculumIdOf(stageId, subjectId, chapterId, lessonNo) : undefined;
        entries.push({
          id: curriculumLessonId ?? `${stageId}|${subjectId}|${chapterId}`,
          title,
          subjectId,
          subjectNameAr: subjectNameAr || subjectNameEn,
          subjectNameEn: subjectNameEn || subjectNameAr,
          chapterTitleAr: chapterTitleAr || undefined,
          chapterTitleEn: chapterTitleEn || undefined,
          ...(curriculumLessonId ? { curriculumLessonId } : {}),
          ...(page ? { pageFrom: page, ...(pageTo && pageTo > page ? { pageTo } : {}) } : {}),
          source: 'curriculum',
          order: order++,
          normalizedTitle: normalizeSearchText(title),
          normalizedChapter: normalizeSearchText(`${chapterTitleAr} ${chapterTitleEn}`),
          normalizedSubjectNameAr: normalizeSearchText(subjectNameAr || subjectNameEn),
          isChapterEntry: lessonNo === null,
          normalizedSubject: normalizeSearchText(`${subjectNameAr} ${subjectNameEn}`),
          subjectKeys: new Set([subjectId, ...bankSubjectsFor(subjectId, stageId || undefined)])
        });
        curriculumLessons++;
      };
      if (realLessons.length === 0) {
        // باب تقديري: عنوان الباب هو القابل للبحث، من غير دروس مخترعة
        push(chapterTitleAr || chapterTitleEn, null);
      } else {
        for (const { lesson, lessonNo } of realLessons) {
          push(asText(lesson.title), lessonNo, asPage(lesson.page), asPage(lesson.pageTo));
        }
      }
    }
  }

  // ---- دروس البنك من المانيفست، مدموجة في درس المنهج المطابق لو أمكن
  const rawMetas = Array.isArray(input?.metas) ? input.metas.filter(isRecord) : [];
  const metas = filter
    ? banksForStudent(rawMetas as BankMeta[], filter)
    : (rawMetas as BankMeta[]);
  let bankLessons = 0;
  // مرشحو الدمج: عنوان مطبّع + مادة متوافقة، وكل درس منهج بياخد بنك واحد
  const mergeCandidates = new Map<string, IndexEntry[]>();
  for (const entry of entries) {
    if (!entry.normalizedTitle) continue;
    const list = mergeCandidates.get(entry.normalizedTitle) ?? [];
    list.push(entry);
    mergeCandidates.set(entry.normalizedTitle, list);
  }

  for (const meta of metas) {
    const bookKey = asText(meta.bookKey);
    if (!bookKey || !Array.isArray(meta.lessons)) continue;
    const bankSubject = partsOf(bookKey).subject;
    // صفوف بايظة بتترمي قبل lessonViews عشان أرقامها ما تطلعش NaN
    const safeMeta: BankMeta = {
      ...meta,
      bookKey,
      lessons: meta.lessons.filter(
        (row): row is BankMeta['lessons'][number] =>
          Array.isArray(row) && asText(row[1]).length > 0
      )
    };
    for (const view of lessonViews(safeMeta)) {
      // صف مسجّل «مش درس» (فهرس/أهداف/جدول متابعة/نموذج إجابة) مابيدخلش فهرس
      // البحث أصلًا، فمش بيظهر كدرس في نتايج الطالب
      if (isNonLessonLessonId(view.lessonId)) continue;
      const lesson: LessonView = {
        ...view,
        printedPage: asPage(view.printedPage) ?? 0,
        pageTo: asPage(view.pageTo) ?? 0,
        graded: asCount(view.graded),
        reviewed: asCount(view.reviewed),
        printed: asCount(view.printed),
        authored: asCount(view.authored),
        total: asCount(view.graded) + asCount(view.reviewed)
      };
      const counts = visibleCounts(lesson, input?.hiddenByLesson);
      const questionCount = asCount(counts.total);
      const reviewCount = asCount(counts.reviewed);
      const pageFrom = asPage(lesson.printedPage);
      const pageTo = asPage(lesson.pageTo);
      bankLessons++;

      const normalizedTitle = normalizeSearchText(lesson.title);
      const candidates = (mergeCandidates.get(normalizedTitle) ?? []).filter(
        entry => !entry.bankLessonId && entry.subjectKeys.has(bankSubject)
      );
      // عنوان مكرر في بابين: الصفحات المتقاطعة هي اللي تحسم، ولو ما
      // حسمتش بناخد أول مرشح بترتيب المنهج بدل ما نكرر الدرس مرتين
      const target =
        candidates.find(
          entry =>
            pageFrom !== undefined &&
            entry.pageFrom !== undefined &&
            Math.min(pageTo ?? pageFrom, entry.pageTo ?? entry.pageFrom) >=
              Math.max(pageFrom, entry.pageFrom)
        ) ?? candidates[0];

      if (target) {
        target.bankLessonId = lesson.lessonId;
        target.bookKey = bookKey;
        target.questionCount = questionCount;
        target.reviewCount = reviewCount;
        target.source = 'both';
        if (target.pageFrom === undefined && pageFrom !== undefined) {
          target.pageFrom = pageFrom;
          if (pageTo && pageTo > pageFrom) target.pageTo = pageTo;
        }
        continue;
      }

      entries.push({
        id: lesson.lessonId,
        title: lesson.title,
        subjectId: bankSubject,
        subjectNameAr: subjectLabel(bankSubject, true),
        subjectNameEn: subjectLabel(bankSubject, false),
        bankLessonId: lesson.lessonId,
        bookKey,
        questionCount,
        reviewCount,
        ...(pageFrom ? { pageFrom, ...(pageTo && pageTo > pageFrom ? { pageTo } : {}) } : {}),
        source: 'bank',
        order: order++,
        normalizedTitle,
        normalizedChapter: '',
        normalizedSubjectNameAr: normalizeSearchText(subjectLabel(bankSubject, true)),
        isChapterEntry: false,
        normalizedSubject: normalizeSearchText(
          `${subjectLabel(bankSubject, true)} ${subjectLabel(bankSubject, false)} ${bankSubject}`
        ),
        subjectKeys: new Set([bankSubject])
      });
    }
  }

  return { entries, curriculumLessons, bankLessons };
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const isoOf = (value: unknown): string | undefined => {
  const text = asText(value);
  return ISO_DATE.test(text) ? text : undefined;
};

/**
 * جلسة مجهزة للمطابقة: عناوينها مطبّعة مرة واحدة لكل بحث، مش مرة
 * لكل نتيجة، عشان الكتابة ما تعيدش تطبيع الخطة كلها مع كل حرف.
 */
interface PreparedSession {
  session: StudySession;
  lessonId: string;
  subjectKeys: Set<string>;
  subjectNameAr: string;
  titles: string;
  chapterTitleAr: string;
  pageFrom?: number;
  pageTo?: number;
}

const prepareSessions = (sessions: StudySession[]): PreparedSession[] =>
  sessions
    .filter(session => isRecord(session) && session.kind !== 'mock')
    .map(session => {
      const subjectId = asText(session.subjectId);
      const pageFrom = asPage(session.pageFrom);
      return {
        session,
        lessonId: asText(session.lessonId),
        subjectKeys: new Set(subjectId ? [subjectId, ...bankSubjectsFor(subjectId)] : []),
        subjectNameAr: normalizeSearchText(asText(session.subjectNameAr)),
        titles: `${normalizeSearchText(asText(session.titleAr))} ${normalizeSearchText(asText(session.title))}`,
        chapterTitleAr: normalizeSearchText(asText(session.chapterTitleAr)),
        ...(pageFrom ? { pageFrom, pageTo: asPage(session.pageTo) ?? pageFrom } : {})
      };
    });

/** جلسة المادة دي؟ بالهوية لو موجودة، وبالاسم العربي للخطط القديمة */
const sessionMatchesSubject = (entry: IndexEntry, prepared: PreparedSession): boolean => {
  if (prepared.subjectKeys.size > 0) {
    return [...prepared.subjectKeys].some(slug => entry.subjectKeys.has(slug));
  }
  return prepared.subjectNameAr.length > 0 && prepared.subjectNameAr === entry.normalizedSubjectNameAr;
};

/**
 * جلسات الخطة اللي تخص الدرس: بهوية درس المنهج الأول، وبعدها عنوان
 * الجلسة أو بابها أو نطاق صفحاتها (للخطط القديمة ودروس البنك اللي
 * عنوانها مختلف عن عنوان جلسة المنهج). جلسات التجريبي برّه: مالهمش
 * درس واحد. المطابقة بالعنوان من غير مادة ما بتكفيش، عشان درس بنفس
 * الاسم في مادة تانية ما يسرقش حالة الخطة.
 */
const sessionsForEntry = (entry: IndexEntry, prepared: PreparedSession[]): StudySession[] => {
  const matched: StudySession[] = [];
  const normalizedChapterAr = entry.isChapterEntry ? entry.normalizedTitle : '';
  for (const item of prepared) {
    if (entry.curriculumLessonId && item.lessonId === entry.curriculumLessonId) {
      matched.push(item.session);
      continue;
    }
    if (!sessionMatchesSubject(entry, item)) continue;
    const titleHit =
      entry.normalizedTitle.length > 0 && item.titles.includes(entry.normalizedTitle);
    const chapterHit =
      entry.isChapterEntry &&
      normalizedChapterAr.length > 0 &&
      item.chapterTitleAr === normalizedChapterAr;
    const pageHit =
      entry.pageFrom !== undefined &&
      item.pageFrom !== undefined &&
      item.pageTo !== undefined &&
      // احتواء في اتجاه من الاتنين، مش مجرد تقاطع على الحافة
      ((item.pageFrom >= entry.pageFrom && item.pageTo <= (entry.pageTo ?? entry.pageFrom)) ||
        (entry.pageFrom >= item.pageFrom && (entry.pageTo ?? entry.pageFrom) <= item.pageTo));
    if (titleHit || chapterHit || pageHit) matched.push(item.session);
  }
  return matched;
};

const planPlaceOf = (
  entry: IndexEntry,
  sessions: PreparedSession[],
  today: string | undefined
): { planStatus: LessonPlanStatus; planDate?: string } => {
  const matched = sessionsForEntry(entry, sessions);
  if (matched.length === 0) return { planStatus: 'not-in-plan' };
  // جلسة الدراسة هي مكان الدرس؛ المراجعة المتباعدة بتورث الهوية بس
  // مكانها مش مكان الدرس الأصلي، فبتتاخد بس لو مفيش جلسة دراسة
  const study = matched.filter(session => session.kind === 'study');
  const pool = study.length > 0 ? study : matched;
  const open = pool
    .filter(session => !session.isCompleted)
    .sort((a, b) => (isoOf(a.date) ?? '9999-99-99').localeCompare(isoOf(b.date) ?? '9999-99-99'));
  if (open.length > 0) {
    const next = open[0];
    const date = isoOf(next.date);
    if (!date || !today) return { planStatus: 'upcoming', ...(date ? { planDate: date } : {}) };
    if (date < today) return { planStatus: 'overdue', planDate: date };
    if (date === today) return { planStatus: 'today', planDate: date };
    return { planStatus: 'upcoming', planDate: date };
  }
  const doneDates = pool
    .map(session => isoOf(session.completedAt) ?? isoOf(session.date))
    .filter((date): date is string => date !== undefined)
    .sort();
  const last = doneDates[doneDates.length - 1];
  return { planStatus: 'done', ...(last ? { planDate: last } : {}) };
};

/** ترتيب المطابقة: عنوان مطابق، فبداية عنوان، فجوّه العنوان، فباب/مادة */
const rankOf = (entry: IndexEntry, query: string, tokens: string[]): number | null => {
  const title = entry.normalizedTitle;
  if (title === query) return 0;
  if (title.startsWith(query)) return 1;
  const words = title.split(' ').filter(Boolean);
  if (words.some(word => word.startsWith(query))) return 2;
  if (title.includes(query)) return 2;
  if (tokens.length > 1 && tokens.every(token => title.includes(token))) return 2;
  const elsewhere = `${entry.normalizedChapter} ${entry.normalizedSubject}`.trim();
  if (elsewhere && (elsewhere.includes(query) || tokens.every(token => elsewhere.includes(token)))) {
    return 3;
  }
  // كلمات البحث متوزعة بين العنوان والباب أو المادة
  const all = `${title} ${elsewhere}`;
  if (tokens.length > 1 && tokens.every(token => all.includes(token))) return 3;
  return null;
};

export interface LessonSearchOptions {
  /** جلسات الخطة الحالية لحالة كل نتيجة؛ غيابها = «مش في خطتك» للكل */
  sessions?: StudySession[] | null;
  /** النهاردة YYYY-MM-DD بتوقيت الطالب؛ غيابه بيخلي المفتوح «جاي» */
  today?: string;
  /** مادة واحدة بعينها فوق فلتر الفهرس */
  subjectId?: string;
  limit?: number;
}

const clampLimit = (limit: unknown): number => {
  const n = typeof limit === 'number' ? limit : Number(limit);
  if (!Number.isFinite(n)) return DEFAULT_LESSON_SEARCH_LIMIT;
  return Math.min(MAX_LESSON_SEARCH_LIMIT, Math.max(1, Math.floor(n)));
};

/** بحث في فهرس مبني: ترتيب ثابت، سقف صارم، وحالة خطة لكل نتيجة */
export const searchLessonIndex = (
  index: LessonSearchIndex | null | undefined,
  query: string,
  options: LessonSearchOptions = {}
): LessonSearchResult[] => {
  const normalized = normalizeSearchText(asText(query));
  if (normalized.length < MIN_LESSON_SEARCH_LENGTH || !index || !Array.isArray(index.entries)) {
    return [];
  }
  const tokens = normalized.split(' ').filter(Boolean);
  const subjectId = asText(options.subjectId);
  const sessions = prepareSessions(Array.isArray(options.sessions) ? options.sessions : []);
  const today = isoOf(options.today);

  const hits: Array<{ entry: IndexEntry; rank: number }> = [];
  for (const entry of index.entries) {
    if (subjectId && !entry.subjectKeys.has(subjectId) && entry.subjectId !== subjectId) continue;
    const rank = rankOf(entry, normalized, tokens);
    if (rank !== null) hits.push({ entry, rank });
  }
  hits.sort((a, b) => a.rank - b.rank || a.entry.order - b.entry.order);

  return hits.slice(0, clampLimit(options.limit)).map(({ entry, rank }) => ({
    id: entry.id,
    title: entry.title,
    subjectId: entry.subjectId,
    subjectNameAr: entry.subjectNameAr,
    subjectNameEn: entry.subjectNameEn,
    ...(entry.chapterTitleAr ? { chapterTitleAr: entry.chapterTitleAr } : {}),
    ...(entry.chapterTitleEn ? { chapterTitleEn: entry.chapterTitleEn } : {}),
    ...(entry.curriculumLessonId ? { curriculumLessonId: entry.curriculumLessonId } : {}),
    ...(entry.bankLessonId ? { bankLessonId: entry.bankLessonId } : {}),
    ...(entry.bookKey ? { bookKey: entry.bookKey } : {}),
    ...(entry.questionCount !== undefined ? { questionCount: entry.questionCount } : {}),
    ...(entry.reviewCount !== undefined ? { reviewCount: entry.reviewCount } : {}),
    ...(entry.pageFrom !== undefined ? { pageFrom: entry.pageFrom } : {}),
    ...(entry.pageTo !== undefined ? { pageTo: entry.pageTo } : {}),
    ...planPlaceOf(entry, sessions, today),
    source: entry.source,
    rank
  }));
};

/** اختصار لبناء الفهرس والبحث مرة واحدة (الاختبارات والاستخدام العابر) */
export const searchLessons = (
  input: LessonSearchIndexInput & LessonSearchOptions & { query: string }
): LessonSearchResult[] => searchLessonIndex(buildLessonSearchIndex(input), input.query, input);
