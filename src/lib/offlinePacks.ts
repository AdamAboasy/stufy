/**
 * حزمة أسئلة الأسبوع للأوفلاين: اختيار نقي + تنزيل في كاش المتصفح.
 * =================================================================
 * الطالب بينزّل بنوك دروسه الجاية مرة وهو عنده نت، وبعدها أسئلة الدروس
 * دي بتفتح من غير نت خالص. الحزمة مش «كل البنوك» (٣٩ ميجا): هي دروس
 * الخطة في أقرب ٧ أيام + دروس دفتر الأخطاء النشطة + الدروس اللي محتاجة
 * شغل، والدروس الضعيفة ما بتتضافش أصلًا لو تقارير ولي الأمر مشمولة في
 * الباقة، عشان قايمة الحزمة ما تسرّبش للطالب حاجة القاعدة حاجباها عنه
 * (شوف `weaknessAudience` في lessonWeakness).
 *
 * التخزين: كاش خاص بالحزمة (`PACK_CACHE_NAME`) منفصل عن كاش نسخة
 * التطبيق، والـservice worker بيحافظ عليه وقت التحديث وبيقرا منه
 * (`caches.match` بيدوّر في كل الكاشات). التنزيل بيعدّي بهيدر
 * `x-ssp-pack-download` عشان الـworker ما يرجّعش نسخة قديمة من كاشه
 * بدل الشبكة وقت التحديث. الاسم والهيدر مكررين في `public/sw.js`
 * بالحرف، وأي تغيير هنا لازم يقابله تغيير هناك.
 *
 * الحجم: بيتحسب من `bytes` اللي في مانيفست البنوك بس. لو بنك واحد
 * حجمه مش معروف، الإجمالي بيبقى `null` والواجهة بتقول عدد الملفات
 * والدروس بدل رقم مخترع.
 */
import {
  lessonForPagesIn,
  lessonViews,
  visibleCounts,
  type BankMeta,
  type HiddenByLesson,
  type LessonView
} from './questionIndex.ts';
import { bankSubjectsFor, partsOf } from './studentBanks.ts';
import { isAutoMarkable, isOpenQuestion, isPrintedQuestion, type GeneratedQuestion, type QuestionBank } from './questions.ts';
import { bankHasAnswers, mergeBankAnswers, type BankAnswers } from './protectedQuestions.ts';
import { fetchBankAnswers } from './questionAnswers.ts';
import { weakLessons } from './lessonWeakness.ts';
import type { MistakeEntry, QuizResult, StudySession } from '../types/index.ts';

/** اسم كاش الحزمة. لازم يطابق `PACK_CACHE` في public/sw.js بالحرف */
export const PACK_CACHE_NAME = 'ssp-question-packs-v1';
/** هيدر التنزيل اللي بيخلي الـservice worker يسيب الطلب يروح للشبكة */
export const PACK_DOWNLOAD_HEADER = 'x-ssp-pack-download';
/** مكان البنوك الساكنة. لازم يطابق `BASE` في src/data/questions/index.ts */
export const BANK_BASE_URL = '/data/questions/';
export const MANIFEST_URL = `${BANK_BASE_URL}manifest.json`;

/** نافذة الخطة: النهاردة و٦ أيام بعده */
export const PACK_WINDOW_DAYS = 7;
/**
 * سقوف الحزمة: أسبوع طالب حقيقي أقل من كده، والسقف بيحمي باقة النت.
 * سقف الملفات واسع شوية عشان المادة الواحدة ممكن يكون ليها نسخ لغة
 * (ar/en/fr) وكلها بتدخل لحد ما يبقى عندنا حقل لغة كتاب الطالب.
 */
export const MAX_PACK_FILES = 20;
export const MAX_PACK_LESSONS = 60;
export const MAX_PACK_IMAGES = 120;

export type PackSource = 'plan' | 'mistake' | 'weak';

