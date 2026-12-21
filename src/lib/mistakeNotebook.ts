/**
 * دفتر الأخطاء: الأسئلة اللي الطالب غلط فيها في اختبارات اتصححت،
 * متجمعة عشان يعيد محاولتها بعد أيام بدل ما تتنسي. منطق نقي بيتختبر.
 * =================================================================
 * المصدر: تصحيح اختبار الدرس نفسه (`LessonQuiz`)، من لحظة ما الميزة
 * دي نزلت وبس. النتائج القديمة في `quizResults` صح/إجمالي من غير
 * أسئلة بعينها، فمفيش حاجة نرجع لها منها والدفتر بيبدأ فاضي بصراحة.
 *
 * التخزين: `student.mistakeNotebook` غايب خالص لحد أول غلطة، وآخر
 * ٢٠٠ سؤال بس (ملف الطالب مستند واحد بيتبعت كامل مع كل تعديل، نفس
 * منطق `quizResults`). السؤال اللي اتجاوب صح بعد كده بيتمسح من
 * النشط وبيتعلّم `masteredAt`، وبيتشال الأول لما السقف يضغط.
 * مفيش `undefined` جوه أي سجل أبدًا (Firestore بيرفضه جوه مصفوفة).
 *
 * قاعدة ولي الأمر (قرار آدم ٢٠/١٢/٢٠٢٦، نفس lessonWeakness): نتيجة
 * الاختبار وتفاصيل الضعف بتروح لولي الأمر لو تقاريره مشمولة في
 * الباقة، وإلا للطالب نفسه. الدفتر عند الطالب أداة مراجعة مش تقرير:
 * أسئلة يعيد محاولتها ومعادها، من غير درجات ولا نسب ولا تاريخ نتائج.
 * العدّادات المجمعة لكل مادة وعدد مرات الغلط تفاصيل ضعف، فبتتشال من
 * شكل البيانات نفسه في `notebookViewForAudience` لما تقارير ولي الأمر
 * في الباقة، وبتظهر بس للي من حقه التفاصيل (ولي الأمر المشمول، أو
 * الطالب لو مش مشمول). المدرس مش طرف هنا: مراجعة وإضافة أسئلة بس.
 *
 * المواعيد: أول غلطة إعادة بعد ٣ أيام، ولو غلط تاني بعد ٧ أيام من
 * آخر غلطة (أول خطوتين من مراجعة الدروس المتباعدة في spacedReview).
 */
import type { MistakeEntry } from '../types/index.ts';
import { SPACED_REVIEW_OFFSETS } from './spacedReview.ts';
import { cairoTodayIso, isIsoDate } from './examCountdown.ts';

/** سقف الدفتر: آخر ٢٠٠ سؤال، والمتقن بيخرج قبل النشط */
export const MAX_MISTAKES = 200;
/** إعادة المحاولة: أول غلطة +٣ أيام، وغلطة تانية +٧ من آخر غلطة */
export const MISTAKE_REVIEW_OFFSETS = [SPACED_REVIEW_OFFSETS[0], SPACED_REVIEW_OFFSETS[1]] as const;

const MAX_PROMPT_CHARS = 500;
const MAX_ANSWER_CHARS = 300;
const MAX_OPTION_CHARS = 200;
const MAX_OPTIONS = 8;
const MAX_TITLE_CHARS = 160;
const DAY_MS = 24 * 3600 * 1000;

const addDays = (iso: string, days: number): string =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

const cleanText = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

const cleanIso = (value: unknown): string =>
  typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : '';

const cleanOptions = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [])
    .map(option => cleanText(option, MAX_OPTION_CHARS))
    .filter(Boolean)
    .slice(0, MAX_OPTIONS);

