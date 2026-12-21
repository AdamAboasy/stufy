/**
 * المراجعة الأخيرة الذكية في شهر الامتحان: اقتراح ملموس لباقي الأيام.
 * ==================================================================
 * اللي موجود أصلًا ومش بنكرره: جولات المراجعة والامتحان التجريبي
 * بيتبنوا مع الخطة في `curriculumPlanner.ts`، والعد التنازلي ومرحلة
 * «شهر المراجعة الأخيرة» في `examCountdown.ts`، وخطة إنقاذ الأسبوع
 * في `rescuePlan.ts`، واقتراح مراجعة الأسبوع بالتشخيص في
 * `diagnosticPlan.ts`. الملف ده بيجاوب سؤال تاني خالص: الامتحان
 * بقى قريب، فباقي الأيام لحد الامتحان تتوزع إزاي فعلًا على المواد؟
 *
 * - التوزيع موزون باللي فاضل فعلًا: دقايق كل مادة المتبقية في
 *   الخطة، ووزن زيادة للمتأجل، وعدد دروسها اللي محتاجة شغل من آخر
 *   اختباراتها، وأسئلة دفتر الأخطاء المستحقة فيها. مفيش درجات مواد
 *   موثقة في بيانات المنهج، فمش بنخترع وزن درجات.
 * - كل يوم مذاكرة ليه تركيز مادة (بلوكات جلساتها) ضمن سقف الوقت
 *   اليومي، وفيه خانة مراجعة متباعدة وإعادة أسئلة الغلط لما تكون
 *   مستحقة فعلًا، مش خانات شكلية.
 * - الامتحان التجريبي بيتحط قبل الامتحان بسبعة أيام ويومين لو
 *   السعة تسمح، ولو الخطة فيها تجريبي أصلًا في نفس اليوم ما
 *   بنكرروش، ولو مفيش سعة بنقوله في `mockSkipped` بصراحة.
 * - اليوم اللي قبل الامتحان يوم تخفيف: مفيش دروس جديدة، مراجعة
 *   خفيفة بس وبسقف أقل من اليوم العادي. لو هو يوم راحة بيبقى راحة.
 * - الاقتراح معاينة بس وبيحوّل الخطة من غير ما يضيّع ولا يكرر:
 *   جلسات مراجعة موجودة بتتقرّب لأيام تركيز مادتها، ومراجعات
 *   سريعة جديدة بتتضاف بنفس شكل المراجعة المتباعدة وid ثابت،
 *   وجلسات الدراسة العادية واللي خلصت والتجريبي ثابتين في أماكنهم.
 *   اللي ما لقاش مكان بيتحسب في `overflowMinutes` و`notFitted`
 *   بصراحة، وأيام عدّت السقف أصلًا بتتقال في `overflowDays`.
 *
 * قاعدة العرض (قرار آدم ٢٠/١٢/٢٠٢٦): تفاصيل الضعف بتروح لولي
 * الأمر لو تقاريره مشمولة في الباقة، وإلا للطالب نفسه.
 * `finalRevisionViewForAudience` بتشيل عدد الدروس الضعيفة وعدّادات
 * دفتر الأخطاء وأوزان المواد وعناوين الدروس الضعيفة من نسخة الطالب
 * المحجوبة، وبيفضل الاقتراح نفسه بكلام عام. المدرس مش طرف هنا:
 * دوره مراجعة وإضافة أسئلة بس، وغير مرتبط بالطلبة.
 *
 * Pure module — unit-tested with node --test.
 */
import type { GeneratedPlan, MistakeEntry, QuizResult, StudySession } from '../types/index.ts';
import {
  aggregateLessonWeakness,
  sessionsForWeakLesson,
  type LessonWeakness
} from './lessonWeakness.ts';
import { bankSubjectsFor } from './studentBanks.ts';
import { subjectLabel } from './subjects.ts';
import { SPACED_REVIEW_RATIO } from './spacedReview.ts';
import { activeMistakes, mistakeDueState } from './mistakeNotebook.ts';
import { examPhase, FINAL_REVISION_DAYS, type ExamPhase } from './examCountdown.ts';

/** المعاينة المبكرة بتظهر من كام يوم قبل الامتحان (قبل شهر المراجعة) */
export const FINAL_REVISION_PREVIEW_DAYS = 45;
/** التجريبي الأول قبل الامتحان بكام يوم، والتاني بكام يوم */
export const FINAL_MOCK_OFFSETS = [7, 2] as const;
/** اليوم اللي قبل الامتحان سقفه كام من سقف اليوم العادي */
export const BUFFER_DAY_CAP_RATIO = 0.5;
/** دقايق خانة إعادة أسئلة الغلط لكل سؤال مستحق، وبسقف للخانة كلها */
export const MISTAKE_SLOT_MINUTES_PER_QUESTION = 3;
export const MISTAKE_SLOT_MAX_MINUTES = 30;
/** وزن الدرس الضعيف الواحد في توزيع المادة، بالدقايق المكافئة */
export const WEAK_LESSON_WEIGHT_MINUTES = 45;
/** وزن سؤال الغلط المستحق الواحد في توزيع المادة، بالدقايق المكافئة */
export const DUE_MISTAKE_WEIGHT_MINUTES = 15;
/** وزن المتأجل زيادة فوق دقايقه المتبقية (نفس فكرة examCountdown) */
export const FINAL_OVERDUE_WEIGHT = 0.5;
export const FINAL_REVIEW_MAX_MINUTES = 30;
export const FINAL_REVIEW_MIN_MINUTES = 10;

