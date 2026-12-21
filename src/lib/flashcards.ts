/**
 * بطاقات مراجعة (فلاش كاردز) من دفتر الأخطاء: منطق نقي بيتختبر.
 * ==============================================================
 * المصدر الوحيد هو أسئلة دفتر الأخطاء النشطة نفسها (أسئلة مدرسين
 * اتصححت في اختبارات وغلط فيها الطالب)، فمفيش أسئلة مخترعة ومفيش
 * مصدر تاني. دروس الضعف بتقدّم بطاقاتها جوّه كل طبقة (مستحق/جاي)
 * بس لما تفاصيل الضعف من حق اللي بيقرا أصلًا.
 *
 * قاعدة ولي الأمر (نفس mistakeNotebook): البطاقة أداة مذاكرة، السؤال
 * وإجابته بيبانوا للطالب عشان يراجع، لكن مفيش درجات ولا نسب ولا
 * تاريخ نتائج في أي عرض. عدّادات المواد وعدد مرات الغلط وعلامة
 * «درس محتاج شغل» تفاصيل ضعف: بتتشال من شكل البيانات نفسه لما
 * تقارير ولي الأمر مشمولة في الباقة واللي بيقرا هو الطالب، وترتيب
 * دروس الضعف نفسه ما بيشتغلش في الحالة دي عشان الترتيب ما يبقاش
 * تسريب صامت. المدرس مش طرف: مراجعة وإضافة أسئلة بس.
 *
 * الإتقان بصراحة: قلب الكارت وقول «عارفها» مراجعة مش إتقان، لأن
 * الإجابة اتشافت قبل الحكم (نفس قاعدة الدفتر لما الإجابة بتتعرض قبل
 * المحاولة). فـ«عارفها» ما بتخرّجش السؤال من الدفتر وما بتغيّرش
 * معاده؛ الإتقان بيحصل بس لما الطالب يجاوب صح من غير ما يشوف
 * الإجابة، في إعادة محاولة الدفتر أو في اختبار. و«لسه بتعلّمها»
 * مش محاولة غلط متصححة، فعدد المحاولات ما بيزيدش، لكن المعاد
 * بيقرّب لبكرة لو كان أبعد من كده عشان السؤال يرجع قريب؛ ولو
 * مستحق النهاردة أو فات معاده بيفضل مستحق زي ما هو.
 */
import type { MistakeEntry } from '../types/index.ts';
import {
  activeMistakes,
  mistakeCountsBySubject,
  mistakeDetailAllowed,
  mistakeDueState,
  sanitizeMistakes,
  type MistakeAudience,
  type MistakeSubjectCount
} from './mistakeNotebook.ts';
import { cairoTodayIso, isIsoDate } from './examCountdown.ts';

/** سقف الجولة الواحدة: المستحق الأول، والباقي بيستنى جولة تانية */
export const MAX_FLASHCARDS_PER_SESSION = 20;
/** الكارت اللي الطالب لسه بيتعلّمه بيرجع في الجولة مرتين بالكتير */
export const MAX_CARD_RETURNS = 2;

const DAY_MS = 24 * 3600 * 1000;

const addDays = (iso: string, days: number): string =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** بطاقة في عرض الطالب: المحاولات وعلامة الضعف موجودين بس للي من حقه التفاصيل */
export interface Flashcard {
  questionId: string;
  lessonId: string;
  lessonTitle: string;
  subject?: string;
  prompt: string;
  format: 'mcq' | 'blank';
  options?: string[];
  answer: string;
  dueOn: string;
  due: boolean;
  /** من درس محتاج شغل؟ غايبة خالص لما التفاصيل محجوبة */
  fromWeakLesson?: boolean;
  attempts?: number;
}

export interface FlashcardDeck {
  /** التفاصيل (عدّادات مواد ومحاولات وعلامة ضعف) مسموحة للجمهور ده؟ */
  detail: boolean;
  cards: Flashcard[];
  /** النشط كله قبل سقف الجولة */
  activeCount: number;
  dueCount: number;
  upcomingCount: number;
  /** عدّادات المواد، أو null لما التفاصيل محجوبة */
  countsBySubject: MistakeSubjectCount[] | null;
}

export interface BuildFlashcardDeckInput {
  /** النهاردة YYYY-MM-DD بتوقيت القاهرة */
  today: string;
  audience?: MistakeAudience;
  guardianReportingInPlan: boolean;
  /**
   * دروس محتاجة شغل (lessonId بنك الأسئلة من lessonWeakness).
   * بتتقدّم بطاقاتها بس لما التفاصيل مسموحة، وغير كده بتتجاهل خالص.
   */
  weakLessonIds?: Iterable<string> | null;
  limit?: number;
}