/** سجل خام من المستند لسجل صالح، أو null لو بايظ (بيترمي مش بيتصلّح بالتخمين) */
const toEntry = (raw: unknown): MistakeEntry | null => {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const questionId = cleanText(r.questionId, 200);
  const lessonId = cleanText(r.lessonId, 200);
  const prompt = cleanText(r.prompt, MAX_PROMPT_CHARS);
  const answer = cleanText(r.answer, MAX_ANSWER_CHARS);
  const format = r.format === 'mcq' ? 'mcq' : r.format === 'blank' ? 'blank' : null;
  if (!questionId || !lessonId || !prompt || !answer || !format) return null;
  const options = format === 'mcq' ? cleanOptions(r.options) : [];
  // اختيار من متعدد من غير اختيارات ما ينفعش يتعاد، فالسجل بايظ
  if (format === 'mcq' && options.length < 2) return null;
  const attemptsRaw = Math.round(Number(r.attempts));
  const lastWrongAt = cleanIso(r.lastWrongAt);
  const firstWrongAt = cleanIso(r.firstWrongAt) || lastWrongAt;
  const dueOn = isIsoDate(r.dueOn) ? r.dueOn : '';
  const masteredAt = cleanIso(r.masteredAt);
  const subject = cleanText(r.subject, 60);
  return {
    questionId,
    lessonId,
    lessonTitle: cleanText(r.lessonTitle, MAX_TITLE_CHARS),
    ...(subject ? { subject } : {}),
    prompt,
    format,
    ...(options.length > 0 ? { options } : {}),
    answer,
    attempts: Number.isFinite(attemptsRaw) && attemptsRaw > 0 ? attemptsRaw : 1,
    firstWrongAt,
    lastWrongAt,
    // معاد بايظ بيتحسب من آخر غلطة بدل ما السؤال يفضل من غير معاد
    dueOn: dueOn || (lastWrongAt ? addDays(cairoTodayIso(lastWrongAt) || lastWrongAt.slice(0, 10), MISTAKE_REVIEW_OFFSETS[0]) : ''),
    ...(masteredAt ? { masteredAt } : {})
  };
};

/**
 * بينضّف الدفتر اللي جاي من المستند: البايظ بيترمي، والتكرار لنفس
 * السؤال بيندمج (أكتر محاولات وأحدث غلطة، والنشط بيكسب المتقن لو
 * الغلطة أحدث من الإتقان)، والسقف بيطبّق. الناتج دايمًا صالح للحفظ.
 */
export const sanitizeMistakes = (raw: unknown): MistakeEntry[] => {
  const byQuestion = new Map<string, MistakeEntry>();
  for (const item of Array.isArray(raw) ? raw : []) {
    const entry = toEntry(item);
    if (!entry) continue;
    const existing = byQuestion.get(entry.questionId);
    if (!existing) {
      byQuestion.set(entry.questionId, entry);
      continue;
    }
    const newer = entry.lastWrongAt >= existing.lastWrongAt ? entry : existing;
    const older = newer === entry ? existing : entry;
    byQuestion.set(entry.questionId, {
      ...newer,
      attempts: Math.max(existing.attempts, entry.attempts),
      firstWrongAt: [existing.firstWrongAt, entry.firstWrongAt].filter(Boolean).sort()[0] || newer.firstWrongAt,
      // الإتقان بيتلغي بس لو فيه غلطة أحدث منه فعلًا
      ...(newer.masteredAt && newer.masteredAt >= newer.lastWrongAt
        ? { masteredAt: newer.masteredAt }
        : older.masteredAt && older.masteredAt >= newer.lastWrongAt
          ? { masteredAt: older.masteredAt }
          : {})
    });
    // masteredAt اللي اتلغى لازم يختفي خالص، مش يفضل من النسخة الأحدث
    const merged = byQuestion.get(entry.questionId)!;
    if (merged.masteredAt && merged.masteredAt < merged.lastWrongAt) {
      const { masteredAt: _dropped, ...rest } = merged;
      byQuestion.set(entry.questionId, rest);
    }
  }
  return capMistakes([...byQuestion.values()]);
};