export type FinalRevisionMode = 'no-date' | 'too-early' | 'preview' | 'active' | 'done';

export interface FinalSubjectAllocation {
  subjectId: string;
  subjectNameAr: string;
  /** جلسات ودقايق مفتوحة فاضلة قبل الامتحان (المتأجلة داخلة) */
  remainingSessions: number;
  remainingMinutes: number;
  overdueSessions: number;
  overdueMinutes: number;
  /** دروس المادة اللي آخر اختبار ليها أقل من حد الضعف: تفصيلة ضعف */
  weakLessonCount: number;
  /** أسئلة دفتر أخطاء نشطة ومستحقة في المادة: تفصيلة ضعف */
  dueMistakeCount: number;
  activeMistakeCount: number;
  /** الوزن الكلي اللي اتوزع على أساسه: تفصيلة ضعف لأنه بيكشف الضعف */
  weightMinutes: number;
  /** نصيب المادة المقترح من سعة باقي الأيام، بالدقايق */
  allocatedMinutes: number;
  /** أيام تركيز المادة في الاقتراح */
  focusDays: string[];
}

export type FinalBlockKind =
  | 'existing-revision'
  | 'spaced-review'
  | 'add-review'
  | 'mistake-retry'
  | 'mock'
  | 'buffer-review';

export interface FinalRevisionBlock {
  kind: FinalBlockKind;
  /** id الجلسة الموجودة، أو id الجلسة الجديدة المقترحة */
  sessionId: string;
  /** جلسة الدرس الأصلية اللي المراجعة الجديدة وارثة منها */
  sourceSessionId?: string;
  subjectId: string;
  subjectNameAr: string;
  titleAr: string;
  title: string;
  minutes: number;
  /** معاد الجلسة قبل الاقتراح (للمتقرّبة بس) */
  fromDate?: string;
  toDate: string;
  /** نسبة آخر اختبار للدرس الضعيف: تفصيلة ضعف، بتتشال من النسخة المحجوبة */
  weakPercent?: number;
  /** عدد أسئلة الغلط في خانة الإعادة: تفصيلة ضعف */
  mistakeCount?: number;
}

export interface FinalRevisionDay {
  date: string;
  isRestDay: boolean;
  /** اليوم اللي قبل الامتحان: تخفيف، مفيش دروس جديدة */
  isBufferDay: boolean;
  /** مادة تركيز اليوم، أو null في الراحة والتخفيف والتجريبي الشامل */
  focusSubjectId: string | null;
  focusSubjectNameAr: string;
  blocks: FinalRevisionBlock[];
  /** حمل اليوم أصلًا من جلسات ثابتة مش هتتحرك */
  existingMinutes: number;
  /** إجمالي دقايق اليوم بعد الاقتراح */
  totalMinutes: number;
  /** سقف اليوم ده (التخفيف سقفه أقل) */
  capMinutes: number;
  /** اليوم عدّى سقفه بحمل ثابت أصلًا، وبنقوله بدل ما نخبيه */
  overCap: boolean;
}

export interface FinalRevisionPlan {
  mode: FinalRevisionMode;
  phase: ExamPhase;
  examDate: string | null;
  daysLeft: number | null;
  /** أول يوم في الاقتراح (النهارده) وآخر يوم مذاكرة (قبل الامتحان) */
  windowStart: string;
  windowEnd: string | null;
  /** أيام مذاكرة فاضلة بعد الراحة، ويوم الامتحان مش داخل */
  studyDaysLeft: number;
  bufferDate: string | null;
  /** سعة باقي الأيام الفاضية قبل الاقتراح، بالدقايق */
  freeCapacityMinutes: number;
  subjects: FinalSubjectAllocation[];
  days: FinalRevisionDay[];
  /** بلوكات الاقتراح كلها مرتبة بالتاريخ */
  blocks: FinalRevisionBlock[];
  /** تواريخ التجريبي المقترح أو الموجود أصلًا في مكانه */
  mockDates: string[];
  /** تجريبي ما اتحطش عشان مفيش سعة أو اليوم راحة، بصراحة */
  mockSkipped: { targetDate: string; reason: 'rest-day' | 'no-capacity' | 'buffer-day' }[];
  /** بلوكات ما لقتش مكان ضمن السقف والراحة والتخفيف */
  notFitted: FinalRevisionBlock[];
  overflowMinutes: number;
  overflowDays: string[];
  /** دروس ضعيفة مالها جلسة في الخطة: بنقولها ومش بنخترع جلسة */
  unmatchedWeak: LessonWeakness[];
  /** الخطة بعد تطبيق الاقتراح (نفس الخطة الأصلية لو مفيش تغيير) */
  plan: GeneratedPlan;
  changed: boolean;
}