export interface PackLesson {
  lessonId: string;
  title: string;
  bookKey: string;
  source: PackSource;
  /** تاريخ الجلسة أو معاد إعادة المحاولة (YYYY-MM-DD) لو معروف */
  date?: string;
  /** أسئلة الدرس الظاهرة من المانيفست */
  questions: number;
}

export interface PackFile {
  bookKey: string;
  file: string;
  url: string;
  lessons: PackLesson[];
  /** أسئلة الدروس المشمولة بس، مش البنك كله */
  questions: number;
  /** حجم ملف البنك من المانيفست، أو null لو مش معروف */
  bytes: number | null;
}

export interface OfflinePack {
  files: PackFile[];
  lessonCount: number;
  questionCount: number;
  /** مجموع أحجام البنوك لو كلها معروفة، وإلا null. الفهرس مش محسوب فيه */
  totalBytes: number | null;
  sourceCounts: Record<PackSource, number>;
  /** فيه دروس اتشالت عشان السقف، والواجهة لازم تقول كده */
  truncated: boolean;
  windowStart: string;
  windowEnd: string;
  /**
   * حد الأسئلة في الدرس الواحد حسب باقة الطالب (`PLAN_LIMITS.maxQuestionsPerLesson`).
   * Infinity = كل أسئلة الدرس. الرقم بيحكم حاجتين: عدّاد الحزمة، والبايتات اللي
   * بتنزل على الجهاز (شوف `capBankQuestions`).
   */
  perLessonCap: number;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const isIsoDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
};

export const addDaysIso = (iso: string, days: number): string => {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
};

/** اسم ملف بنك سليم: اسم بس، من غير مسارات. مانيفست بايظ ما يوديناش بره */
const SAFE_BANK_FILE = /^[A-Za-z0-9][A-Za-z0-9._-]*\.json$/;

const validMeta = (meta: unknown): meta is BankMeta => {
  if (!meta || typeof meta !== 'object') return false;
  const row = meta as BankMeta;
  return (
    typeof row.bookKey === 'string' &&
    row.bookKey.split('|').length === 4 &&
    typeof row.file === 'string' &&
    SAFE_BANK_FILE.test(row.file) &&
    Array.isArray(row.lessons)
  );
};

const validBytes = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : null;

export interface BuildPackParams {
  /** بنوك الطالب بعد فلترة المرحلة والمسار والمواد (`banksForStudent`) */
  metas: BankMeta[] | null | undefined;
  sessions?: StudySession[] | null;
  mistakes?: MistakeEntry[] | null;
  quizResults?: QuizResult[] | null;
  /**
   * الدروس الضعيفة تدخل الحزمة؟ بيتحسب بره من `weaknessAudience`:
   * true بس لو الضعف بيظهر للطالب نفسه. لو ولي الأمر هو اللي بيشوفه،
   * الدروس دي ما بتدخلش أصلًا فمفيش حاجة تتسرّب من قايمة الحزمة.
   */
  includeWeakLessons?: boolean;
  hiddenByLesson?: HiddenByLesson;
  stageId?: string | null;
  /** النهاردة YYYY-MM-DD بتوقيت الطالب */
  today: string;
  windowDays?: number;
  maxFiles?: number;
  maxLessons?: number;
  /**
   * حد أسئلة الدرس في باقة الطالب. غيابه = من غير حد (زي الطالب اللي على باقة
   * بتفتح كل الأسئلة). الحزمة بتنزّل نفس اللي الطالب مسموح له بيه في الشاشة،
   * مش بنك الدرس كله.
   */
  perLessonCap?: number;
}

/**
 * بيبني الحزمة من غير ما ينزّل حاجة. الأولوية: دروس الخطة الأقرب،
 * بعدها دفتر الأخطاء الأقرب معادًا، بعدها الأضعف. الدرس بيظهر مرة
 * واحدة بأول مصدر وصله، والبنك بيتنزّل مرة واحدة مهما كترت دروسه.
 */