/** بذرة خلط ثابتة من نص: نفس اليوم نفس الترتيب، ويوم تاني ترتيب تاني */
const seedFrom = (text: string): number => {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

const mulberry32 = (seed: number): (() => number) => {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const shuffled = <T>(list: T[], seedText: string): T[] => {
  const out = [...list];
  const random = mulberry32(seedFrom(seedText));
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

const normalizePrompt = (prompt: string): string =>
  prompt.replace(/\s+/g, ' ').trim().toLowerCase();

const cleanWeakLessonIds = (value: unknown): Set<string> => {
  const ids = new Set<string>();
  if (!value || typeof value === 'string') return ids;
  try {
    for (const item of value as Iterable<unknown>) {
      if (typeof item === 'string' && item.trim()) ids.add(item.trim());
    }
  } catch {
    return new Set();
  }
  return ids;
};

/**
 * بيبني مجموعة البطاقات: النشط بس (المتقن بره)، المستحق الأول وبعده
 * اللي معاده جاي، وجوّه كل طبقة بطاقات دروس الضعف الأول لما
 * التفاصيل مسموحة. الخلط ببذرة اليوم جوّه كل طبقة، فالمستحق ما
 * بيقعش ورا اللي لسه معاده ما جاش مهما اتخلط. التكرار لنفس السؤال
 * أو نفس النص بيطلع بطاقة واحدة، والسقف بيقص من الآخر.
 */
export const buildFlashcardDeck = (
  mistakes: MistakeEntry[] | null | undefined,
  input: BuildFlashcardDeckInput
): FlashcardDeck => {
  const today = isIsoDate(input?.today) ? input.today : '';
  const audience: MistakeAudience = input?.audience === 'guardian' ? 'guardian' : 'student';
  const guardianInPlan = Boolean(input?.guardianReportingInPlan);
  const detail = mistakeDetailAllowed(audience, guardianInPlan);
  const weakLessonIds = detail ? cleanWeakLessonIds(input?.weakLessonIds) : new Set<string>();
  const limitRaw = Math.round(Number(input?.limit));
  const limit =
    Number.isFinite(limitRaw) && limitRaw > 0
      ? Math.min(limitRaw, MAX_FLASHCARDS_PER_SESSION)
      : MAX_FLASHCARDS_PER_SESSION;

  const active = activeMistakes(mistakes, today);
  // نفس النص بسؤالين: اللي غلط فيه أكتر هو اللي يفضل، تاريخه أغنى
  const seenPrompts = new Set<string>();
  const keptIds = new Set<string>();
  for (const entry of [...active].sort((a, b) => b.attempts - a.attempts)) {
    const key = normalizePrompt(entry.prompt);
    if (!key || seenPrompts.has(key)) continue;
    seenPrompts.add(key);
    keptIds.add(entry.questionId);
  }
  const deduped = active.filter(entry => keptIds.has(entry.questionId));

  const bucketOf = (entry: MistakeEntry): number => {
    const due = mistakeDueState(entry, today) === 'due';
    const weak = weakLessonIds.has(entry.lessonId);
    return due ? (weak ? 0 : 1) : weak ? 2 : 3;
  };
  const seedDay = today || 'undated';
  const ordered: MistakeEntry[] = [];
  for (let bucket = 0; bucket <= 3; bucket += 1) {
    ordered.push(...shuffled(deduped.filter(e => bucketOf(e) === bucket), `${seedDay}:${bucket}`));
  }

  const cards: Flashcard[] = ordered.slice(0, limit).map(entry => ({
    questionId: entry.questionId,
    lessonId: entry.lessonId,
    lessonTitle: entry.lessonTitle,
    ...(entry.subject ? { subject: entry.subject } : {}),
    prompt: entry.prompt,
    format: entry.format,
    ...(entry.options ? { options: entry.options } : {}),
    answer: entry.answer,
    dueOn: entry.dueOn,
    due: mistakeDueState(entry, today) === 'due',
    ...(detail
      ? { fromWeakLesson: weakLessonIds.has(entry.lessonId), attempts: entry.attempts }
      : {})
  }));

  return {
    detail,
    cards,
    activeCount: deduped.length,
    dueCount: deduped.filter(e => mistakeDueState(e, today) === 'due').length,
    upcomingCount: deduped.filter(e => mistakeDueState(e, today) !== 'due').length,
    countsBySubject: mistakeCountsBySubject(mistakes, today, audience, guardianInPlan)
  };
};

export type FlashcardVerdict = 'know' | 'learning';

/** حالة جولة: طابور البطاقات اللي لسه جاية، واللي خلصت بحكمها */
export interface FlashcardSession {
  queue: string[];
  total: number;
  knownIds: string[];
  learningIds: string[];
  /** كل كارت رجع كام مرة في الجولة دي */
  returns: Record<string, number>;
}

export const createFlashcardSession = (
  cards: Array<Pick<Flashcard, 'questionId'>> | null | undefined
): FlashcardSession => {
  const queue: string[] = [];
  for (const card of Array.isArray(cards) ? cards : []) {
    const id = typeof card?.questionId === 'string' ? card.questionId.trim() : '';
    if (id && !queue.includes(id)) queue.push(id);
  }
  return { queue, total: queue.length, knownIds: [], learningIds: [], returns: {} };
};

export const currentFlashcardId = (session: FlashcardSession): string | null =>
  session?.queue?.[0] ?? null;

/**
 * حكم الطالب على الكارت الحالي بعد ما قلبه: «عارفها» بتخرّجه من
 * الجولة، و«لسه بتعلّمها» بترجّعه آخر الطابور لحد سقف الرجوع،
 * وبعدها بتخرّجه من الجولة وهو متسجل لسه بيتعلّمه. الحكم على كارت
 * مش هو الحالي أو جولة خلصت ما بيعملش حاجة.
 */
export const answerFlashcard = (
  session: FlashcardSession,
  questionId: string,
  verdict: FlashcardVerdict
): FlashcardSession => {
  if (!session || !Array.isArray(session.queue) || session.queue[0] !== questionId) return session;
  const [, ...rest] = session.queue;
  const knownIds = Array.isArray(session.knownIds) ? session.knownIds : [];
  const learningIds = Array.isArray(session.learningIds) ? session.learningIds : [];
  const returns = session.returns && typeof session.returns === 'object' ? session.returns : {};
  if (verdict === 'know') {
    return {
      ...session,
      queue: rest,
      knownIds: knownIds.includes(questionId) ? knownIds : [...knownIds, questionId],
      learningIds: learningIds.filter(id => id !== questionId),
      returns
    };
  }
  const returned = (Number(returns[questionId]) || 0) + 1;
  const requeue = returned <= MAX_CARD_RETURNS && rest.length > 0;
  return {
    ...session,
    // كارت وحيد فاضل: بيفضل مكانه لحد ما الطالب يقول عارفها أو ينهي
    // الجولة، إلا لو وصل سقف الرجوع فبيخرج وهو لسه بيتعلّمه
    queue: requeue ? [...rest, questionId] : returned > MAX_CARD_RETURNS ? rest : [questionId],
    knownIds,
    learningIds: learningIds.includes(questionId) ? learningIds : [...learningIds, questionId],
    returns: { ...returns, [questionId]: returned }
  };
};

export interface FlashcardProgress {
  total: number;
  /** بطاقات خرجت من الطابور خلاص */
  done: number;
  remaining: number;
  known: number;
  learning: number;
  finished: boolean;
}

export const flashcardProgress = (session: FlashcardSession): FlashcardProgress => {
  const total = Math.max(0, Math.round(Number(session?.total)) || 0);
  const remaining = Array.isArray(session?.queue) ? session.queue.length : 0;
  return {
    total,
    done: Math.max(0, total - remaining),
    remaining,
    known: Array.isArray(session?.knownIds) ? session.knownIds.length : 0,
    learning: Array.isArray(session?.learningIds) ? session.learningIds.length : 0,
    finished: total > 0 && remaining === 0
  };
};

export interface FlashcardVerdictResult {
  mistakes: MistakeEntry[];
  /** المعاد الجديد لو «لسه بتعلّمها» قرّبته، وnull لو مفيش تغيير يستاهل حفظ */
  rescheduledTo: string | null;
}

/**
 * بيطبّق حكم البطاقة على دفتر الأخطاء نفسه، بنفس حقل الحفظ اللي
 * الدفتر بيستخدمه. «عارفها» بعد قلب الكارت مراجعة: الدفتر ما
 * بيتغيرش والسؤال ما بيبقاش متقن. «لسه بتعلّمها» بتقرّب المعاد
 * لبكرة لو كان أبعد، من غير ما تزود محاولات الغلط لأن مفيش إجابة
 * اتصححت. سؤال متقن أو مش موجود ما بيتلمسش.
 */
export const applyFlashcardVerdict = (
  previous: MistakeEntry[] | null | undefined,
  questionId: string,
  verdict: FlashcardVerdict,
  now: Date = new Date()
): FlashcardVerdictResult => {
  const list = sanitizeMistakes(previous);
  const id = typeof questionId === 'string' ? questionId.trim() : '';
  const existing = list.find(e => e.questionId === id && !e.masteredAt);
  if (!existing || verdict !== 'learning') return { mistakes: list, rescheduledTo: null };
  const at =
    now instanceof Date && Number.isFinite(now.getTime()) ? now.toISOString() : new Date().toISOString();
  const today = cairoTodayIso(at) || at.slice(0, 10);
  if (!isIsoDate(today)) return { mistakes: list, rescheduledTo: null };
  const tomorrow = addDays(today, 1);
  if (existing.dueOn && existing.dueOn <= tomorrow) {
    return { mistakes: list, rescheduledTo: null };
  }
  return {
    mistakes: list.map(entry =>
      entry.questionId === id ? { ...entry, dueOn: tomorrow } : entry
    ),
    rescheduledTo: tomorrow
  };
};
