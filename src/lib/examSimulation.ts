/**
 * محاكاة امتحان مختلط مؤقتة: منطق نقي بيتختبر لوحده.
 * ====================================================
 * الأسئلة من دروس الطالب ذاكرها فعلا: جلسات خطة مكتملة، ودروس ضعيفة
 * من نتائج اختباراته المسجلة (`lessonWeakness`). مفيش سؤال مخترع
 * ومفيش درس ما اتذاكرش بيخش المحاكاة عشان نكمل العدد.
 *
 * البوابات نفس بوابات امتحان الدرس بالحرف (`tierGates`): المحاكاة
 * امتحان واحد بيتحسب على حد الامتحانات، وأسئلتها بتتحسب على حد
 * أسئلة اليوم، وحد الدرس الواحد بيقص اللي يتاخد من كل درس. الفرق
 * الوحيد إن مفيش وضع مراجعة هنا: امتحان مؤقت إجاباته مكشوفة مش
 * محاكاة، فاللي الباقة مانعاه بيقف برسالة الحد الصريحة.
 *
 * التوزيع على المواد بنسبة حمل المذاكرة (دقايق الجلسات المكتملة،
 * ودرس ضعيف بياخد وزن إضافي ثابت)، وبعدين على الدروس جوه المادة
 * بنفس النسبة. الاختيار ببذرة ثابتة من تاريخ اليوم: تحديث الصفحة
 * أو إعادة البدء في نفس اليوم ما بيبدلش الأسئلة.
 *
 * قاعدة ولي الأمر: النتيجة التفصيلية بتروح لولي الأمر لو تقاريره
 * مشمولة في الباقة، وإلا للطالب نفسه. `simulationResultView`
 * بتشيل الدرجة والنسبة من شكل البيانات نفسه لما الطالب مش صاحب
 * التفاصيل، وبيفضل له إتمام المحاولة ومراجعة كل سؤال.
 * المدرس مش طرف هنا: مراجعة وإضافة أسئلة بس، وغير مرتبط بالطلبة.
 */
import type { PlanUsage, QuizResult, StudySession } from '../types/index.ts';
import { weakLessons } from './lessonWeakness.ts';
import type { PlanLimits } from './plans.ts';
import { isUnlimited } from './plans.ts';
import {
  lessonForPagesIn,
  lessonViews,
  visibleCounts,
  type BankMeta,
  type HiddenByLesson,
  type LessonView
} from './questionIndex.ts';
import { gradeQuiz, isAutoMarkable, type GeneratedQuestion } from './questions.ts';
import { bankSubjectsFor, partsOf } from './studentBanks.ts';
import { examAllowance, questionAllowance, type LimitReason } from './tierGates.ts';
import type { QuizQuestionOutcome } from './mistakeNotebook.ts';

/** اختيارات عدد الأسئلة اللي الطالب بيختار منها */
export const SIMULATION_COUNTS = [10, 20, 30] as const;

/** أقل عدد يتعمل بيه امتحان له معنى. أقل من كده الحالة فاضية بصراحة */
export const MIN_SIMULATION_QUESTIONS = 5;

/** وقت كل سؤال بالثواني: دقيقتين، نفس إيقاع الامتحان الحقيقي تقريبا */
export const SECONDS_PER_QUESTION = 120;

/** وزن إضافي بالدقايق المكافئة لدرس ضعيف، زي المراجعة الأخيرة */
export const WEAK_LESSON_BONUS_MINUTES = 45;

/** أقل وزن لدرس اتذاكر حتى لو دقايق جلسته مش مسجلة صح */
const MIN_LESSON_WEIGHT_MINUTES = 15;

/** سقف دقايق جلسة واحدة في الوزن، عشان قيمة بايظة ما تسرقش التوزيع */
const MAX_SESSION_WEIGHT_MINUTES = 600;

export interface SimulationCandidateLesson {
  lessonId: string;
  lessonTitle: string;
  bookKey: string;
  /** مفتاح المادة من مفتاح الكتاب */
  subject: string;
  /** هوية درس المنهج لو معروفة من جلسة أو نتيجة سابقة */
  curriculumLessonId?: string;
  /** وزن التوزيع بالدقايق المكافئة */
  weightMinutes: number;
  /** أسئلة مصححة ظاهرة ينفع تتاخد من الدرس بعد حد الدرس في الباقة */
  available: number;
  /** الدرس ضعيف في آخر اختبار مسجل له */
  weak: boolean;
}