export interface FinalRevisionInput {
  plan: GeneratedPlan | null | undefined;
  today: string;
  /** تاريخ الامتحان لو مش في الخطة (ملف الطالب): الخطة الأولوية */
  examDate?: string | null;
  /** أيام راحة الطالب 0=الأحد .. 6=السبت. undefined = أيام الخطة بس */
  daysOff?: number[] | null;
  quizResults?: QuizResult[] | null;
  mistakeNotebook?: MistakeEntry[] | null;
}

const DAY_MS = 86_400_000;

const isIsoDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
};

const addDays = (iso: string, n: number): string =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const weekdayOf = (iso: string): number => new Date(`${iso}T00:00:00Z`).getUTCDay();
const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

const cleanMinutes = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(24 * 60, Math.max(0, Math.round(n))) : 0;
};

const idOf = (s: StudySession): string => (typeof s?.id === 'string' ? s.id : '');

const subjectIdOfSession = (s: StudySession): string =>
  (typeof s.subjectId === 'string' && s.subjectId.trim()) ||
  (typeof s.subjectNameAr === 'string' && s.subjectNameAr.trim()) ||
  'unknown';

const subjectNameOfSession = (s: StudySession): string =>
  (typeof s.subjectNameAr === 'string' && s.subjectNameAr.trim()) ||
  (typeof s.subjectId === 'string' && s.subjectId.trim()) ||
  '';

interface SubjectBucket {
  subjectId: string;
  subjectNameAr: string;
  remainingSessions: number;
  remainingMinutes: number;
  overdueSessions: number;
  overdueMinutes: number;
  weakLessonCount: number;
  dueMistakeCount: number;
  activeMistakeCount: number;
}