export const buildOfflinePack = (params: BuildPackParams): OfflinePack => {
  const safe: BuildPackParams = params && typeof params === 'object' ? params : { metas: [], today: '' };
  params = safe;
  const today = isIsoDate(params.today) ? params.today : '';
  // سقوف صريحة: قيمة عبثية (Infinity أو مليار يوم) كانت بتوقع
  // addDaysIso بـRangeError بدل حزمة محدودة
  const capped = (value: number | undefined, fallback: number, cap: number): number => {
    const n = Math.floor(Number(value ?? fallback));
    return Number.isFinite(n) && n > 0 ? Math.min(n, cap) : fallback;
  };
  const windowDays = capped(params.windowDays, PACK_WINDOW_DAYS, 31);
  const maxFiles = capped(params.maxFiles, MAX_PACK_FILES, 100);
  const maxLessons = capped(params.maxLessons, MAX_PACK_LESSONS, 500);
  const windowEnd = today ? addDaysIso(today, windowDays - 1) : '';

  const metas = (Array.isArray(params.metas) ? params.metas : []).filter(validMeta);
  const lessonById = new Map<string, { meta: BankMeta; lesson: LessonView }>();
  for (const meta of metas) {
    for (const lesson of lessonViews(meta)) {
      if (!lessonById.has(lesson.lessonId)) lessonById.set(lesson.lessonId, { meta, lesson });
    }
  }

  const files: PackFile[] = [];
  const fileByBookKey = new Map<string, PackFile>();
  const seenLessons = new Set<string>();
  const sourceCounts: Record<PackSource, number> = { plan: 0, mistake: 0, weak: 0 };
  let lessonCount = 0;
  let truncated = false;

  const addLesson = (meta: BankMeta, lesson: LessonView, source: PackSource, date?: string): void => {
    if (seenLessons.has(lesson.lessonId)) return;
    const visible = visibleCounts(lesson, params.hiddenByLesson).total;
    const cap = params.perLessonCap;
    const questions = Number.isFinite(cap as number) ? Math.min(visible, Math.max(0, Math.floor(cap as number))) : visible;
    if (questions <= 0) return;
    if (lessonCount >= maxLessons) {
      truncated = true;
      return;
    }
    let file = fileByBookKey.get(meta.bookKey);
    if (!file) {
      if (files.length >= maxFiles) {
        truncated = true;
        return;
      }
      file = {
        bookKey: meta.bookKey,
        file: meta.file,
        url: `${BANK_BASE_URL}${meta.file}`,
        lessons: [],
        questions: 0,
        bytes: validBytes(meta.bytes)
      };
      fileByBookKey.set(meta.bookKey, file);
      files.push(file);
    }
    seenLessons.add(lesson.lessonId);
    file.lessons.push({
      lessonId: lesson.lessonId,
      title: lesson.title,
      bookKey: meta.bookKey,
      source,
      ...(date && isIsoDate(date) ? { date } : {}),
      questions
    });
    file.questions += questions;
    lessonCount += 1;
    sourceCounts[source] += 1;
  };

  // ١) دروس الخطة في النافذة. الجلسة بتتربط بدرس البنك بتقاطع الصفحات
  // زي شاشة الأسئلة، بس مقيدة ببنوك مادة الجلسة لو المادة معروفة،
  // عشان صفحات العربي ما تجيبش درس كيميا صفحاته متقاطعة بالصدفة.
  if (today) {
    const sessions = (Array.isArray(params.sessions) ? params.sessions : [])
      .filter(
        (session): session is StudySession =>
          Boolean(session) &&
          isIsoDate(session.date) &&
          session.date >= today &&
          session.date <= windowEnd &&
          session.kind !== 'mock' &&
          Number.isFinite(session.pageFrom) &&
          Number.isFinite(session.pageTo) &&
          session.pageFrom > 0 &&
          session.pageTo > 0
      )
      .sort((a, b) => a.date.localeCompare(b.date) || (a.dayIndex ?? 0) - (b.dayIndex ?? 0));
    for (const session of sessions) {
      const subjects = session.subjectId ? bankSubjectsFor(session.subjectId, params.stageId) : null;
      const candidates = subjects
        ? metas.filter(meta => subjects.includes(partsOf(meta.bookKey).subject))
        : metas;
      for (const meta of candidates) {
        const lesson = lessonForPagesIn(meta, session.pageFrom, session.pageTo);
        if (lesson) addLesson(meta, lesson, 'plan', session.date);
      }
    }
  }

  // ٢) دروس دفتر الأخطاء النشطة، الأقرب معاد إعادة محاولة الأول.
  // الدرس اللي بنكه مش في بنوك الطالب الحالية بيتشال: الحزمة بتخدم
  // شاشة الأسئلة، ودفتر الأخطاء نفسه شغال من غير بنك.
  const mistakeDue = new Map<string, string>();
  for (const entry of Array.isArray(params.mistakes) ? params.mistakes : []) {
    if (!entry || entry.masteredAt || typeof entry.lessonId !== 'string' || !entry.lessonId) continue;
    const due = isIsoDate(entry.dueOn) ? entry.dueOn : '9999-12-31';
    const current = mistakeDue.get(entry.lessonId);
    if (!current || due < current) mistakeDue.set(entry.lessonId, due);
  }
  for (const [lessonId, due] of [...mistakeDue.entries()].sort((a, b) => a[1].localeCompare(b[1]))) {
    const found = lessonById.get(lessonId);
    if (found) addLesson(found.meta, found.lesson, 'mistake', due === '9999-12-31' ? undefined : due);
  }

  // ٣) الدروس اللي محتاجة شغل، بس لو الضعف بيظهر للطالب نفسه.
  if (params.includeWeakLessons) {
    for (const weak of weakLessons(params.quizResults)) {
      const found = lessonById.get(weak.lessonId);
      if (found) addLesson(found.meta, found.lesson, 'weak');
    }
  }

  const totalBytes =
    files.length > 0 && files.every(file => file.bytes !== null)
      ? files.reduce((sum, file) => sum + (file.bytes ?? 0), 0)
      : null;

  return {
    files,
    lessonCount,
    questionCount: files.reduce((sum, file) => sum + file.questions, 0),
    totalBytes,
    sourceCounts,
    truncated,
    windowStart: today,
    windowEnd,
    perLessonCap: Number.isFinite(params.perLessonCap as number)
      ? Math.max(0, Math.floor(params.perLessonCap as number))
      : Infinity
  };
};

