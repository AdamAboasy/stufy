/**
 * اختبار تحديد مستوى قصير: منطق نقي بيتختبر لوحده.
 * ==================================================
 * الهدف بذرة بيانات حقيقية لطالب لسه مفيش عنده نتائج اختبارات، عشان
 * الضعف وتشخيص المواد وخطة الإنقاذ يشتغلوا من أول أسبوع بدل ما
 * يستنوا أول اختبار درس. سؤالين من كل مادة من مواد الطالب، بسقف
 * عشرين سؤال، ومن غير مؤقت: اللي بنقيسه المستوى مش سرعة الحل،
 * والمؤقت هنا هيخوف طالب جديد من غير ما يضيف معلومة.
 *
 * العينة: طالب جديد بياخد من أول دروس المنهج في كل مادة. طالب راجع
 * عنده جلسات مكتملة بياخد من الدروس اللي قبل نقطة خطته الحالية
 * (آخر صفحة وصلها في المادة)، ومادة لسه ما بدأهاش بتاخد من أولها.
 * الاختيار ببذرة ثابتة من هوية الطالب وتاريخ المحاولة، فتحديث
 * الصفحة أو إعادة البدء في نفس اليوم ما بيبدلش الأسئلة، واختيار
 * الأسئلة نفسه وتصحيحها وتجميعها لكل درس من `examSimulation`
 * زي ما هي، فالنتيجة بتتسجل نتيجة درس عادية في `quizResults`
 * والغلط بيروح دفتر الأخطاء من نفس المسار.
 *
 * البوابات نفس بوابات امتحان الدرس (`tierGates`): الاختبار امتحان
 * واحد على حد الامتحانات وأسئلته على حد أسئلة اليوم وحد الدرس
 * الواحد بيقص اللي يتاخد من كل درس. الفرق عن المحاكاة إن اللي
 * باقته مانعة الامتحان (المجاني مثلا) بياخد وضع مراجعة زي امتحان
 * الدرس بالحرف: الأسئلة بتتعرض وإجاباتها بتنكشف عند الطلب، ومفيش
 * تصحيح ولا تسجيل ولا بذرة للخطة، وده بيتقال له صراحة قبل ما يبدأ.
 *
 * قاعدة ولي الأمر: النتيجة التفصيلية بتروح لولي الأمر لو تقاريره
 * مشمولة في الباقة، وإلا للطالب نفسه. `placementResultView` بتشيل
 * الدرجة والنسبة وتفصيل المواد من شكل البيانات نفسه لما الطالب
 * مش صاحب التفاصيل. المدرس مش طرف هنا: مراجعة وإضافة أسئلة بس،
 * وغير مرتبط بالطلبة.
 */
import type { PlacementDiagnosticState, PlanUsage, QuizResult, StudySession } from '../types/index.ts';
import {
  gradeSimulation,
  selectSimulationQuestions,
  simulationResultView,
  type SelectedSimulationQuestion,
  type SimulationLessonResult,
  type SimulationResults,
  type SimulationSpec,
  type SimulationSubjectAllocation
} from './examSimulation.ts';
import type { PlanLimits } from './plans.ts';
import { isUnlimited } from './plans.ts';
import {
  lessonViews,
  visibleCounts,
  type BankMeta,
  type HiddenByLesson,
  type LessonView
} from './questionIndex.ts';
import type { GeneratedQuestion } from './questions.ts';
import { bankSubjectsFor, partsOf } from './studentBanks.ts';
import { examAllowance, questionAllowance, type LimitReason } from './tierGates.ts';

/** سؤالين من كل مادة: عينة صغيرة من كل مادة أحسن من تركيز على مادة واحدة */
export const PLACEMENT_QUESTIONS_PER_SUBJECT = 2;
/** سقف الاختبار كله، ومواد أكتر من كده بتاخد سؤال واحد قبل ما مادة تتشال */
export const MAX_PLACEMENT_QUESTIONS = 20;
/** أقل عدد يبني صورة لها معنى. أقل من كده الحالة غير كافية بصراحة */
export const MIN_PLACEMENT_QUESTIONS = 4;
/** الإعادة والتذكير بعد التأجيل: شهر تقريبا، وبيتقال كده للطالب */
export const PLACEMENT_RETAKE_DAYS = 30;
/** طالب جديد: العينة من أول ستة دروس في المادة، مش من نص المنهج */
const NEW_STUDENT_EARLY_LESSONS = 6;