export const buildFinalRevision = (input: FinalRevisionInput): FinalRevisionPlan => {
  const today = input && typeof input === 'object' ? input.today : '';
  const plan = input && typeof input === 'object' ? input.plan : null;
  const empty = (mode: FinalRevisionMode, phase: ExamPhase): FinalRevisionPlan => ({
    mode,
    phase,
    examDate: null,
    daysLeft: null,
    windowStart: today,
    windowEnd: null,
    studyDaysLeft: 0,
    bufferDate: null,
    freeCapacityMinutes: 0,
    subjects: [],
    days: [],
    blocks: [],
    mockDates: [],
    mockSkipped: [],
    notFitted: [],
    overflowMinutes: 0,
    overflowDays: [],
    unmatchedWeak: [],
    plan: plan as GeneratedPlan,
    changed: false
  });
  if (!plan || !isIsoDate(today) || !Array.isArray(plan.sessions)) {
    return empty('no-date', 'no-date');
  }

  const examDate = isIsoDate(plan.examDate)
    ? plan.examDate
    : isIsoDate(input.examDate)
      ? input.examDate
      : null;
  if (!examDate) return empty('no-date', 'no-date');
  const daysLeft = daysBetween(today, examDate);
  const phase = examPhase(daysLeft);
  if (daysLeft < 0) return { ...empty('done', phase), examDate, daysLeft };
  if (daysLeft > FINAL_REVISION_PREVIEW_DAYS) {
    return { ...empty('too-early', phase), examDate, daysLeft };
  }
  const mode: FinalRevisionMode = daysLeft <= FINAL_REVISION_DAYS ? 'active' : 'preview';

  const sessions = plan.sessions.filter(s => s && isIsoDate(s.date));
  const cap = Math.max(30, Number.isFinite(Number(plan.dailyMinutes)) ? Number(plan.dailyMinutes) : 0);
  const bufferDate = addDays(examDate, -1);
  const bufferCap = Math.max(15, Math.round(cap * BUFFER_DAY_CAP_RATIO));
  const windowEnd = bufferDate;

  // أيام الراحة: معروفة من ملف الطالب، أو أيام الخطة بس لو مش معروفة
  const rest = Array.isArray(input.daysOff)
    ? new Set(input.daysOff.filter(d => Number.isInteger(d) && d >= 0 && d <= 6))
    : null;
  const planDates = new Set(sessions.map(s => s.date));
  const isStudyDay = (iso: string): boolean =>
    rest ? !rest.has(weekdayOf(iso)) : planDates.has(iso);

  const windowDays: string[] = [];
  for (let d = today; d <= windowEnd; d = addDays(d, 1)) windowDays.push(d);
  const studyDays = windowDays.filter(isStudyDay);
  const capOf = (date: string): number => (date === bufferDate ? bufferCap : cap);

  // مواد الخطة واللي فاضل فيها قبل الامتحان
  const buckets = new Map<string, SubjectBucket>();
  const bucketFor = (subjectId: string, nameAr: string): SubjectBucket => {
    let bucket = buckets.get(subjectId);
    if (!bucket) {
      bucket = {
        subjectId,
        subjectNameAr:
          nameAr || (subjectId === 'unknown' ? '' : subjectLabel(subjectId, true)),
        remainingSessions: 0,
        remainingMinutes: 0,
        overdueSessions: 0,
        overdueMinutes: 0,
        weakLessonCount: 0,
        dueMistakeCount: 0,
        activeMistakeCount: 0
      };
      buckets.set(subjectId, bucket);
    } else if (!bucket.subjectNameAr && nameAr) {
      bucket.subjectNameAr = nameAr;
    }
    return bucket;
  };
  for (const s of sessions) {
    if (s.kind === 'mock') continue;
    const bucket = bucketFor(subjectIdOfSession(s), subjectNameOfSession(s));
    if (!s.isCompleted && s.date < examDate) {
      const minutes = cleanMinutes(s.durationMinutes);
      bucket.remainingSessions++;
      bucket.remainingMinutes += minutes;
      if (s.date < today) {
        bucket.overdueSessions++;
        bucket.overdueMinutes += minutes;
      }
    }
  }

  // ربط الدرس الضعيف بمادته: هوية المنهج، فمادة البنك وعائلاتها، فالعنوان
  const lessons = aggregateLessonWeakness(input.quizResults);
  const weak = lessons.filter(l => l.isWeak);
  const planSubjectIds = [...buckets.keys()];
  const subjectOfLesson = (lesson: LessonWeakness): string => {
    if (lesson.curriculumLessonId) {
      const subject = lesson.curriculumLessonId.split('|')[1]?.trim();
      if (subject) return subject;
    }
    const bankParts = lesson.lessonId.split('|');
    if (bankParts.length >= 5) {
      const bankSubject = bankParts[2]?.trim();
      if (bankSubject) {
        if (buckets.has(bankSubject)) return bankSubject;
        const mapped = planSubjectIds.find(id =>
          bankSubjectsFor(id, plan.stageId).includes(bankSubject)
        );
        return mapped || bankSubject;
      }
    }
    const matched = sessionsForWeakLesson(sessions, lesson);
    if (matched.length > 0) return subjectIdOfSession(matched[0]);
    return 'unknown';
  };
  for (const lesson of weak) {
    bucketFor(subjectOfLesson(lesson), '').weakLessonCount++;
  }

  // دفتر الأخطاء: عدّادات مستحقة لكل مادة، والربط بنفس منطق المواد
  const mistakes = activeMistakes(input.mistakeNotebook, today);
  const subjectOfMistake = (entry: MistakeEntry): string => {
    if (entry.subject) {
      if (buckets.has(entry.subject)) return entry.subject;
      const mapped = planSubjectIds.find(id =>
        bankSubjectsFor(id, plan.stageId).includes(entry.subject!)
      );
      if (mapped) return mapped;
      return entry.subject;
    }
    const bankParts = entry.lessonId.split('|');
    if (bankParts.length >= 5 && bankParts[2]?.trim()) {
      const bankSubject = bankParts[2].trim();
      if (buckets.has(bankSubject)) return bankSubject;
      const mapped = planSubjectIds.find(id =>
        bankSubjectsFor(id, plan.stageId).includes(bankSubject)
      );
      return mapped || bankSubject;
    }
    return 'unknown';
  };
  const dueMistakesBySubject = new Map<string, MistakeEntry[]>();
  for (const entry of mistakes) {
    const subjectId = subjectOfMistake(entry);
    const bucket = bucketFor(subjectId, '');
    bucket.activeMistakeCount++;
    if (mistakeDueState(entry, today) === 'due') {
      bucket.dueMistakeCount++;
      const list = dueMistakesBySubject.get(subjectId) || [];
      list.push(entry);
      dueMistakesBySubject.set(subjectId, list);
    }
  }

  // حمل الأيام الثابت: كل اللي مش هيتحرك. المتحرك هو جلسات مراجعة
  // مفتوحة قبل الامتحان (جولات الخطة ومراجعات متباعدة)، ودي بس اللي
  // الاقتراح بيقرّبها لأيام تركيز مادتها. دراسة وخلصان وتجريبي ثابتين.
  const movable = sessions.filter(
    s => !s.isCompleted && s.kind === 'revision' && s.date < examDate
  );
  const movableSet = new Set(movable);
  const usedByDay = new Map<string, number>();
  for (const date of windowDays) usedByDay.set(date, 0);
  for (const s of sessions) {
    if (movableSet.has(s)) continue;
    if (s.date >= today && s.date <= windowEnd) {
      usedByDay.set(s.date, (usedByDay.get(s.date) || 0) + cleanMinutes(s.durationMinutes));
    }
  }
  const freeCapacityMinutes = studyDays.reduce(
    (sum, d) => sum + Math.max(0, capOf(d) - (usedByDay.get(d) || 0)),
    0
  );

  // وزن كل مادة وتوزيع سعة باقي الأيام عليها بأكبر باقي
  const weightOf = (bucket: SubjectBucket): number =>
    Math.round(
      bucket.remainingMinutes +
        bucket.overdueMinutes * FINAL_OVERDUE_WEIGHT +
        bucket.weakLessonCount * WEAK_LESSON_WEIGHT_MINUTES +
        bucket.dueMistakeCount * DUE_MISTAKE_WEIGHT_MINUTES
    );
  const weighted = [...buckets.values()]
    .map(bucket => ({ bucket, weight: weightOf(bucket) }))
    .filter(w => w.weight > 0)
    .sort(
      (a, b) =>
        b.weight - a.weight ||
        b.bucket.remainingMinutes - a.bucket.remainingMinutes ||
        a.bucket.subjectNameAr.localeCompare(b.bucket.subjectNameAr, 'ar')
    );
  const totalWeight = weighted.reduce((sum, w) => sum + w.weight, 0);
  const allocatedBySubject = new Map<string, number>();
  if (freeCapacityMinutes > 0 && totalWeight > 0) {
    const shares = weighted.map(w => {
      const raw = (freeCapacityMinutes * w.weight) / totalWeight;
      return { subjectId: w.bucket.subjectId, floor: Math.floor(raw), remainder: raw - Math.floor(raw) };
    });
    let allocated = shares.reduce((sum, s) => sum + s.floor, 0);
    for (const share of [...shares].sort((a, b) => b.remainder - a.remainder)) {
      if (allocated >= freeCapacityMinutes) break;
      share.floor++;
      allocated++;
    }
    for (const share of shares) allocatedBySubject.set(share.subjectId, share.floor);
  }

  // أيام تركيز كل مادة: الأيام بتتوزع على المواد بنفس نسب الأوزان،
  // ويوم التخفيف والتجريبي الشامل مش أيام تركيز مادة واحدة
  const mockTargets = FINAL_MOCK_OFFSETS.map(offset => addDays(examDate, -offset)).filter(
    date => date >= today && date < examDate
  );
  const focusCandidateDays = studyDays.filter(
    d => d !== bufferDate && !mockTargets.includes(d)
  );
  const focusByDay = new Map<string, string>();
  if (focusCandidateDays.length > 0 && totalWeight > 0) {
    // كل يوم بيروح للمادة الأبعد عن نصيبها المستحق لحد دلوقتي
    const assigned = new Map<string, number>();
    for (const day of focusCandidateDays) {
      let best: string | null = null;
      let bestGap = -Infinity;
      for (const w of weighted) {
        const share =
          freeCapacityMinutes > 0
            ? (allocatedBySubject.get(w.bucket.subjectId) || 0) / freeCapacityMinutes
            : w.weight / totalWeight;
        const due = share * focusCandidateDays.length;
        const gap = due - (assigned.get(w.bucket.subjectId) || 0);
        if (gap > bestGap) {
          bestGap = gap;
          best = w.bucket.subjectId;
        }
      }
      if (best) {
        focusByDay.set(day, best);
        assigned.set(best, (assigned.get(best) || 0) + 1);
      }
    }
  }

  const blocks: FinalRevisionBlock[] = [];
  const notFitted: FinalRevisionBlock[] = [];
  const newDate = new Map<StudySession, string>();
  const addedSessions: StudySession[] = [];
  const existingIds = new Set(plan.sessions.map(s => idOf(s)).filter(Boolean));
  const dayIndexOf = (date: string, fallback: number): number => {
    if (!isIsoDate(plan.startDate)) return fallback;
    const diff = daysBetween(plan.startDate, date);
    return diff >= 0 ? diff : fallback;
  };
  const fits = (date: string, minutes: number): boolean =>
    isStudyDay(date) && (usedByDay.get(date) || 0) + minutes <= capOf(date);
  const book = (date: string, minutes: number) =>
    usedByDay.set(date, (usedByDay.get(date) || 0) + minutes);
  const nameOf = (subjectId: string): string =>
    buckets.get(subjectId)?.subjectNameAr ||
    (subjectId === 'unknown' ? '' : subjectLabel(subjectId, true));

  // ١) الامتحان التجريبي: سبعة أيام ويومين قبل الامتحان لو السعة تسمح.
  // تجريبي الخطة الأصلي ثابت في مكانه، فلو هو في نفس اليوم ما بنكرروش،
  // ولو التجريبي الجديد id بتاعه موجود أصلًا فهو اتطبق قبل كده.
  const mockMinutes = Math.min(180, Math.max(30, Math.min(90, cap)));
  const mockDates: string[] = [];
  const mockSkipped: FinalRevisionPlan['mockSkipped'] = [];
  for (const target of mockTargets) {
    const existingMock = sessions.some(
      s => s.kind === 'mock' && !s.isCompleted && s.date === target
    );
    if (existingMock) {
      mockDates.push(target);
      continue;
    }
    const mockId = `final-mock-${target}`;
    if (existingIds.has(mockId)) {
      mockDates.push(target);
      continue;
    }
    if (target === bufferDate) {
      mockSkipped.push({ targetDate: target, reason: 'buffer-day' });
      continue;
    }
    if (!isStudyDay(target)) {
      mockSkipped.push({ targetDate: target, reason: 'rest-day' });
      continue;
    }
    if (!fits(target, mockMinutes)) {
      mockSkipped.push({ targetDate: target, reason: 'no-capacity' });
      continue;
    }
    book(target, mockMinutes);
    mockDates.push(target);
    blocks.push({
      kind: 'mock',
      sessionId: mockId,
      subjectId: 'all',
      subjectNameAr: '',
      titleAr: 'امتحان تجريبي شامل، كل المواد',
      title: 'Full mock exam, all subjects',
      minutes: mockMinutes,
      toDate: target
    });
    addedSessions.push({
      id: mockId,
      dayIndex: dayIndexOf(target, 0),
      date: target,
      chapterTitle: 'Mock exam',
      chapterTitleAr: 'امتحان تجريبي',
      pageFrom: 0,
      pageTo: 0,
      durationMinutes: mockMinutes,
      kind: 'mock',
      roundNumber: 0,
      title: 'Full mock exam, all subjects',
      titleAr: 'امتحان تجريبي شامل، كل المواد',
      isCompleted: false
    });
  }

  // ٢) جلسات مراجعة موجودة: بتتقرّب لأقرب يوم تركيز لمادتها، أو أي
  // يوم مذاكرة فيه مكان. المتأجلة الأول، وبعدها الأقرب معادًا.
  // يوم التخفيف بيقبل مراجعة خفيفة بس، ومفيش حاجة على يوم راحة.
  const movableSorted = [...movable].sort(
    (a, b) => a.date.localeCompare(b.date) || idOf(a).localeCompare(idOf(b))
  );
  for (const session of movableSorted) {
    const minutes = cleanMinutes(session.durationMinutes);
    const subjectId = subjectIdOfSession(session);
    const focusDaysForSubject = focusCandidateDays.filter(d => focusByDay.get(d) === subjectId);
    const orderedDays = [
      ...focusDaysForSubject,
      ...studyDays.filter(d => !focusDaysForSubject.includes(d) && d !== bufferDate),
      ...(studyDays.includes(bufferDate) ? [bufferDate] : [])
    ];
    const day = orderedDays.find(d => fits(d, minutes));
    const block: FinalRevisionBlock = {
      kind: session.spacedReviewOf ? 'spaced-review' : 'existing-revision',
      sessionId: idOf(session),
      subjectId,
      subjectNameAr: subjectNameOfSession(session) || nameOf(subjectId),
      titleAr: session.titleAr || session.title,
      title: session.title || session.titleAr,
      minutes,
      fromDate: session.date,
      toDate: day || session.date
    };
    if (!day) {
      notFitted.push(block);
      // بتفضل في مكانها، ولو مكانها جوّه النافذة بيتحسب في حمل يومها
      if (session.date >= today && session.date <= windowEnd) book(session.date, minutes);
      continue;
    }
    book(day, minutes);
    if (day !== session.date) newDate.set(session, day);
    blocks.push(block);
  }

  // ٣) مراجعات سريعة جديدة للدروس الضعيفة اللي مالها مراجعة مفتوحة
  // في باقي الأيام، بنفس شكل المراجعة المتباعدة وid ثابت فمفيش تكرار
  const unmatchedWeak: LessonWeakness[] = [];
  const usedSourceIds = new Set<string>();
  for (const lesson of weak) {
    const subjectId = subjectOfLesson(lesson);
    const matched = sessionsForWeakLesson(sessions, lesson)
      .filter(s => s.kind !== 'mock')
      .sort((a, b) => a.date.localeCompare(b.date) || idOf(a).localeCompare(idOf(b)));
    if (matched.length === 0) {
      unmatchedWeak.push(lesson);
      continue;
    }
    const matchedIds = new Set(matched.map(idOf));
    const covered = sessions.some(
      s =>
        !s.isCompleted &&
        s.date >= today &&
        s.date < examDate &&
        (matchedIds.has(idOf(s)) && s.kind === 'revision' ||
          (s.spacedReviewOf !== undefined && matchedIds.has(s.spacedReviewOf)))
    );
    const source =
      matched.find(s => s.isCompleted && s.kind === 'study' && !s.spacedReviewOf) ||
      matched.find(s => s.kind === 'study' && !s.spacedReviewOf) ||
      matched[0];
    const reviewId = `final-${idOf(source)}`;
    if (covered || existingIds.has(reviewId) || usedSourceIds.has(idOf(source))) continue;
    usedSourceIds.add(idOf(source));
    const sourceMinutes = cleanMinutes(source.durationMinutes);
    const minutes = Math.min(
      FINAL_REVIEW_MAX_MINUTES,
      Math.max(
        FINAL_REVIEW_MIN_MINUTES,
        sourceMinutes > 0
          ? Math.round(sourceMinutes * SPACED_REVIEW_RATIO)
          : FINAL_REVIEW_MIN_MINUTES
      )
    );
    const focusDaysForSubject = focusCandidateDays.filter(d => focusByDay.get(d) === subjectId);
    const orderedDays = [
      ...focusDaysForSubject,
      ...studyDays.filter(d => !focusDaysForSubject.includes(d) && d !== bufferDate),
      ...(studyDays.includes(bufferDate) ? [bufferDate] : [])
    ];
    const day = orderedDays.find(d => fits(d, minutes));
    const block: FinalRevisionBlock = {
      kind: day === bufferDate ? 'buffer-review' : 'add-review',
      sessionId: reviewId,
      sourceSessionId: idOf(source),
      subjectId,
      subjectNameAr: nameOf(subjectId) || subjectNameOfSession(source),
      titleAr: `مراجعة أخيرة، ${source.titleAr || source.title}`,
      title: `Final review, ${source.title || source.titleAr}`,
      minutes,
      toDate: day || today,
      weakPercent: lesson.latestPercent
    };
    if (!day) {
      notFitted.push(block);
      continue;
    }
    book(day, minutes);
    blocks.push(block);
    addedSessions.push({
      id: reviewId,
      ...(source.lessonId ? { lessonId: source.lessonId } : {}),
      dayIndex: dayIndexOf(day, source.dayIndex),
      date: day,
      ...(source.subjectId ? { subjectId: source.subjectId } : {}),
      ...(source.subjectNameAr ? { subjectNameAr: source.subjectNameAr } : {}),
      chapterTitle: source.chapterTitle,
      chapterTitleAr: source.chapterTitleAr,
      pageFrom: source.pageFrom,
      pageTo: source.pageTo,
      durationMinutes: minutes,
      kind: 'revision',
      roundNumber: 0,
      title: block.title,
      titleAr: block.titleAr,
      isCompleted: false,
      spacedReviewOf: source.id,
      ...(source.sourceUrl ? { sourceUrl: source.sourceUrl } : {})
    });
  }

  // ٤) خانة إعادة أسئلة الغلط المستحقة لكل مادة، في يوم تركيزها.
  // الخانة اقتراح عرض بس: أسئلة الدفتر نفسها ما بتتجدولش كجلسات،
  // فهي مش بتدخل الخطة ولا بتتكرر مع كل تطبيق.
  for (const [subjectId, entries] of [...dueMistakesBySubject.entries()].sort((a, b) =>
    a[0].localeCompare(b[0])
  )) {
    const minutes = Math.min(
      MISTAKE_SLOT_MAX_MINUTES,
      Math.max(10, entries.length * MISTAKE_SLOT_MINUTES_PER_QUESTION)
    );
    const focusDaysForSubject = focusCandidateDays.filter(d => focusByDay.get(d) === subjectId);
    const orderedDays = [
      ...focusDaysForSubject,
      ...studyDays.filter(d => !focusDaysForSubject.includes(d) && d !== bufferDate),
      ...(studyDays.includes(bufferDate) ? [bufferDate] : [])
    ];
    const day = orderedDays.find(d => fits(d, minutes));
    const block: FinalRevisionBlock = {
      kind: 'mistake-retry',
      sessionId: `final-mistakes-${subjectId}`,
      subjectId,
      subjectNameAr: nameOf(subjectId),
      titleAr: 'إعادة أسئلة من دفتر الأخطاء',
      title: 'Retry questions from the mistake notebook',
      minutes,
      toDate: day || today,
      mistakeCount: entries.length
    };
    if (!day) {
      notFitted.push(block);
      continue;
    }
    book(day, minutes);
    blocks.push(block);
  }

  blocks.sort(
    (a, b) =>
      a.toDate.localeCompare(b.toDate) ||
      a.subjectId.localeCompare(b.subjectId) ||
      a.sessionId.localeCompare(b.sessionId)
  );

  const overflowDays = studyDays.filter(d => (usedByDay.get(d) || 0) > capOf(d));
  const days: FinalRevisionDay[] = windowDays.map(date => {
    const dayBlocks = blocks.filter(b => b.toDate === date);
    const totalMinutes = usedByDay.get(date) || 0;
    const blocksMinutes = dayBlocks.reduce((sum, b) => sum + b.minutes, 0);
    const focusSubjectId = focusByDay.get(date) || null;
    return {
      date,
      isRestDay: !isStudyDay(date),
      isBufferDay: date === bufferDate,
      focusSubjectId,
      focusSubjectNameAr: focusSubjectId ? nameOf(focusSubjectId) : '',
      blocks: dayBlocks,
      existingMinutes: Math.max(0, totalMinutes - blocksMinutes),
      totalMinutes,
      capMinutes: capOf(date),
      overCap: totalMinutes > capOf(date)
    };
  });

  const subjects: FinalSubjectAllocation[] = [...buckets.values()]
    .map(bucket => ({
      subjectId: bucket.subjectId,
      subjectNameAr: bucket.subjectNameAr,
      remainingSessions: bucket.remainingSessions,
      remainingMinutes: bucket.remainingMinutes,
      overdueSessions: bucket.overdueSessions,
      overdueMinutes: bucket.overdueMinutes,
      weakLessonCount: bucket.weakLessonCount,
      dueMistakeCount: bucket.dueMistakeCount,
      activeMistakeCount: bucket.activeMistakeCount,
      weightMinutes: weightOf(bucket),
      allocatedMinutes: allocatedBySubject.get(bucket.subjectId) || 0,
      focusDays: focusCandidateDays.filter(d => focusByDay.get(d) === bucket.subjectId)
    }))
    .filter(s => s.weightMinutes > 0 || s.remainingSessions > 0)
    .sort(
      (a, b) =>
        b.weightMinutes - a.weightMinutes ||
        b.remainingMinutes - a.remainingMinutes ||
        a.subjectNameAr.localeCompare(b.subjectNameAr, 'ar')
    );

  let nextPlan = plan;
  const changed = newDate.size > 0 || addedSessions.length > 0;
  if (changed) {
    const nextSessions = [
      ...plan.sessions.map(s => {
        const date = s ? newDate.get(s) : undefined;
        if (!date || date === s.date) return s;
        return { ...s, date, dayIndex: dayIndexOf(date, s.dayIndex) };
      }),
      ...addedSessions
    ].sort(
      (a, b) =>
        String(a?.date || '').localeCompare(String(b?.date || '')) ||
        (Number.isFinite(a?.dayIndex) ? a.dayIndex : 0) -
          (Number.isFinite(b?.dayIndex) ? b.dayIndex : 0) ||
        idOf(a).localeCompare(idOf(b))
    );
    nextPlan = { ...plan, sessions: nextSessions };
  }

  return {
    mode,
    phase,
    examDate,
    daysLeft,
    windowStart: today,
    windowEnd,
    studyDaysLeft: studyDays.length,
    bufferDate,
    freeCapacityMinutes,
    subjects,
    days,
    blocks,
    mockDates,
    mockSkipped,
    notFitted,
    overflowMinutes: notFitted.reduce((sum, b) => sum + b.minutes, 0),
    overflowDays,
    unmatchedWeak,
    plan: nextPlan,
    changed
  };
};