/**
 * بنك الدرس زي ما الطالب مسموح له بيه في باقته.
 *
 * الحزمة بتخزّن ملف البنك كامل من السيرفر (ملف ساكن، مفيش نسخة مقصوصة منه)،
 * فالطالب المجاني كان بياخد بنك الدرس كله على جهازه: ١٢٢ سؤال في درس بياخد
 * منه ١٠ في الشاشة. الدالة دي بتقصّ الأسئلة قبل ما تتخزن، بنفس ترتيب
 * `capSections` في الكويز: المطبوع المصحّح، المطبوع للمراجعة، بعدين المولّد.
 *
 * `perLessonCap` غير محدود = البنك زي ما هو (باقة بتفتح كل الأسئلة).
 */
export const capBankQuestions = (bank: QuestionBank, perLessonCap: number): QuestionBank => {
  if (!Number.isFinite(perLessonCap)) return bank;
  const cap = Math.max(0, Math.floor(perLessonCap));
  const rank = (q: GeneratedQuestion): number => {
    const printed = isPrintedQuestion(q);
    const open = isOpenQuestion(q);
    if (printed && !open && isAutoMarkable(q)) return 0;
    if (printed && open) return 1;
    if (!printed && !open && isAutoMarkable(q)) return 2;
    return 3;
  };
  const byLesson = new Map<string, GeneratedQuestion[]>();
  for (const q of bank.questions) {
    const list = byLesson.get(q.lessonId);
    if (list) list.push(q);
    else byLesson.set(q.lessonId, [q]);
  }
  const keptIds = new Set<string>();
  for (const list of byLesson.values()) {
    // الترتيب داخل الدرس ثابت: بنختار أول `cap` بالترتيب ده، وبعدين نرجّعهم
    // لترتيبهم الأصلي في البنك عشان الكويز ما يتلخبطش.
    const ordered = [...list].sort((a, b) => rank(a) - rank(b));
    for (const q of ordered.slice(0, cap)) keptIds.add(q.id);
  }
  const questions = bank.questions.filter(q => keptIds.has(q.id));
  const counts = new Map<string, number>();
  for (const q of questions) counts.set(q.lessonId, (counts.get(q.lessonId) ?? 0) + 1);
  return {
    ...bank,
    questions,
    perLesson: bank.perLesson.map(summary => ({ ...summary, count: counts.get(summary.lessonId) ?? 0 }))
  };
};