/** السقف: المتقن الأقدم بيخرج الأول، وبعده النشط الأقدم غلطة */
const capMistakes = (list: MistakeEntry[]): MistakeEntry[] => {
  if (list.length <= MAX_MISTAKES) return list;
  const byAge = (a: MistakeEntry, b: MistakeEntry) =>
    (a.masteredAt || a.lastWrongAt).localeCompare(b.masteredAt || b.lastWrongAt);
  const mastered = list.filter(e => e.masteredAt).sort(byAge);
  const active = list.filter(e => !e.masteredAt).sort(byAge);
  const keep = new Set<string>();
  // النشط أولوية: بنحتفظ بأحدث نشط لحد السقف، والمتقن بيملأ اللي فاضل بس
  for (const entry of active.slice(-MAX_MISTAKES)) keep.add(entry.questionId);
  const room = MAX_MISTAKES - keep.size;
  if (room > 0) for (const entry of mastered.slice(-room)) keep.add(entry.questionId);
  return list.filter(e => keep.has(e.questionId));
};

/** نتيجة سؤال واحد في اختبار اتصحح: السؤال كما اتعرض واتجاوب صح ولا غلط */
export interface QuizQuestionOutcome {
  questionId: string;
  prompt: string;
  format: 'mcq' | 'blank';
  options?: string[];
  answer: string;
  correct: boolean;
}

export interface RecordMistakesInput {
  lessonId: string;
  lessonTitle: string;
  /** مفتاح المادة من مفتاح الكتاب لو معروف */
  subject?: string;
  outcomes: QuizQuestionOutcome[];
}

const dueAfterWrong = (attempts: number, wrongDay: string): string =>
  addDays(wrongDay, attempts <= 1 ? MISTAKE_REVIEW_OFFSETS[0] : MISTAKE_REVIEW_OFFSETS[1]);

/**
 * بيسجّل نتيجة اختبار اتصحح في الدفتر: الغلط بيضاف أو بيجدّد معاده
 * وبيزوّد محاولاته، والصح لسؤال كان في الدفتر بيعلّمه متقن وبيخرجه
 * من النشط. الصح لسؤال مش في الدفتر ما بيعملش حاجة.
 */
export const recordQuizMistakes = (
  previous: MistakeEntry[] | null | undefined,
  input: RecordMistakesInput,
  now: Date = new Date()
): MistakeEntry[] => {
  const list = sanitizeMistakes(previous);
  const lessonId = cleanText(input?.lessonId, 200);
  if (!lessonId || !Array.isArray(input?.outcomes)) return list;
  const at = now instanceof Date && Number.isFinite(now.getTime()) ? now.toISOString() : new Date().toISOString();
  const today = cairoTodayIso(at) || at.slice(0, 10);
  const lessonTitle = cleanText(input.lessonTitle, MAX_TITLE_CHARS);
  const subject = cleanText(input.subject, 60);
  const byQuestion = new Map(list.map(e => [e.questionId, e]));

  // نفس السؤال مكرر في نفس الدفعة (بنك بايظ أو درسين بنفس الـid):
  // آخر نتيجة هي الحالة، والمحاولة بتتعد مرة واحدة مش مرتين
  const deduped = new Map<string, QuizQuestionOutcome>();
  for (const outcome of input.outcomes) {
    const id = cleanText(outcome?.questionId, 200);
    if (id) deduped.set(id, outcome);
  }
  for (const outcome of deduped.values()) {
    const questionId = cleanText(outcome?.questionId, 200);
    if (!questionId) continue;
    const existing = byQuestion.get(questionId);
    if (outcome.correct) {
      if (existing && !existing.masteredAt) {
        byQuestion.set(questionId, { ...existing, masteredAt: at });
      }
      continue;
    }
    const prompt = cleanText(outcome.prompt, MAX_PROMPT_CHARS);
    const answer = cleanText(outcome.answer, MAX_ANSWER_CHARS);
    const format = outcome.format === 'mcq' ? 'mcq' : outcome.format === 'blank' ? 'blank' : null;
    if (!prompt || !answer || !format) continue;
    const options = format === 'mcq' ? cleanOptions(outcome.options) : [];
    if (format === 'mcq' && options.length < 2) continue;
    const attempts = existing && !existing.masteredAt ? existing.attempts + 1 : 1;
    byQuestion.set(questionId, {
      questionId,
      lessonId,
      lessonTitle: lessonTitle || existing?.lessonTitle || '',
      ...(subject || existing?.subject ? { subject: subject || existing!.subject } : {}),
      prompt,
      format,
      ...(options.length > 0 ? { options } : {}),
      answer,
      attempts,
      firstWrongAt: existing && !existing.masteredAt && existing.firstWrongAt ? existing.firstWrongAt : at,
      lastWrongAt: at,
      dueOn: dueAfterWrong(attempts, today)
      // masteredAt غايب: الغلطة رجّعت السؤال للدفتر النشط
    });
  }
  return capMistakes([...byQuestion.values()]);
};