export type PlacementMode = 'exam' | 'review';
export type PlacementStatus = 'ready' | 'empty' | 'insufficient' | 'daily-blocked';
export type PlacementCap = 'total' | 'daily' | 'bank' | 'per-lesson';

export interface PlacementSpec {
  status: PlacementStatus;
  /** امتحان بيتسجل، ولا مراجعة بإجابات مكشوفة لأن الباقة مانعة الامتحان */
  mode: PlacementMode;
  /** عنده مذاكرة أو نتائج قبل كده، فالعينة من قبل نقطة خطته */
  returning: boolean;
  totalQuestions: number;
  seed: string;
  allocations: SimulationSubjectAllocation[];
  /** مواد عندها أسئلة جاهزة، حتى لو السقف قص اللي اتاخد منها */
  subjectsAvailable: number;
  cappedBy: PlacementCap[];
  /** سبب حد الباقة: وضع المراجعة أو وقوف حد اليوم */
  limitReason?: LimitReason;
  dailyLeft: number;
}

export interface PlacementInput {
  /** بنوك الطالب بعد فلترة المرحلة والمسار والمواد (`banksForStudent`) */
  metas: BankMeta[] | null | undefined;
  hiddenByLesson?: HiddenByLesson;
  sessions: StudySession[] | null | undefined;
  quizResults: QuizResult[] | null | undefined;
  limits: PlanLimits;
  usage: PlanUsage | null | undefined;
  now: Date;
  /** بذرة المحاولة، الشاشة بتبنيها من هوية الطالب وتاريخ اليوم */
  seed: string;
}