/** حجم مقروء للطالب. رقم بايظ بيطلع «غير معروف» مش صفر كاذب */
export const formatBytes = (bytes: number | null | undefined, isArabic: boolean): string => {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) {
    return isArabic ? 'غير معروف' : 'unknown';
  }
  const units = isArabic ? ['بايت', 'كيلوبايت', 'ميجابايت'] : ['B', 'KB', 'MB'];
  if (bytes < 1024) return `${Math.round(bytes)} ${units[0]}`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} ${units[1]}`;
  const mb = kb / 1024;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} ${units[2]}`;
};

/**
 * صور أسئلة الدروس المشمولة من بنك متنزّل، عشان السؤال اللي بيشاور
 * على شكل من الكتاب ما يفتحش أوفلاين بصورة مكسورة. مسارات ثابتة
 * تحت /questions/ بس، وأي حاجة غير كده بتتشال.
 */
export const extractBankImageUrls = (
  bank: unknown,
  lessonIds?: ReadonlySet<string>,
  cap: number = MAX_PACK_IMAGES
): string[] => {
  if (!bank || typeof bank !== 'object') return [];
  const questions = (bank as { questions?: unknown }).questions;
  if (!Array.isArray(questions)) return [];
  const urls: string[] = [];
  const seen = new Set<string>();
  for (const question of questions) {
    if (urls.length >= cap) break;
    if (!question || typeof question !== 'object') continue;
    const row = question as { lessonId?: unknown; image?: unknown };
    if (lessonIds && (typeof row.lessonId !== 'string' || !lessonIds.has(row.lessonId))) continue;
    const image = row.image;
    if (typeof image !== 'string') continue;
    if (!image.startsWith('/questions/') || image.includes('..') || image.includes('://')) continue;
    if (seen.has(image)) continue;
    seen.add(image);
    urls.push(image);
  }
  return urls;
};

/* ------------------------------------------------------------------ */
/*  التنزيل والحذف وحالة الكاش (بتتختبر بحقن بدائل)                     */
/* ------------------------------------------------------------------ */

export interface PackResponseLike {
  ok: boolean;
  status: number;
  clone: () => PackResponseLike;
  json: () => Promise<unknown>;
}

export type PackFetch = (
  url: string,
  init?: { headers?: Record<string, string>; signal?: AbortSignal }
) => Promise<PackResponseLike>;

export interface PackCacheLike {
  put: (url: string, response: PackResponseLike) => Promise<void>;
  delete: (url: string) => Promise<boolean>;
  match: (url: string) => Promise<unknown>;
}

export interface PackCacheStorageLike {
  open: (name: string) => Promise<PackCacheLike>;
  keys: () => Promise<string[]>;
  match: (url: string) => Promise<unknown>;
}

export interface PackProgress {
  /** ملفات خلصت (نجاح أو فشل) من إجمالي معروف لحد دلوقتي */
  done: number;
  total: number;
  url: string;
  kind: 'manifest' | 'bank' | 'image';
  ok: boolean;
}

export interface PackDownloadResult {
  /** روابط اتخزنت فعلًا في كاش الحزمة (فهرس + بنوك + صور) */
  storedUrls: string[];
  /** فشل صريح لكل ملف: بنك أو فهرس ما نزلش، وصور ما نزلتش لوحدها */
  failed: Array<{ url: string; kind: 'manifest' | 'bank' | 'image'; reason: string }>;
  cancelled: boolean;
  banksStored: number;
  banksTotal: number;
  imagesStored: number;
  imagesTotal: number;
}