/**
 * نتيجة إعادة محاولة من الدفتر نفسه: صح = متقن وبيخرج من النشط،
 * غلط = محاولة زيادة ومعاد جديد بعد ٧ أيام.
 */
export const markMistakeOutcome = (
  previous: MistakeEntry[] | null | undefined,
  questionId: string,
  correct: boolean,
  now: Date = new Date()
): MistakeEntry[] => {
  const list = sanitizeMistakes(previous);
  const id = cleanText(questionId, 200);
  const existing = list.find(e => e.questionId === id && !e.masteredAt);
  if (!existing) return list;
  const at = now instanceof Date && Number.isFinite(now.getTime()) ? now.toISOString() : new Date().toISOString();
  const today = cairoTodayIso(at) || at.slice(0, 10);
  return list.map(entry => {
    if (entry.questionId !== id) return entry;
    if (correct) return { ...entry, masteredAt: at };
    const attempts = entry.attempts + 1;
    return { ...entry, attempts, lastWrongAt: at, dueOn: dueAfterWrong(attempts, today) };
  });
};

export type MistakeDueState = 'due' | 'upcoming' | 'mastered';

export const mistakeDueState = (entry: MistakeEntry, today: string): MistakeDueState => {
  if (entry.masteredAt) return 'mastered';
  return isIsoDate(today) && entry.dueOn && entry.dueOn <= today ? 'due' : 'upcoming';
};

/** النشط بس، المستحق الأول وبعده الأقرب معادًا فالأحدث غلطة */
export const activeMistakes = (
  list: MistakeEntry[] | null | undefined,
  today: string
): MistakeEntry[] =>
  sanitizeMistakes(list)
    .filter(e => !e.masteredAt)
    .sort((a, b) => {
      const dueA = mistakeDueState(a, today) === 'due' ? 0 : 1;
      const dueB = mistakeDueState(b, today) === 'due' ? 0 : 1;
      return (
        dueA - dueB ||
        (a.dueOn || '9999-12-31').localeCompare(b.dueOn || '9999-12-31') ||
        b.lastWrongAt.localeCompare(a.lastWrongAt) ||
        a.questionId.localeCompare(b.questionId)
      );
    });

export interface MistakeLessonGroup {
  lessonId: string;
  lessonTitle: string;
  subject?: string;
  entries: MistakeEntry[];
  dueCount: number;
}

/** النشط متجمع بالدرس، والدروس اللي فيها مستحق الأول */
export const groupMistakesByLesson = (
  list: MistakeEntry[] | null | undefined,
  today: string
): MistakeLessonGroup[] => {
  const groups = new Map<string, MistakeLessonGroup>();
  for (const entry of activeMistakes(list, today)) {
    const group = groups.get(entry.lessonId) || {
      lessonId: entry.lessonId,
      lessonTitle: entry.lessonTitle || entry.lessonId,
      ...(entry.subject ? { subject: entry.subject } : {}),
      entries: [],
      dueCount: 0
    };
    group.entries.push(entry);
    if (mistakeDueState(entry, today) === 'due') group.dueCount += 1;
    groups.set(entry.lessonId, group);
  }
  return [...groups.values()].sort(
    (a, b) =>
      (b.dueCount > 0 ? 1 : 0) - (a.dueCount > 0 ? 1 : 0) ||
      a.lessonTitle.localeCompare(b.lessonTitle)
  );
};