/**
 * نسخة العرض حسب الجمهور: `showDetail` false (تقارير ولي الأمر
 * مشمولة في باقة الطالب) بتشيل كل تفاصيل الضعف من الشكل نفسه،
 * مش بس من الواجهة: مفيش عدد دروس ضعيفة، ولا عدّادات دفتر أخطاء،
 * ولا أوزان وتوزيع بيكشف ترتيب ضعف المواد، ولا نسب اختبار، ولا
 * عناوين دروس ضعيفة مالها جلسة. اللي يفضل: حمل الخطة اللي فاضل
 * والاقتراح نفسه بأيامه وبلوكاته بكلام عام.
 */
export const finalRevisionViewForAudience = (
  proposal: FinalRevisionPlan,
  showDetail: boolean
): FinalRevisionPlan => {
  if (showDetail) return proposal;
  const stripBlock = (block: FinalRevisionBlock): FinalRevisionBlock => {
    const { weakPercent: _weak, mistakeCount: _mistakes, ...rest } = block;
    return rest;
  };
  return {
    ...proposal,
    subjects: proposal.subjects.map(subject => ({
      ...subject,
      weakLessonCount: 0,
      dueMistakeCount: 0,
      activeMistakeCount: 0,
      weightMinutes: 0,
      allocatedMinutes: 0
    })),
    days: proposal.days.map(day => ({ ...day, blocks: day.blocks.map(stripBlock) })),
    blocks: proposal.blocks.map(stripBlock),
    notFitted: proposal.notFitted.map(stripBlock),
    unmatchedWeak: []
  };
};