const defaultFetch: PackFetch = (url, init) =>
  fetch(url, init) as unknown as Promise<PackResponseLike>;

const defaultCaches = (): PackCacheStorageLike | null =>
  typeof caches !== 'undefined' ? (caches as unknown as PackCacheStorageLike) : null;

export const packCacheSupported = (): boolean => defaultCaches() !== null;

/**
 * بينزّل الحزمة ملف ملف: الفهرس الأول، بعدها البنوك، وبعد كل بنك
 * صور دروسه المشمولة. فشل ملف ما بيوقفش الباقي وبيتقال في النتيجة،
 * والإلغاء بيوقف اللي جاي واللي اتخزن بيفضل وبيتقال إنه جزئي.
 * بعد تخزين أي ملف في كاش الحزمة بنشيل نسخته من باقي الكاشات، عشان
 * النسخة اللي الـservice worker يرجّعها أوفلاين تكون هي الجديدة.
 */
export const downloadOfflinePack = async (
  pack: OfflinePack,
  deps: {
    fetchFn?: PackFetch;
    cacheStorage?: PackCacheStorageLike | null;
    onProgress?: (progress: PackProgress) => void;
    signal?: AbortSignal;
    maxImages?: number;
    /**
     * جلب إجابات البنك من السيرفر. الإجابة مش في الملف الساكن (بتترجع من
     * `/api/question-answers` بعد تحقق الهوية والاستحقاق)، فلازم تتخزّن مع
     * البنك عشان المذاكرة أوفلاين تشتغل. بيتحقن في الاختبارات.
     */
    fetchAnswers?: (bookKey: string) => Promise<BankAnswers>;
  } = {}
): Promise<PackDownloadResult> => {
  const fetchFn = deps.fetchFn ?? defaultFetch;
  const cacheStorage = deps.cacheStorage === undefined ? defaultCaches() : deps.cacheStorage;
  const fetchAnswers = deps.fetchAnswers ?? fetchBankAnswers;
  const result: PackDownloadResult = {
    storedUrls: [],
    failed: [],
    cancelled: false,
    banksStored: 0,
    banksTotal: pack.files.length,
    imagesStored: 0,
    imagesTotal: 0
  };
  if (!cacheStorage) {
    result.failed.push({ url: MANIFEST_URL, kind: 'manifest', reason: 'cache-storage-unavailable' });
    return result;
  }
  const cache = await cacheStorage.open(PACK_CACHE_NAME);
  const maxImages = deps.maxImages ?? MAX_PACK_IMAGES;
  let done = 0;
  let total = 1 + pack.files.length;
  const imageQueue: string[] = [];
  const queuedImages = new Set<string>();

  const store = async (url: string, kind: PackProgress['kind']): Promise<PackResponseLike | null> => {
    if (deps.signal?.aborted) {
      result.cancelled = true;
      return null;
    }
    try {
      const response = await fetchFn(url, {
        headers: { [PACK_DOWNLOAD_HEADER]: '1' },
        signal: deps.signal
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await cache.put(url, response.clone());
      // نسخة الحزمة هي اللي تتقدم: أي نسخة أقدم في كاش تاني بتتشال
      for (const name of await cacheStorage.keys()) {
        if (name === PACK_CACHE_NAME) continue;
        const other = await cacheStorage.open(name);
        await other.delete(url).catch(() => false);
      }
      result.storedUrls.push(url);
      done += 1;
      deps.onProgress?.({ done, total, url, kind, ok: true });
      return response;
    } catch (err) {
      if (deps.signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
        result.cancelled = true;
        return null;
      }
      result.failed.push({
        url,
        kind,
        reason: err instanceof Error ? err.message : 'download-failed'
      });
      done += 1;
      deps.onProgress?.({ done, total, url, kind, ok: false });
      return null;
    }
  };

  await store(MANIFEST_URL, 'manifest');
  for (const file of pack.files) {
    if (result.cancelled) break;
    // الإلغاء: لو الطالب قفل الشاشة أو قطع، بنوقف عند أول ملف بعده.
    if (deps.signal?.aborted) {
      result.cancelled = true;
      break;
    }
    // البنك الساكن من غير إجابة: بنجيبه، وبعدين نجيب الإجابات من السيرفر،
    // وندمجهم، وبعدين نقصّ الأسئلة ونخزّن النسخة النهائية في كاش الحزمة.
    // لازم النسخة المخزّنة فيها إجابة، عشان المذاكرة أوفلاين تشتغل من غير نت.
    let bank: QuestionBank;
    try {
      const response = await fetchFn(file.url, {
        headers: { [PACK_DOWNLOAD_HEADER]: '1' },
        signal: deps.signal
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const raw = (await response.json()) as QuestionBank;
      bank = bankHasAnswers(raw) ? raw : mergeBankAnswers(raw, await fetchAnswers(file.bookKey));
    } catch (err) {
      if (deps.signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
        result.cancelled = true;
        break;
      }
      result.failed.push({
        url: file.url,
        kind: 'bank',
        reason: err instanceof Error ? err.message : 'download-failed'
      });
      done += 1;
      deps.onProgress?.({ done, total, url: file.url, kind: 'bank', ok: false });
      continue;
    }

    try {
      // البنك المقصوص هو اللي يفضل على الجهاز: طالب مجاني كان بينزّل بنك
      // الدرس كله (١٢٢ سؤال) وبيلعب منه ١٠ بس في الشاشة.
      const capped = capBankQuestions(bank, pack.perLessonCap);
      await cache.put(
        file.url,
        new Response(JSON.stringify(capped), { headers: { 'Content-Type': 'application/json' } })
      );
      // نسخة الحزمة هي اللي تتقدم: أي نسخة أقدم في كاش تاني بتتشال
      for (const name of await cacheStorage.keys()) {
        if (name === PACK_CACHE_NAME) continue;
        const other = await cacheStorage.open(name);
        await other.delete(file.url).catch(() => false);
      }
      result.storedUrls.push(file.url);
      result.banksStored += 1;
      done += 1;
      deps.onProgress?.({ done, total, url: file.url, kind: 'bank', ok: true });

      // صور دروس الحزمة من البنك ده. بنك مش JSON سليم: الصور بتتساب
      // والبنك نفسه متخزن، فمش بنعلن فشل بنك نجح تخزينه.
      const lessonIds = new Set(file.lessons.map(lesson => lesson.lessonId));
      for (const url of extractBankImageUrls(capped, lessonIds, maxImages)) {
        if (queuedImages.has(url) || result.imagesTotal >= maxImages) continue;
        queuedImages.add(url);
        imageQueue.push(url);
        result.imagesTotal += 1;
        total += 1;
      }
    } catch {
      // الصور اختيارية، البنك هو الأصل
    }
  }
  for (const url of imageQueue) {
    if (result.cancelled) break;
    const stored = await store(url, 'image');
    if (stored) result.imagesStored += 1;
  }
  return result;
};

/** أنهي روابط من دول موجودة في أي كاش دلوقتي؟ دي حالة «جاهزة أوفلاين» */
export const cachedPackUrls = async (
  urls: string[],
  cacheStorage: PackCacheStorageLike | null = defaultCaches()
): Promise<Set<string>> => {
  const found = new Set<string>();
  if (!cacheStorage) return found;
  for (const url of urls) {
    try {
      if (await cacheStorage.match(url)) found.add(url);
    } catch {
      // كاش مش قابل للقراءة: الرابط مش جاهز، وده اللي يتقال
    }
  }
  return found;
};

/** بيحذف روابط الحزمة من كل الكاشات، وبيرجع عدد اللي اتحذف فعلًا */
export const deletePackUrls = async (
  urls: string[],
  cacheStorage: PackCacheStorageLike | null = defaultCaches()
): Promise<number> => {
  if (!cacheStorage) return 0;
  let deleted = 0;
  for (const name of await cacheStorage.keys()) {
    const cache = await cacheStorage.open(name);
    for (const url of urls) {
      try {
        if (await cache.delete(url)) deleted += 1;
      } catch {
        // حذف فشل في كاش واحد ما يوقفش باقي الكاشات
      }
    }
  }
  return deleted;
};

/* ------------------------------------------------------------------ */
/*  مساحة التخزين وسجل آخر تنزيل                                        */
/* ------------------------------------------------------------------ */

export interface StorageEstimateLike {
  usage?: number;
  quota?: number;
}

export const storageEstimate = async (): Promise<StorageEstimateLike | null> => {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
    const estimate = await navigator.storage.estimate();
    return { usage: estimate.usage, quota: estimate.quota };
  } catch {
    return null;
  }
};

/** المساحة الفاضية اللي المتصفح سامح بيها للتطبيق، أو null لو مش معروفة */
export const freeStorageBytes = (estimate: StorageEstimateLike | null | undefined): number | null => {
  if (!estimate) return null;
  const { usage, quota } = estimate;
  if (typeof usage !== 'number' || typeof quota !== 'number') return null;
  if (!Number.isFinite(usage) || !Number.isFinite(quota) || quota <= 0) return null;
  return Math.max(0, quota - usage);
};

/** الحزمة أكبر من المساحة الفاضية المعروفة؟ مجهول مش معناه «تكفي» */
export const packExceedsFreeStorage = (
  estimate: StorageEstimateLike | null | undefined,
  neededBytes: number | null | undefined
): boolean => {
  const free = freeStorageBytes(estimate);
  if (free === null || typeof neededBytes !== 'number' || !Number.isFinite(neededBytes)) return false;
  return neededBytes > free;
};

export interface PackRecord {
  /** وقت آخر تنزيل اكتمل (ISO) */
  downloadedAt: string;
  /** الروابط اللي اتخزنت فعلًا، عشان الحذف يوصل للصور كمان */
  urls: string[];
  lessonCount: number;
  bytes: number | null;
}

export const packRecordKey = (studentId?: string | null): string =>
  `ssp_offline_pack_${studentId?.trim() ? encodeURIComponent(studentId.trim()) : 'anon'}`;

export const parsePackRecord = (raw: string | null | undefined): PackRecord | null => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PackRecord>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.downloadedAt !== 'string' || Number.isNaN(Date.parse(parsed.downloadedAt))) return null;
    return {
      downloadedAt: parsed.downloadedAt,
      // سقف على قائمة مصنوعة في التخزين: الحزمة الحقيقية ملفات وصور بس
      urls: Array.isArray(parsed.urls)
        ? parsed.urls.filter((url): url is string => typeof url === 'string').slice(0, 1000)
        : [],
      lessonCount:
        typeof parsed.lessonCount === 'number' && Number.isFinite(parsed.lessonCount)
          ? Math.max(0, Math.floor(parsed.lessonCount))
          : 0,
      bytes: validBytes(parsed.bytes)
    };
  } catch {
    return null;
  }
};

interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

const defaultStorage = (): StorageLike | null => {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
};

export const readPackRecord = (
  studentId?: string | null,
  storage: StorageLike | null = defaultStorage()
): PackRecord | null => {
  try {
    return storage ? parsePackRecord(storage.getItem(packRecordKey(studentId))) : null;
  } catch {
    return null;
  }
};

export const writePackRecord = (
  studentId: string | null | undefined,
  record: PackRecord,
  storage: StorageLike | null = defaultStorage()
): void => {
  try {
    storage?.setItem(packRecordKey(studentId), JSON.stringify(record));
  } catch {
    // سجل آخر تنزيل رفاهية عرض، فشله ما يبوظش التنزيل نفسه
  }
};

export const clearPackRecord = (
  studentId?: string | null,
  storage: StorageLike | null = defaultStorage()
): void => {
  try {
    storage?.removeItem(packRecordKey(studentId));
  } catch {
    // زي الكتابة: الحذف الحقيقي في الكاش، والسجل مجرد عرض
  }
};