export interface SimulationLessonAllocation {
  lessonId: string;
  lessonTitle: string;
  bookKey: string;
  subject: string;
  curriculumLessonId?: string;
  count: number;
}

export interface SimulationSubjectAllocation {
  subject: string;
  count: number;
  lessons: SimulationLessonAllocation[];
}

export type SimulationStatus =
  | 'ready'
  | 'empty'
  | 'insufficient'
  | 'exam-blocked'
  | 'daily-blocked';

export type SimulationCap = 'bank' | 'daily' | 'per-lesson';

export interface SimulationSpec {
  status: SimulationStatus;
  /** العدد اللي الطالب طلبه بعد تطبيعه لاختيار معروف */
  requested: number;
  /** العدد الفعلي اللي هيتعرض، صفر لو الحالة مش جاهزة */
  totalQuestions: number;
  /** وقت الامتحان كله بالثواني */
  durationSeconds: number;
  /** بذرة الاختيار الثابتة لليوم */
  seed: string;
  /** دروس مرشحة من مذاكرة حقيقية، حتى لو الحالة مش جاهزة */
  candidates: SimulationCandidateLesson[];
  /** إجمالي الأسئلة المتاحة من الدروس المرشحة بعد حدود الباقة */
  availableTotal: number;
  allocations: SimulationSubjectAllocation[];
  /** إيه اللي قص العدد عن المطلوب، بصراحة */
  cappedBy: SimulationCap[];
  /** سبب حد الباقة لو الحالة واقفة بسببه */
  limitReason?: LimitReason;
  /** الباقي من حد أسئلة اليوم، Infinity يعني من غير حد */
  dailyLeft: number;
}

export interface SimulationInput {
  /** بنوك الطالب بعد فلترة المرحلة والمسار والمواد (`banksForStudent`) */
  metas: BankMeta[] | null | undefined;
  hiddenByLesson?: HiddenByLesson;
  /** جلسات الخطة كلها، المكتملة منها بس هي اللي بتتحسب مذاكرة */
  sessions: StudySession[] | null | undefined;
  quizResults: QuizResult[] | null | undefined;
  requestedCount: number;
  limits: PlanLimits;
  usage: PlanUsage | null | undefined;
  now: Date;
  /** بذرة اليوم، الشاشة بتبنيها من تاريخ اليوم وهوية الطالب */
  seed: string;
}

const cleanText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const safeMinutes = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.min(MAX_SESSION_WEIGHT_MINUTES, Math.round(n)) : 0;
};

/** العدد المطلوب بيترجع لأقرب اختيار معروف، والبايظ بيبقى أصغر اختيار */
export const normalizeSimulationCount = (value: unknown): number => {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n <= 0) return SIMULATION_COUNTS[0];
  let best: number = SIMULATION_COUNTS[0];
  for (const option of SIMULATION_COUNTS) {
    if (Math.abs(option - n) < Math.abs(best - n)) best = option;
  }
  return best;
};

/** وقت امتحان من عدد أسئلة، بالثواني */
export const simulationDurationSeconds = (questionCount: number): number => {
  const n = Math.floor(Number(questionCount));
  return Number.isFinite(n) && n > 0 ? n * SECONDS_PER_QUESTION : 0;
};

interface LessonLookup {
  meta: BankMeta;
  lesson: LessonView;
}

/** درس بنك بهويته الكاملة من المانيفست، أو null لو مش في بنوك الطالب */
const lookupLesson = (metas: BankMeta[], lessonId: string): LessonLookup | null => {
  for (const meta of metas) {
    if (!lessonId.startsWith(`${meta.bookKey}|`)) continue;
    const lesson = lessonViews(meta).find(view => view.lessonId === lessonId);
    if (lesson) return { meta, lesson };
  }
  return null;
};

/**
 * درس البنك اللي جلسة مكتملة بتخصه: كتب مادة الجلسة بس هي اللي
 * بتتسأل، والمطابقة بتقاطع الصفحات زي اختبار آخر الجلسة. جلسة من
 * غير مادة معروفة بتتخطى بدل ما نخمن لها كتاب من صفحاتها.
 */