/**
 * تراجع الاقتراح: بيرجّع تواريخ الجلسات المتقرّبة، وبيشيل الجلسات
 * اللي الاقتراح ضافها ولسه ما اتعملتش، وبيحافظ على أي شغل حصل بعد
 * التطبيق. جلسة مقترحة الطالب خلّصها بتفضل: دي مذاكرة حصلت فعلًا.
 */
export const undoFinalRevision = (
  current: GeneratedPlan,
  before: GeneratedPlan
): GeneratedPlan => {
  const beforeIds = new Set(
    (Array.isArray(before?.sessions) ? before.sessions : []).map(s => idOf(s)).filter(Boolean)
  );
  const queues = new Map<string, StudySession[]>();
  for (const s of Array.isArray(before?.sessions) ? before.sessions : []) {
    if (!s) continue;
    const list = queues.get(idOf(s)) || [];
    list.push(s);
    queues.set(idOf(s), list);
  }
  const sessions = (Array.isArray(current?.sessions) ? current.sessions : [])
    .filter(
      s =>
        !(
          s &&
          idOf(s).startsWith('final-') &&
          !beforeIds.has(idOf(s)) &&
          !s.isCompleted
        )
    )
    .map(s => {
      const old = s ? queues.get(idOf(s))?.shift() : undefined;
      if (!old || old.date === s.date) return s;
      return { ...s, date: old.date, dayIndex: old.dayIndex };
    });
  sessions.sort(
    (a, b) =>
      String(a?.date || '').localeCompare(String(b?.date || '')) ||
      (Number.isFinite(a?.dayIndex) ? a.dayIndex : 0) -
        (Number.isFinite(b?.dayIndex) ? b.dayIndex : 0) ||
      idOf(a).localeCompare(idOf(b))
  );
  return { ...current, sessions };
};