export type MistakeAudience = 'student' | 'guardian';

/** تفاصيل الضعف من حق مين: ولي الأمر لو تقاريره في الباقة، وإلا الطالب */
export const mistakeDetailAllowed = (
  audience: MistakeAudience,
  guardianReportingInPlan: boolean
): boolean => (guardianReportingInPlan ? audience === 'guardian' : audience === 'student');

export interface MistakeSubjectCount {
  subject: string;
  active: number;
  due: number;
}

/**
 * عدّاد النشط والمستحق لكل مادة. بيرجع null لما الجمهور مالوش حق
 * التفاصيل، عشان الشاشة ما تعرضش عدّاد ضعف للي مش من حقه.
 */
export const mistakeCountsBySubject = (
  list: MistakeEntry[] | null | undefined,
  today: string,
  audience: MistakeAudience,
  guardianReportingInPlan: boolean
): MistakeSubjectCount[] | null => {
  if (!mistakeDetailAllowed(audience, guardianReportingInPlan)) return null;
  const bySubject = new Map<string, MistakeSubjectCount>();
  for (const entry of activeMistakes(list, today)) {
    const subject = entry.subject || 'unknown';
    const row = bySubject.get(subject) || { subject, active: 0, due: 0 };
    row.active += 1;
    if (mistakeDueState(entry, today) === 'due') row.due += 1;
    bySubject.set(subject, row);
  }
  return [...bySubject.values()].sort((a, b) => b.due - a.due || b.active - a.active || a.subject.localeCompare(b.subject));
};

/** سؤال في عرض الدفتر: المحاولات وتاريخ الغلط موجودين بس للي من حقه التفاصيل */
export interface MistakeViewEntry {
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
  attempts?: number;
  lastWrongAt?: string;
}

export interface MistakeViewGroup {
  lessonId: string;
  lessonTitle: string;
  subject?: string;
  entries: MistakeViewEntry[];
  dueCount: number;
}

export interface MistakeNotebookView {
  /** التفاصيل (عدّادات مواد ومحاولات) مسموحة للجمهور ده؟ */
  detail: boolean;
  groups: MistakeViewGroup[];
  /** عدّادات المواد، أو null لما التفاصيل محجوبة */
  countsBySubject: MistakeSubjectCount[] | null;
  activeCount: number;
  dueCount: number;
}

/**
 * عرض الدفتر لجمهور بعينه. الأسئلة ومعادها بيتعرضوا دايمًا (دي أداة
 * المراجعة نفسها، والطالب شاف الصح والغلط وقت التصحيح أصلًا)، لكن
 * مفيش درجات ولا نسب في أي عرض، وعدّادات المواد والمحاولات بتتشال
 * من البيانات لما تقارير ولي الأمر في الباقة واللي بيقرا هو الطالب.
 */
export const notebookViewForAudience = (
  list: MistakeEntry[] | null | undefined,
  today: string,
  audience: MistakeAudience,
  guardianReportingInPlan: boolean
): MistakeNotebookView => {
  const detail = mistakeDetailAllowed(audience, guardianReportingInPlan);
  const groups = groupMistakesByLesson(list, today).map(group => ({
    lessonId: group.lessonId,
    lessonTitle: group.lessonTitle,
    ...(group.subject ? { subject: group.subject } : {}),
    dueCount: group.dueCount,
    entries: group.entries.map(entry => ({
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
      ...(detail ? { attempts: entry.attempts, lastWrongAt: entry.lastWrongAt } : {})
    }))
  }));
  return {
    detail,
    groups,
    countsBySubject: mistakeCountsBySubject(list, today, audience, guardianReportingInPlan),
    activeCount: groups.reduce((n, g) => n + g.entries.length, 0),
    dueCount: groups.reduce((n, g) => n + g.dueCount, 0)
  };
};