const lessonForSession = (metas: BankMeta[], session: StudySession): LessonLookup | null => {
  const subjectId = cleanText(session.subjectId);
  const pageFrom = Number(session.pageFrom);
  const pageTo = Number(session.pageTo);
  if (!subjectId || !Number.isFinite(pageFrom) || !Number.isFinite(pageTo)) return null;
  let best: (LessonLookup & { overlap: number }) | null = null;
  for (const meta of metas) {
    const parts = partsOf(meta.bookKey);
    if (!bankSubjectsFor(subjectId, parts.stage).includes(parts.subject)) continue;
    const lesson = lessonForPagesIn(meta, pageFrom, pageTo);
    if (!lesson) continue;
    const overlap =
      Math.min(Math.max(pageFrom, pageTo), lesson.pageTo) -
      Math.max(Math.min(pageFrom, pageTo), lesson.printedPage) +
      1;
    if (overlap <= 0) continue;
    if (!best || overlap > best.overlap || (overlap === best.overlap && meta.bookKey < best.meta.bookKey)) {
      best = { meta, lesson, overlap };
    }
  }
  return best;
};

/**
 * الدروس المرشحة: مكتملة في الخطة أو ضعيفة في آخر اختبار.
 * الوزن دقايق الجلسات المكتملة، والضعيف بياخد وزن إضافي حتى لو
 * مالوش جلسة مكتملة. درس مالوش أسئلة مصححة ظاهرة بيخرج، ودرس
 * مكرر بيندمج مرة واحدة.
 */
export const simulationCandidates = (input: {
  metas: BankMeta[] | null | undefined;
  hiddenByLesson?: HiddenByLesson;
  sessions: StudySession[] | null | undefined;
  quizResults: QuizResult[] | null | undefined;
  limits: PlanLimits;
}): { candidates: SimulationCandidateLesson[]; cappedByPerLesson: boolean } => {
  const metas = (Array.isArray(input.metas) ? input.metas : []).filter(
    meta => meta && typeof meta.bookKey === 'string' && Array.isArray(meta.lessons)
  );
  const perLessonCap = isUnlimited(input.limits.maxQuestionsPerLesson)
    ? Infinity
    : Math.max(0, Math.floor(input.limits.maxQuestionsPerLesson));
  const byLesson = new Map<string, SimulationCandidateLesson>();
  let cappedByPerLesson = false;

  const upsert = (
    found: LessonLookup,
    addMinutes: number,
    weak: boolean,
    curriculumLessonId: string
  ) => {
    const graded = visibleCounts(found.lesson, input.hiddenByLesson).graded;
    if (graded <= 0) return;
    if (graded > perLessonCap) cappedByPerLesson = true;
    const available = Math.min(graded, perLessonCap);
    if (available <= 0) return;
    const existing = byLesson.get(found.lesson.lessonId);
    if (existing) {
      existing.weightMinutes += addMinutes;
      existing.weak = existing.weak || weak;
      if (!existing.curriculumLessonId && curriculumLessonId) {
        existing.curriculumLessonId = curriculumLessonId;
      }
      return;
    }
    byLesson.set(found.lesson.lessonId, {
      lessonId: found.lesson.lessonId,
      lessonTitle: found.lesson.title,
      bookKey: found.meta.bookKey,
      subject: partsOf(found.meta.bookKey).subject,
      ...(curriculumLessonId ? { curriculumLessonId } : {}),
      weightMinutes: addMinutes,
      available,
      weak
    });
  };

  for (const session of Array.isArray(input.sessions) ? input.sessions : []) {
    if (!session || typeof session !== 'object') continue;
    if (!session.isCompleted || session.kind === 'mock') continue;
    const found = lessonForSession(metas, session);
    if (!found) continue;
    upsert(found, safeMinutes(session.durationMinutes), false, cleanText(session.lessonId));
  }

  for (const weak of weakLessons(input.quizResults)) {
    const found = lookupLesson(metas, weak.lessonId);
    if (!found) continue;
    upsert(found, 0, true, cleanText(weak.curriculumLessonId));
  }

  const candidates = [...byLesson.values()].map(candidate => ({
    ...candidate,
    weightMinutes:
      Math.max(MIN_LESSON_WEIGHT_MINUTES, candidate.weightMinutes) +
      (candidate.weak ? WEAK_LESSON_BONUS_MINUTES : 0)
  }));
  candidates.sort(
    (a, b) =>
      a.subject.localeCompare(b.subject) ||
      b.weightMinutes - a.weightMinutes ||
      a.lessonId.localeCompare(b.lessonId)
  );
  return { candidates, cappedByPerLesson };
};