const cleanText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** تجزئة ثابتة صغيرة، نفس فكرة بذرة المحاكاة */
const hashRank = (seed: string, key: string): number => {
  const text = `${seed}|${key}`;
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

const hasValidQuizData = (quizResults: QuizResult[] | null | undefined): boolean =>
  (Array.isArray(quizResults) ? quizResults : []).some(
    result =>
      result &&
      typeof result.lessonId === 'string' &&
      result.lessonId.trim() &&
      Number.isFinite(Number(result.total)) &&
      Number(result.total) > 0
  );

interface CompletedSession {
  subjectId: string;
  pageFrom: number;
  pageTo: number;
  curriculumLessonId: string;
}

const completedSessions = (sessions: StudySession[] | null | undefined): CompletedSession[] =>
  (Array.isArray(sessions) ? sessions : [])
    .filter(
      session =>
        session &&
        typeof session === 'object' &&
        session.isCompleted &&
        session.kind !== 'mock' &&
        cleanText(session.subjectId)
    )
    .map(session => ({
      subjectId: cleanText(session.subjectId),
      pageFrom: Number(session.pageFrom),
      pageTo: Number(session.pageTo),
      curriculumLessonId: cleanText(session.lessonId)
    }));

interface PoolLesson {
  lesson: LessonView;
  /** أسئلة مصححة ظاهرة بعد حد الدرس في الباقة */
  available: number;
}

interface SubjectPool {
  subject: string;
  bookKey: string;
  lessons: PoolLesson[];
  /** أقصى أسئلة تتاخد من المادة دي في الاختبار */
  maxQuestions: number;
}

/** نسخة لغة الكتاب: العربي الأول، وبعده المشترك، وبعده باقي اللغات */
const trackRank = (bookKey: string): number => {
  const track = partsOf(bookKey).track;
  return track === 'ar' ? 0 : track === 'any' ? 1 : track === 'en' ? 2 : 3;
};

/**
 * دروس العينة لكتاب واحد: أول المنهج للجديد، واللي قبل آخر صفحة
 * وصلها في المادة للراجع. مادة الراجع لسه ما بدأهاش أو صفحاتها مش
 * معروفة بتقع على أول دروسها بدل ما تختفي من الاختبار.
 */
const poolForMeta = (
  meta: BankMeta,
  input: PlacementInput,
  completed: CompletedSession[],
  perLessonCap: number
): SubjectPool | null => {
  const parts = partsOf(meta.bookKey);
  const eligible: PoolLesson[] = lessonViews(meta)
    .map(lesson => ({
      lesson,
      available: Math.min(visibleCounts(lesson, input.hiddenByLesson).graded, perLessonCap)
    }))
    .filter(entry => entry.available > 0);
  if (eligible.length === 0) return null;

  const subjectSessions = completed.filter(session =>
    bankSubjectsFor(session.subjectId, parts.stage).includes(parts.subject)
  );
  const cutoff = subjectSessions.reduce(
    (max, session) => (Number.isFinite(session.pageTo) ? Math.max(max, session.pageTo) : max),
    0
  );
  const beforePoint =
    cutoff > 0
      ? eligible.filter(entry => entry.lesson.printedPage > 0 && entry.lesson.printedPage <= cutoff)
      : [];
  const lessons =
    beforePoint.length > 0 ? beforePoint : eligible.slice(0, NEW_STUDENT_EARLY_LESSONS);
  const maxQuestions =
    lessons.length >= 2
      ? PLACEMENT_QUESTIONS_PER_SUBJECT
      : Math.min(PLACEMENT_QUESTIONS_PER_SUBJECT, lessons[0].available);
  return { subject: parts.subject, bookKey: meta.bookKey, lessons, maxQuestions };
};

/** هوية درس المنهج من جلسة مكتملة بتتقاطع مع درس البنك، لو موجودة */
const curriculumIdFor = (
  pool: SubjectPool,
  lesson: LessonView,
  completed: CompletedSession[]
): string => {
  const parts = partsOf(pool.bookKey);
  let best: { id: string; overlap: number } | null = null;
  for (const session of completed) {
    if (!session.curriculumLessonId) continue;
    if (!bankSubjectsFor(session.subjectId, parts.stage).includes(parts.subject)) continue;
    if (!Number.isFinite(session.pageFrom) || !Number.isFinite(session.pageTo)) continue;
    const overlap =
      Math.min(Math.max(session.pageFrom, session.pageTo), lesson.pageTo) -
      Math.max(Math.min(session.pageFrom, session.pageTo), lesson.printedPage) +
      1;
    if (overlap > 0 && (!best || overlap > best.overlap)) {
      best = { id: session.curriculumLessonId, overlap };
    }
  }
  return best?.id ?? '';
};

/**
 * درسين من العينة: واحد من كل نص بالبذرة، عشان العينة تغطي أول
 * المنهج أو اللي فات بدل درسين ورا بعض. درس واحد بس يعني سؤالين منه.
 */
const pickLessons = (pool: SubjectPool, count: number, seed: string): PoolLesson[] => {
  if (count <= 1 || pool.lessons.length === 1) {
    const ranked = [...pool.lessons].sort(
      (a, b) =>
        hashRank(seed, a.lesson.lessonId) - hashRank(seed, b.lesson.lessonId) ||
        a.lesson.lessonId.localeCompare(b.lesson.lessonId)
    );
    return ranked.slice(0, 1);
  }
  const mid = Math.ceil(pool.lessons.length / 2);
  const halves = [pool.lessons.slice(0, mid), pool.lessons.slice(mid)];
  return halves
    .filter(half => half.length > 0)
    .map(
      half =>
        [...half].sort(
          (a, b) =>
            hashRank(seed, a.lesson.lessonId) - hashRank(seed, b.lesson.lessonId) ||
            a.lesson.lessonId.localeCompare(b.lesson.lessonId)
        )[0]
    );
};

/**
 * مواصفة اختبار تحديد المستوى كاملة: الحالة، الوضع، العينة،
 * والتوزيع على المواد والدروس. البوابات بتتفحص هنا مرة واحدة
 * قبل البدء، ومفيش فحص في النص بعد ما الاختبار يبدأ.
 */
export const buildPlacementSpec = (input: PlacementInput): PlacementSpec => {
  const seed = cleanText(input.seed);
  const completed = completedSessions(input.sessions);
  const returning = completed.length > 0 || hasValidQuizData(input.quizResults);
  const perLessonCap = isUnlimited(input.limits.maxQuestionsPerLesson)
    ? Infinity
    : Math.max(0, Math.floor(input.limits.maxQuestionsPerLesson));
  const metas = (Array.isArray(input.metas) ? input.metas : []).filter(
    meta => meta && typeof meta.bookKey === 'string' && Array.isArray(meta.lessons)
  );

  // كتاب واحد لكل مادة: نسخ اللغة لنفس المادة ما تتعدش مواد منفصلة
  const bySubject = new Map<string, SubjectPool>();
  let cappedByPerLesson = false;
  for (const meta of metas) {
    const pool = poolForMeta(meta, input, completed, perLessonCap);
    if (!pool) continue;
    if (
      pool.lessons.some(
        entry => visibleCounts(entry.lesson, input.hiddenByLesson).graded > perLessonCap
      )
    ) {
      cappedByPerLesson = true;
    }
    const existing = bySubject.get(pool.subject);
    const poolTotal = pool.lessons.reduce((sum, entry) => sum + entry.available, 0);
    const existingTotal = existing
      ? existing.lessons.reduce((sum, entry) => sum + entry.available, 0)
      : -1;
    if (
      !existing ||
      trackRank(pool.bookKey) < trackRank(existing.bookKey) ||
      (trackRank(pool.bookKey) === trackRank(existing.bookKey) &&
        (poolTotal > existingTotal ||
          (poolTotal === existingTotal && pool.bookKey < existing.bookKey)))
    ) {
      bySubject.set(pool.subject, pool);
    }
  }

  const pools = [...bySubject.values()];
  const base: PlacementSpec = {
    status: 'empty',
    mode: 'exam',
    returning,
    totalQuestions: 0,
    seed,
    allocations: [],
    subjectsAvailable: pools.length,
    cappedBy: cappedByPerLesson ? ['per-lesson'] : [],
    dailyLeft: Infinity
  };
  if (pools.length === 0) return base;

  const now =
    input.now instanceof Date && Number.isFinite(input.now.getTime()) ? input.now : new Date();
  const exams = examAllowance(input.limits, input.usage, now);
  const mode: PlacementMode = exams.allowed ? 'exam' : 'review';

  // ترتيب المواد بالبذرة: السقف لما يقص ما بيظلمش مواد بعينها كل مرة
  const ordered = [...pools].sort(
    (a, b) =>
      hashRank(seed, `subject|${a.subject}`) - hashRank(seed, `subject|${b.subject}`) ||
      a.subject.localeCompare(b.subject)
  );
  const desired = ordered.reduce((sum, pool) => sum + pool.maxQuestions, 0);
  const cappedBy: PlacementCap[] = [...base.cappedBy];
  if (desired > MAX_PLACEMENT_QUESTIONS) cappedBy.push('total');
  if (pools.some(pool => pool.maxQuestions < PLACEMENT_QUESTIONS_PER_SUBJECT)) {
    cappedBy.push('bank');
  }

  // حد أسئلة اليوم سقف للإجمالي، وحد الدرس اتطبق على كل درس لوحده
  const questions = questionAllowance(
    { ...input.limits, maxQuestionsPerLesson: Infinity },
    input.usage,
    Math.min(desired, MAX_PLACEMENT_QUESTIONS),
    now
  );
  if (questions.allowed <= 0) {
    return {
      ...base,
      status: 'daily-blocked',
      mode,
      cappedBy,
      limitReason: questions.reason,
      dailyLeft: questions.dailyLeft
    };
  }
  const totalQuestions = Math.min(desired, MAX_PLACEMENT_QUESTIONS, questions.allowed);
  if (questions.allowed < Math.min(desired, MAX_PLACEMENT_QUESTIONS)) cappedBy.push('daily');
  if (totalQuestions < MIN_PLACEMENT_QUESTIONS) {
    return {
      ...base,
      status: 'insufficient',
      mode,
      cappedBy,
      ...(mode === 'review' ? { limitReason: exams.reason } : {}),
      dailyLeft: questions.dailyLeft
    };
  }

  // سؤال من كل مادة الأول وبعدين السؤال التاني: حد اليوم أو سقف
  // العشرين بيقص العمق قبل ما يقص مواد من الاختبار خالص
  const countBySubject = new Map<string, number>();
  let left = totalQuestions;
  for (let round = 0; round < PLACEMENT_QUESTIONS_PER_SUBJECT && left > 0; round += 1) {
    for (const pool of ordered) {
      if (left <= 0) break;
      const current = countBySubject.get(pool.subject) ?? 0;
      if (current >= pool.maxQuestions) continue;
      countBySubject.set(pool.subject, current + 1);
      left -= 1;
    }
  }

  const allocations: SimulationSubjectAllocation[] = [];
  for (const pool of ordered) {
    const count = countBySubject.get(pool.subject) ?? 0;
    if (count <= 0) continue;
    const picked = pickLessons(pool, count, seed);
    const lessons =
      picked.length === 1
        ? [
            {
              lessonId: picked[0].lesson.lessonId,
              lessonTitle: picked[0].lesson.title,
              bookKey: pool.bookKey,
              subject: pool.subject,
              ...(curriculumIdFor(pool, picked[0].lesson, completed)
                ? { curriculumLessonId: curriculumIdFor(pool, picked[0].lesson, completed) }
                : {}),
              count
            }
          ]
        : picked.map(entry => ({
            lessonId: entry.lesson.lessonId,
            lessonTitle: entry.lesson.title,
            bookKey: pool.bookKey,
            subject: pool.subject,
            ...(curriculumIdFor(pool, entry.lesson, completed)
              ? { curriculumLessonId: curriculumIdFor(pool, entry.lesson, completed) }
              : {}),
            count: 1
          }));
    allocations.push({
      subject: pool.subject,
      count: lessons.reduce((sum, lesson) => sum + lesson.count, 0),
      lessons
    });
  }
  allocations.sort((a, b) => a.subject.localeCompare(b.subject));

  return {
    ...base,
    status: 'ready',
    mode,
    totalQuestions: allocations.reduce((sum, subject) => sum + subject.count, 0),
    allocations,
    cappedBy,
    ...(mode === 'review' ? { limitReason: exams.reason } : {}),
    dailyLeft: questions.dailyLeft
  };
};

/**
 * اختيار الأسئلة الفعلية بنفس اختيار المحاكاة: مصحح آليا بس، من
 * غير تكرار، وبترتيب ثابت من البذرة ومختلط بين المواد.
 */
export const selectPlacementQuestions = (
  spec: PlacementSpec,
  pools: Map<string, GeneratedQuestion[]> | Record<string, GeneratedQuestion[]>
): SelectedSimulationQuestion[] => {
  if (!spec || spec.status !== 'ready') return [];
  const simulationSpec: SimulationSpec = {
    status: 'ready',
    requested: spec.totalQuestions,
    totalQuestions: spec.totalQuestions,
    durationSeconds: 0,
    seed: spec.seed,
    candidates: [],
    availableTotal: spec.totalQuestions,
    allocations: spec.allocations,
    cappedBy: [],
    dailyLeft: spec.dailyLeft
  };
  return selectSimulationQuestions(simulationSpec, pools);
};

/** تصحيح وتجميع لكل درس بنفس تصحيح المحاكاة، من غير عد مزدوج */
export const gradePlacement = (
  selected: SelectedSimulationQuestion[],
  answers: Record<string, string>
): SimulationResults => gradeSimulation(selected, answers);

export type { SimulationLessonResult };

export interface PlacementResultView {
  showScore: boolean;
  correct?: number;
  total?: number;
  percent?: number;
  /** تفصيل المواد موجود بس لما الطالب صاحب التفاصيل */
  subjects?: Array<{ subject: string; correct: number; total: number }>;
}

/**
 * عرض النتيجة للطالب: الدرجة والنسبة وتفصيل المواد موجودين في
 * البيانات بس لو تقارير ولي الأمر مش مشمولة في الباقة.
 */
export const placementResultView = (input: {
  results: SimulationResults | null | undefined;
  guardianReportingInPlan: boolean;
}): PlacementResultView => {
  const results = input?.results;
  const base = simulationResultView({
    correct: results?.correct ?? 0,
    total: results?.total ?? 0,
    guardianReportingInPlan: Boolean(input?.guardianReportingInPlan)
  });
  if (!base.showScore) return { showScore: false };
  const bySubject = new Map<string, { subject: string; correct: number; total: number }>();
  for (const lesson of Array.isArray(results?.perLesson) ? results.perLesson : []) {
    const row = bySubject.get(lesson.subject) ?? {
      subject: lesson.subject,
      correct: 0,
      total: 0
    };
    row.correct += Math.max(0, Math.floor(Number(lesson.correct)) || 0);
    row.total += Math.max(0, Math.floor(Number(lesson.total)) || 0);
    bySubject.set(lesson.subject, row);
  }
  return {
    ...base,
    subjects: [...bySubject.values()].sort((a, b) => a.subject.localeCompare(b.subject))
  };
};

/** حقل حالة الاختبار على ملف الطالب بعد تنضيفه: مفاتيح غايبة مش undefined */
export const sanitizePlacementState = (raw: unknown): PlacementDiagnosticState => {
  if (!raw || typeof raw !== 'object') return {};
  const record = raw as Record<string, unknown>;
  const cleanDate = (value: unknown): string =>
    typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : '';
  const lastAttemptAt = cleanDate(record.lastAttemptAt);
  const skippedAt = cleanDate(record.skippedAt);
  return {
    ...(lastAttemptAt ? { lastAttemptAt } : {}),
    ...(skippedAt ? { skippedAt } : {})
  };
};

export type PlacementPromptState = 'prompt' | 'retake' | 'hidden';

const daysSince = (iso: string, todayIso: string): number | null => {
  const day = iso.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{4}-\d{2}-\d{2}$/.test(todayIso)) return null;
  const diff =
    (Date.parse(`${todayIso}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000;
  return Number.isFinite(diff) ? Math.round(diff) : null;
};

/**
 * الكارت يظهر إمتى: طالب مفيش عنده نتائج اختبارات بيتعرض عليه
 * الاختبار، والتأجيل بيأجل التذكير شهر، وبعد محاولة مسجلة الإعادة
 * بتتعرض بعد شهر. طالب عنده نتائج وماعملش الاختبار مش بيتلاحق بيه،
 * لأن البذرة اللي الاختبار بيبنيها موجودة أصلا من اختباراته.
 */
export const placementPromptState = (input: {
  quizResults: QuizResult[] | null | undefined;
  placement: PlacementDiagnosticState | null | undefined;
  todayIso: string;
}): PlacementPromptState => {
  const state = sanitizePlacementState(input?.placement);
  const todayIso = cleanText(input?.todayIso);
  if (state.lastAttemptAt) {
    const days = daysSince(state.lastAttemptAt, todayIso);
    return days !== null && days >= PLACEMENT_RETAKE_DAYS ? 'retake' : 'hidden';
  }
  if (hasValidQuizData(input?.quizResults)) return 'hidden';
  if (state.skippedAt) {
    const days = daysSince(state.skippedAt, todayIso);
    return days !== null && days >= PLACEMENT_RETAKE_DAYS ? 'prompt' : 'hidden';
  }
  return 'prompt';
};