interface Allocatable {
  key: string;
  weight: number;
  cap: number;
}

/**
 * توزيع عدد صحيح بنسبة الوزن وبأكبر باقي، مع سقف لكل عنصر وإعادة
 * توزيع اللي فاضل على اللي لسه عنده مكان. الحسم ثابت بالمفتاح،
 * فالنتيجة ما بتتهزش بين رسمة ورسمة.
 */
const allocate = (items: Allocatable[], total: number): Map<string, number> => {
  const out = new Map<string, number>(items.map(item => [item.key, 0]));
  let left = Math.max(0, Math.min(Math.floor(total), items.reduce((sum, i) => sum + i.cap, 0)));
  let active = items.filter(item => item.cap > 0 && item.weight > 0);
  while (left > 0 && active.length > 0) {
    const weightSum = active.reduce((sum, item) => sum + item.weight, 0);
    const shares = active.map(item => {
      const exact = (left * item.weight) / weightSum;
      const room = item.cap - (out.get(item.key) ?? 0);
      return { item, exact, floor: Math.min(room, Math.floor(exact)), room };
    });
    let given = 0;
    for (const share of shares) {
      out.set(share.item.key, (out.get(share.item.key) ?? 0) + share.floor);
      given += share.floor;
    }
    let remainder = left - given;
    const byRemainder = [...shares].sort(
      (a, b) =>
        b.exact - Math.floor(b.exact) - (a.exact - Math.floor(a.exact)) ||
        b.item.weight - a.item.weight ||
        a.item.key.localeCompare(b.item.key)
    );
    for (const share of byRemainder) {
      if (remainder <= 0) break;
      if ((out.get(share.item.key) ?? 0) >= share.item.cap) continue;
      out.set(share.item.key, (out.get(share.item.key) ?? 0) + 1);
      remainder -= 1;
      given += 1;
    }
    left -= given;
    const nextActive = active.filter(item => (out.get(item.key) ?? 0) < item.cap);
    // مفيش تقدم ومفيش مكان: بنقف بدل ما نلف للأبد على بيانات بايظة
    if (given === 0 || nextActive.length === 0) break;
    active = nextActive;
  }
  return out;
};

/**
 * مواصفة المحاكاة كاملة من بيانات حقيقية: الحالة، العدد الفعلي،
 * التوزيع، والوقت. البوابات بتتفحص هنا مرة واحدة قبل البدء،
 * ومفيش فحص في النص بعد ما الامتحان يبدأ.
 */
export const buildSimulationSpec = (input: SimulationInput): SimulationSpec => {
  const requested = normalizeSimulationCount(input.requestedCount);
  const seed = cleanText(input.seed);
  const { candidates, cappedByPerLesson } = simulationCandidates(input);
  const availableTotal = candidates.reduce((sum, candidate) => sum + candidate.available, 0);
  const base: SimulationSpec = {
    status: 'empty',
    requested,
    totalQuestions: 0,
    durationSeconds: 0,
    seed,
    candidates,
    availableTotal,
    allocations: [],
    cappedBy: cappedByPerLesson ? ['per-lesson'] : [],
    dailyLeft: Infinity
  };
  if (candidates.length === 0 || availableTotal === 0) return base;

  const now = input.now instanceof Date && Number.isFinite(input.now.getTime()) ? input.now : new Date();
  const exams = examAllowance(input.limits, input.usage, now);
  if (!exams.allowed) return { ...base, status: 'exam-blocked', limitReason: exams.reason };

  // حد أسئلة اليوم هو سقف الإجمالي، وحد الدرس اتطبق أصلا على كل
  // درس مرشح لوحده، فمش بيقص إجمالي المحاكاة مرة تانية
  const questions = questionAllowance(
    { ...input.limits, maxQuestionsPerLesson: Infinity },
    input.usage,
    requested,
    now
  );
  if (questions.allowed <= 0) {
    return { ...base, status: 'daily-blocked', limitReason: questions.reason, dailyLeft: questions.dailyLeft };
  }

  const totalQuestions = Math.min(requested, availableTotal, questions.allowed);
  const cappedBy: SimulationCap[] = [...base.cappedBy];
  if (availableTotal < requested) cappedBy.push('bank');
  if (questions.allowed < requested) cappedBy.push('daily');
  if (totalQuestions < MIN_SIMULATION_QUESTIONS) {
    return { ...base, status: 'insufficient', cappedBy, dailyLeft: questions.dailyLeft };
  }

  const bySubject = new Map<string, SimulationCandidateLesson[]>();
  for (const candidate of candidates) {
    const list = bySubject.get(candidate.subject) ?? [];
    list.push(candidate);
    bySubject.set(candidate.subject, list);
  }
  const subjectCounts = allocate(
    [...bySubject.entries()].map(([subject, lessons]) => ({
      key: subject,
      weight: lessons.reduce((sum, lesson) => sum + lesson.weightMinutes, 0),
      cap: lessons.reduce((sum, lesson) => sum + lesson.available, 0)
    })),
    totalQuestions
  );

  const allocations: SimulationSubjectAllocation[] = [];
  for (const [subject, lessons] of [...bySubject.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const subjectTotal = subjectCounts.get(subject) ?? 0;
    if (subjectTotal <= 0) continue;
    const lessonCounts = allocate(
      lessons.map(lesson => ({
        key: lesson.lessonId,
        weight: lesson.weightMinutes,
        cap: lesson.available
      })),
      subjectTotal
    );
    const lessonAllocations = lessons
      .map(lesson => ({
        lessonId: lesson.lessonId,
        lessonTitle: lesson.lessonTitle,
        bookKey: lesson.bookKey,
        subject: lesson.subject,
        ...(lesson.curriculumLessonId ? { curriculumLessonId: lesson.curriculumLessonId } : {}),
        count: lessonCounts.get(lesson.lessonId) ?? 0
      }))
      .filter(lesson => lesson.count > 0);
    allocations.push({
      subject,
      count: lessonAllocations.reduce((sum, lesson) => sum + lesson.count, 0),
      lessons: lessonAllocations
    });
  }

  const allocatedTotal = allocations.reduce((sum, subject) => sum + subject.count, 0);
  return {
    ...base,
    status: 'ready',
    totalQuestions: allocatedTotal,
    durationSeconds: simulationDurationSeconds(allocatedTotal),
    allocations,
    cappedBy,
    dailyLeft: questions.dailyLeft
  };
};

/** تجزئة ثابتة صغيرة: نفس البذرة والسؤال بيدوا نفس الرقم دايما */
const hashRank = (seed: string, questionId: string): number => {
  const text = `${seed}|${questionId}`;
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

export interface SelectedSimulationQuestion {
  question: GeneratedQuestion;
  lessonId: string;
  lessonTitle: string;
  bookKey: string;
  subject: string;
  curriculumLessonId?: string;
}

/**
 * اختيار الأسئلة الفعلية من بنوك الدروس الموزعة. المصحح آليا بس،
 * من غير تكرار، وبترتيب ثابت من البذرة. بنك أصغر من التوزيع
 * بيصغر الامتحان بصراحة بدل ما يخترع أسئلة أو يسرق من درس تاني.
 * الترتيب النهائي بيخلط المواد بنفس البذرة، فالامتحان مختلط فعلا
 * مش بلوكات مادة ورا مادة.
 */
export const selectSimulationQuestions = (
  spec: SimulationSpec,
  pools: Map<string, GeneratedQuestion[]> | Record<string, GeneratedQuestion[]>
): SelectedSimulationQuestion[] => {
  if (!spec || spec.status !== 'ready') return [];
  const poolOf = (lessonId: string): GeneratedQuestion[] => {
    const pool = pools instanceof Map ? pools.get(lessonId) : pools?.[lessonId];
    return Array.isArray(pool) ? pool : [];
  };
  const seen = new Set<string>();
  const selected: SelectedSimulationQuestion[] = [];
  for (const subject of spec.allocations) {
    for (const lesson of subject.lessons) {
      const inPool = new Set<string>();
      const pool = poolOf(lesson.lessonId)
        .filter(question => {
          if (
            !question ||
            typeof question.id !== 'string' ||
            !question.id.trim() ||
            question.lessonId !== lesson.lessonId ||
            !isAutoMarkable(question) ||
            seen.has(question.id) ||
            inPool.has(question.id)
          ) {
            return false;
          }
          inPool.add(question.id);
          return true;
        })
        .sort(
          (a, b) =>
            hashRank(spec.seed, a.id) - hashRank(spec.seed, b.id) || a.id.localeCompare(b.id)
        );
      for (const question of pool.slice(0, lesson.count)) {
        seen.add(question.id);
        selected.push({
          question,
          lessonId: lesson.lessonId,
          lessonTitle: lesson.lessonTitle,
          bookKey: lesson.bookKey,
          subject: lesson.subject,
          ...(lesson.curriculumLessonId ? { curriculumLessonId: lesson.curriculumLessonId } : {})
        });
      }
    }
  }
  return selected.sort(
    (a, b) =>
      hashRank(`${spec.seed}|order`, a.question.id) - hashRank(`${spec.seed}|order`, b.question.id) ||
      a.question.id.localeCompare(b.question.id)
  );
};

export interface SimulationLessonResult {
  lessonId: string;
  curriculumLessonId?: string;
  lessonTitle: string;
  subject: string;
  correct: number;
  total: number;
  outcomes: QuizQuestionOutcome[];
}

export interface SimulationResults {
  correct: number;
  total: number;
  /** نتيجة كل درس لوحده، عشان الضعف ودفتر الأخطاء ياخدوا حقهم */
  perLesson: SimulationLessonResult[];
}

/**
 * تصحيح المحاكاة وتجميعها لكل درس: كل سؤال بيتحسب مرة واحدة في
 * درسه، والمجموع هو مجموع الدروس. اللي ما اتجاوبش غلط، زي
 * التسليم لما الوقت يخلص بالظبط.
 */
export const gradeSimulation = (
  selected: SelectedSimulationQuestion[],
  answers: Record<string, string>
): SimulationResults => {
  const list = Array.isArray(selected) ? selected : [];
  const byLesson = new Map<string, SelectedSimulationQuestion[]>();
  // سؤال مكرر (نفس الـid في درسين من بنك بايظ) بيتحسب مرة واحدة:
  // إجابته واحدة أصلًا، وعدّه مرتين بيضخّم الدرجة ودفتر الأخطاء
  const seenQuestions = new Set<string>();
  for (const item of list) {
    if (!item || typeof item !== 'object' || !item.question || typeof item.question.id !== 'string') continue;
    if (seenQuestions.has(item.question.id)) continue;
    seenQuestions.add(item.question.id);
    const group = byLesson.get(item.lessonId) ?? [];
    group.push(item);
    byLesson.set(item.lessonId, group);
  }
  const perLesson: SimulationLessonResult[] = [];
  for (const group of byLesson.values()) {
    const graded = gradeQuiz(
      group.map(item => item.question),
      answers ?? {}
    );
    const wrongIds = new Set(graded.wrong.map(wrong => wrong.question.id));
    const first = group[0];
    perLesson.push({
      lessonId: first.lessonId,
      ...(first.curriculumLessonId ? { curriculumLessonId: first.curriculumLessonId } : {}),
      lessonTitle: first.lessonTitle,
      subject: first.subject,
      correct: graded.correct,
      total: graded.total,
      outcomes: group.map(item => ({
        questionId: item.question.id,
        prompt: item.question.prompt,
        format: item.question.format === 'mcq' ? 'mcq' : 'blank',
        ...(item.question.format === 'mcq' && item.question.options
          ? { options: item.question.options }
          : {}),
        answer: item.question.answer,
        correct: !wrongIds.has(item.question.id)
      }))
    });
  }
  return {
    correct: perLesson.reduce((sum, lesson) => sum + lesson.correct, 0),
    total: perLesson.reduce((sum, lesson) => sum + lesson.total, 0),
    perLesson
  };
};

export interface SimulationResultView {
  /** الطالب صاحب التفاصيل ولا ولي الأمر */
  showScore: boolean;
  correct?: number;
  total?: number;
  percent?: number;
}

/**
 * عرض النتيجة للطالب: الدرجة والنسبة موجودين في البيانات بس لو
 * تقارير ولي الأمر مش مشمولة في الباقة. لو مشمولة، العرض إتمام
 * ومراجعة أسئلة بس، والتفاصيل في تقرير ولي الأمر.
 */
export const simulationResultView = (input: {
  correct: number;
  total: number;
  guardianReportingInPlan: boolean;
}): SimulationResultView => {
  if (input?.guardianReportingInPlan) return { showScore: false };
  const total = Math.max(0, Math.floor(Number(input?.total)) || 0);
  const correct = Math.min(total, Math.max(0, Math.floor(Number(input?.correct)) || 0));
  return {
    showScore: true,
    correct,
    total,
    percent: total > 0 ? Math.round((correct / total) * 100) : 0
  };
};
