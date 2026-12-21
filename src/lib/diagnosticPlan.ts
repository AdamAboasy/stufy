/**
 * تشخيص المواد + اقتراح مراجعة موزونة بالضعف للأسبوع الجاي.
 * ==========================================================
 * SSP عارف حاجتين حقيقيتين: نتيجة آخر اختبار لكل درس
 * (`lessonWeakness.ts`)، واللي فاضل في الخطة لكل مادة بالدقايق
 * والجلسات والمتأجل. الملف ده بيجمعهم في تشخيص لكل مادة، وبيقترح
 * توزيع دقايق مراجعة إضافية للأسبوع الجاي متناسب مع فجوة الضعف
 * وحمل المادة اللي فاضل ونسبة المتأجل فيها.
 *
 * قواعد ثابتة:
 * - مفيش رقم مخترع: مادة ما اتعملش فيها اختبار نتيجتها
 *   `hasData: false` ودقتها `null`، مش صفر ولا تقدير. دقة المادة
 *   من آخر محاولة لكل درس (مرجحة بعدد الأسئلة)، زي ما الضعف نفسه
 *   بيتحسب من آخر محاولة، فإعادة الاختبار ما بتزوّدش الوزن.
 * - الاقتراح معاينة بس: جلسات موجودة بتتقرّب من الأسبوع الجاي لو
 *   معادها في حدود ٢١ يوم، أو جلسة مراجعة سريعة جديدة بنفس شكل
 *   المراجعة المتباعدة (نوع revision، وارثة هوية الدرس والمادة
 *   والباب والصفحات والمصدر من جلسة الدرس). مفيش جلسة بتتمسح ولا
 *   بتتكرر: id المراجعة المقترحة ثابت، ولو موجود أصلًا أو فيه
 *   مراجعة متباعدة لنفس الدرس في الأسبوع، الدرس بيتحسب متغطي.
 * - الاقتراح بيستخدم السعة الفاضية بس: مفيش يوم راحة بيتحط عليه
 *   حاجة، ومفيش يوم بيعدّي سقف الوقت اليومي، ومفيش حاجة على يوم
 *   الامتحان أو بعده. اللي ما لقاش مكان بيتحسب في `notFitted`
 *   بدقايقه بصراحة، والدرس الضعيف اللي مالوش جلسة في الخطة
 *   بيظهر في `unmatchedWeak` ومش بنخترع له جلسة.
 * - ربط الدرس بالمادة: هوية المنهج الأول
 *   (`curriculumLessonId` = مرحلة|مادة|باب|درس)، وبعدها مادة بنك
 *   الأسئلة من lessonId البنك (نظام|مرحلة|مادة|لغة|درس) مع مطابقة
 *   عائلات المواد (`bankSubjectsFor`)، وبعدها مطابقة العنوان مع
 *   جلسات الخطة. اللي ما يتربطش بيروح لمادة «unknown» بصراحة.
 *
 * قاعدة العرض (قرار آدم ٢٠/١٢/٢٠٢٦): تفاصيل الضعف بتروح لولي
 * الأمر لو تقاريره مشمولة في الباقة، وإلا للطالب نفسه. عشان كده
 * `diagnosticViewForAudience` بتشيل النسب وعدد الدروس الضعيفة
 * والتوزيع من نسخة الطالب لما `showDetail` تبقى false، وبيفضل
 * الاقتراح نفسه بكلام عام زي خطة الإنقاذ. المدرس مش طرف هنا:
 * دوره مراجعة وإضافة أسئلة بس، وغير مرتبط بالطلبة.
 *
 * Pure module — unit-tested with node --test.
 */
import type { GeneratedPlan, QuizResult, StudySession } from '../types/index.ts';
import {
  aggregateLessonWeakness,
  sessionsForWeakLesson,
  type LessonWeakness
} from './lessonWeakness.ts';
import { bankSubjectsFor } from './studentBanks.ts';
import { subjectLabel } from './subjects.ts';
import { SPACED_REVIEW_RATIO } from './spacedReview.ts';

/** طول نافذة الاقتراح بالأيام (شاملة النهارده) */
export const DIAGNOSTIC_WINDOW_DAYS = 7;
/** أبعد جلسة موجودة ممكن تتقرّب للأسبوع ده (نفس حد خطة الإنقاذ) */
export const DIAGNOSTIC_PULL_DAYS = 21;
/** سقف دقايق جلسة المراجعة المقترحة (نفس سقف المراجعة المتباعدة) */
export const DIAGNOSTIC_REVIEW_MAX_MINUTES = 30;
export const DIAGNOSTIC_REVIEW_MIN_MINUTES = 10;

export interface SubjectDiagnostic {
  subjectId: string;
  subjectNameAr: string;
  /** فيه نتيجة اختبار واحدة صالحة على الأقل للمادة دي؟ */
  hasData: boolean;
  /** محاولات الاختبار المسجلة لدروس المادة */
  attempts: number;
  /** دروس المادة اللي اتعملها اختبار */
  lessonsTested: number;
  /** دقة آخر محاولة لكل درس، مرجحة بالأسئلة. null = مفيش بيانات */
  accuracyPercent: number | null;
  /** دروس آخر اختبار ليها أقل من حد الضعف */
  weakLessonCount: number;
  /** جلسات مفتوحة فاضلة قبل الامتحان (المتأجلة داخلة) */
  remainingSessions: number;
  remainingMinutes: number;
  overdueSessions: number;
  overdueMinutes: number;
  /** المتأجل كنسبة من دقايق المادة اللي فاضلة (٠ لو مفيش فاضل) */
  overdueSharePercent: number;
  /**
   * دقايق المراجعة الإضافية المقترحة للمادة في الأسبوع الجاي.
   * صفر لو مفيش درس ضعيف قابل للتنفيذ أو مفيش سعة فاضية.
   */
  recommendedMinutes: number;
}

export type DiagnosticProposalKind = 'pull-forward' | 'add-review';

export interface DiagnosticProposalItem {
  kind: DiagnosticProposalKind;
  /** id الجلسة اللي هتتحرك، أو id جلسة المراجعة الجديدة */
  sessionId: string;
  /** جلسة الدرس الأصلية اللي المراجعة وارثة منها (add-review بس) */
  sourceSessionId?: string;
  subjectId: string;
  subjectNameAr: string;
  lessonTitle: string;
  titleAr: string;
  title: string;
  minutes: number;
  /** معاد الجلسة الحالي (pull-forward بس) */
  fromDate?: string;
  toDate: string;
  /** نسبة آخر اختبار للدرس الضعيف — تفصيلة ضعف، بتتشال من نسخة الطالب المحجوبة */
  weakPercent?: number;
}

export interface DiagnosticPlan {
  /** فيه أي نتيجة اختبار صالحة أصلًا؟ false = مفيش تشخيص، مش تشخيص بصفر */
  hasQuizData: boolean;
  windowStart: string;
  /** آخر يوم في النافذة (قبل الامتحان دايمًا) */
  windowEnd: string;
  examDaysLeft: number | null;
  /** أيام مذاكرة في النافذة بعد أيام الراحة */
  studyDaysInWindow: number;
  /** سعة الأسبوع الفاضية بالدقايق قبل الاقتراح */
  freeCapacityMinutes: number;
  subjects: SubjectDiagnostic[];
  /** الاقتراح القابل للتطبيق: جلسات تتقرّب ومراجعات تتضاف */
  proposal: DiagnosticProposalItem[];
  /** دروس ضعيفة ما لقتش مكان في الأسبوع ضمن السقف والراحة والامتحان */
  notFitted: DiagnosticProposalItem[];
  /** دقايق اللي ما لقاش مكان، محسوبة بصراحة مش مخفية */
  overflowMinutes: number;
  /** دروس ضعيفة مالها جلسة في الخطة — بنقولها ومش بنخترع جلسة */
  unmatchedWeak: LessonWeakness[];
  /** دروس ضعيفة متغطية أصلًا في الأسبوع (جلسة أو مراجعة موجودة) */
  alreadyCoveredCount: number;
  /** الخطة بعد تطبيق الاقتراح (نفس الخطة الأصلية لو مفيش تغيير) */
  plan: GeneratedPlan;
  changed: boolean;
}

export interface DiagnosticInput {
  plan: GeneratedPlan | null | undefined;
  today: string;
  /** أيام راحة الطالب 0=الأحد .. 6=السبت. undefined = بنستخدم أيام الخطة بس */
  daysOff?: number[] | null;
  quizResults?: QuizResult[] | null;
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

/** دقايق صالحة للحساب: سالب/Infinity من بيانات بايظة ما تسممش السقف */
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
  attempts: number;
  lessonsTested: number;
  latestCorrect: number;
  latestTotal: number;
  weakLessonCount: number;
  remainingSessions: number;
  remainingMinutes: number;
  overdueSessions: number;
  overdueMinutes: number;
}

interface Candidate {
  lesson: LessonWeakness;
  subjectId: string;
  kind: DiagnosticProposalKind;
  /** الجلسة اللي هتتحرك (pull) أو جلسة الدرس المصدر (add) */
  session: StudySession;
  minutes: number;
}

export const buildDiagnosticPlan = (input: DiagnosticInput): DiagnosticPlan => {
  const today = input && typeof input === 'object' ? input.today : '';
  const plan = input && typeof input === 'object' ? input.plan : null;
  const empty = (p: GeneratedPlan): DiagnosticPlan => ({
    hasQuizData: false,
    windowStart: today,
    windowEnd: isIsoDate(today) ? addDays(today, DIAGNOSTIC_WINDOW_DAYS - 1) : today,
    examDaysLeft: null,
    studyDaysInWindow: 0,
    freeCapacityMinutes: 0,
    subjects: [],
    proposal: [],
    notFitted: [],
    overflowMinutes: 0,
    unmatchedWeak: [],
    alreadyCoveredCount: 0,
    plan: p,
    changed: false
  });
  if (!plan || !isIsoDate(today) || !Array.isArray(plan.sessions)) {
    return empty(plan as GeneratedPlan);
  }

  const sessions = plan.sessions.filter(s => s && isIsoDate(s.date));
  const examDate = isIsoDate(plan.examDate) ? plan.examDate : null;
  const examDaysLeft = examDate ? daysBetween(today, examDate) : null;
  const windowEndRaw = addDays(today, DIAGNOSTIC_WINDOW_DAYS - 1);
  const windowEnd =
    examDate && addDays(examDate, -1) < windowEndRaw ? addDays(examDate, -1) : windowEndRaw;
  const windowOpen = windowEnd >= today;

  // أيام المذاكرة في النافذة (نفس قاعدة الإنقاذ والمراجعة المتباعدة)
  const rest = Array.isArray(input.daysOff)
    ? new Set(input.daysOff.filter(d => Number.isInteger(d) && d >= 0 && d <= 6))
    : null;
  const planDates = new Set(sessions.map(s => s.date));
  const isStudyDay = (iso: string): boolean =>
    rest ? !rest.has(weekdayOf(iso)) : planDates.has(iso);
  const windowDays: string[] = [];
  if (windowOpen) {
    for (let d = today; d <= windowEnd; d = addDays(d, 1)) windowDays.push(d);
  }
  const studyWindowDays = windowDays.filter(isStudyDay);

  const cap = Math.max(30, Number.isFinite(Number(plan.dailyMinutes)) ? Number(plan.dailyMinutes) : 0);
  const loadByDay = new Map<string, number>();
  for (const s of sessions) {
    loadByDay.set(s.date, (loadByDay.get(s.date) || 0) + cleanMinutes(s.durationMinutes));
  }
  const freeCapacityMinutes = studyWindowDays.reduce(
    (sum, d) => sum + Math.max(0, cap - (loadByDay.get(d) || 0)),
    0
  );

  // مواد الخطة: كل جلسة غير تجريبية، واللي فاضل من المفتوح قبل الامتحان
  const buckets = new Map<string, SubjectBucket>();
  const bucketFor = (subjectId: string, nameAr: string): SubjectBucket => {
    let bucket = buckets.get(subjectId);
    if (!bucket) {
      bucket = {
        subjectId,
        subjectNameAr: nameAr || (subjectId === 'unknown' ? '' : subjectLabel(subjectId, true)),
        attempts: 0,
        lessonsTested: 0,
        latestCorrect: 0,
        latestTotal: 0,
        weakLessonCount: 0,
        remainingSessions: 0,
        remainingMinutes: 0,
        overdueSessions: 0,
        overdueMinutes: 0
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
    if (!s.isCompleted && (!examDate || s.date < examDate)) {
      const minutes = cleanMinutes(s.durationMinutes);
      bucket.remainingSessions++;
      bucket.remainingMinutes += minutes;
      if (s.date < today) {
        bucket.overdueSessions++;
        bucket.overdueMinutes += minutes;
      }
    }
  }

  // ربط كل درس اتعمل اختبار بمادته
  const lessons = aggregateLessonWeakness(input.quizResults);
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
        // عائلة رياضة وأسماء البنك المختلفة عن id المنهج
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

  const lessonSubject = new Map<string, string>();
  for (const lesson of lessons) {
    const subjectId = subjectOfLesson(lesson);
    lessonSubject.set(lesson.lessonId, subjectId);
    const bucket = bucketFor(subjectId, '');
    bucket.attempts += lesson.attempts;
    bucket.lessonsTested++;
    bucket.latestCorrect += lesson.latestCorrect;
    bucket.latestTotal += lesson.latestTotal;
    if (lesson.isWeak) bucket.weakLessonCount++;
  }

  const totalRemainingMinutes = [...buckets.values()].reduce(
    (sum, b) => sum + b.remainingMinutes,
    0
  );

  // مرشحين الاقتراح من الدروس الضعيفة، الأضعف الأول
  const weak = lessons.filter(l => l.isWeak);
  const existingIds = new Set(plan.sessions.map(s => idOf(s)).filter(Boolean));
  const pullHorizon = addDays(today, DIAGNOSTIC_PULL_DAYS);
  const candidates: Candidate[] = [];
  const unmatchedWeak: LessonWeakness[] = [];
  let alreadyCoveredCount = 0;
  const usedSessionIds = new Set<string>();

  for (const lesson of weak) {
    const subjectId = lessonSubject.get(lesson.lessonId) || 'unknown';
    const matched = sessionsForWeakLesson(sessions, lesson)
      .filter(s => s.kind !== 'mock')
      .sort((a, b) => a.date.localeCompare(b.date) || idOf(a).localeCompare(idOf(b)));
    if (matched.length === 0) {
      unmatchedWeak.push(lesson);
      continue;
    }
    // متغطي أصلًا: جلسة مفتوحة للدرس في الأسبوع، أو مراجعة متباعدة
    // مفتوحة ليه في الأسبوع، أو مراجعة تشخيص اتضافت قبل كده
    const matchedIds = new Set(matched.map(idOf));
    const coveredInWindow = sessions.some(
      s =>
        !s.isCompleted &&
        s.date >= today &&
        s.date <= windowEnd &&
        (matchedIds.has(idOf(s)) || (s.spacedReviewOf && matchedIds.has(s.spacedReviewOf)))
    );
    const diagIdFor = (sourceId: string) => `diag-${sourceId}-${today}`;
    if (coveredInWindow || matched.some(s => existingIds.has(diagIdFor(idOf(s))))) {
      alreadyCoveredCount++;
      continue;
    }
    // جلسة جاية قريبة تتقرّب، وإلا مراجعة سريعة من جلسة الدرس
    const upcoming = matched.find(
      s =>
        !s.isCompleted &&
        !s.spacedReviewOf &&
        s.date > windowEnd &&
        s.date <= pullHorizon &&
        (!examDate || s.date < examDate)
    );
    if (upcoming && !usedSessionIds.has(idOf(upcoming))) {
      usedSessionIds.add(idOf(upcoming));
      candidates.push({
        lesson,
        subjectId,
        kind: 'pull-forward',
        session: upcoming,
        minutes: cleanMinutes(upcoming.durationMinutes)
      });
      continue;
    }
    const source =
      matched.find(s => s.isCompleted && s.kind === 'study' && !s.spacedReviewOf) ||
      matched.find(s => s.kind === 'study' && !s.spacedReviewOf) ||
      matched[0];
    if (usedSessionIds.has(idOf(source))) {
      // جلستين ضعيفتين اتطابقوا مع نفس الجلسة بالعنوان: واحدة تكفي
      alreadyCoveredCount++;
      continue;
    }
    usedSessionIds.add(idOf(source));
    const sourceMinutes = cleanMinutes(source.durationMinutes);
    candidates.push({
      lesson,
      subjectId,
      kind: 'add-review',
      session: source,
      minutes: Math.min(
        DIAGNOSTIC_REVIEW_MAX_MINUTES,
        Math.max(
          DIAGNOSTIC_REVIEW_MIN_MINUTES,
          sourceMinutes > 0 ? Math.round(sourceMinutes * SPACED_REVIEW_RATIO) : DIAGNOSTIC_REVIEW_MIN_MINUTES
        )
      )
    });
  }

  // توزيع دقايق الأسبوع: متناسب مع فجوة الضعف + حمل المادة + متأجلها،
  // ومحصور بالسعة الفاضية وبمجموع المرشحين القابلين للتنفيذ فعلًا
  const candidateMinutesBySubject = new Map<string, number>();
  for (const c of candidates) {
    candidateMinutesBySubject.set(
      c.subjectId,
      (candidateMinutesBySubject.get(c.subjectId) || 0) + c.minutes
    );
  }
  const weightOf = (bucket: SubjectBucket): number => {
    if (!candidateMinutesBySubject.has(bucket.subjectId) || bucket.latestTotal === 0) return 0;
    const accuracy = (bucket.latestCorrect / bucket.latestTotal) * 100;
    const weaknessGap = Math.max(0, (100 - accuracy) / 100);
    const loadShare =
      totalRemainingMinutes > 0 ? bucket.remainingMinutes / totalRemainingMinutes : 0;
    const overdueShare =
      bucket.remainingMinutes > 0 ? bucket.overdueMinutes / bucket.remainingMinutes : 0;
    return weaknessGap + loadShare + 0.5 * overdueShare;
  };
  const totalCandidateMinutes = candidates.reduce((sum, c) => sum + c.minutes, 0);
  const budget = windowOpen ? Math.min(freeCapacityMinutes, totalCandidateMinutes) : 0;
  const weights = [...buckets.values()].map(b => ({ bucket: b, weight: weightOf(b) }));
  const totalWeight = weights.reduce((sum, w) => sum + w.weight, 0);
  const recommendedBySubject = new Map<string, number>();
  if (budget > 0 && totalWeight > 0) {
    // أكبر باقي عشان المجموع يطابق الميزانية بالظبط، وسقف كل مادة
    // دقايق مرشحينها (مش هنقترح دقايق مالهاش جلسة تنفذها)
    const shares = weights
      .filter(w => w.weight > 0)
      .map(w => {
        const raw = (budget * w.weight) / totalWeight;
        const capForSubject = candidateMinutesBySubject.get(w.bucket.subjectId) || 0;
        return {
          subjectId: w.bucket.subjectId,
          floor: Math.min(capForSubject, Math.floor(raw)),
          remainder: raw - Math.floor(raw),
          capForSubject
        };
      });
    let allocated = shares.reduce((sum, s) => sum + s.floor, 0);
    for (const share of [...shares].sort((a, b) => b.remainder - a.remainder)) {
      if (allocated >= budget) break;
      if (share.floor < share.capForSubject) {
        share.floor++;
        allocated++;
      }
    }
    // سقوف المواد ممكن تسيب فائض: بيروح لأي مادة لسه عندها مرشحين
    for (const share of shares) {
      if (allocated >= budget) break;
      const room = Math.min(share.capForSubject - share.floor, budget - allocated);
      if (room > 0) {
        share.floor += room;
        allocated += room;
      }
    }
    for (const share of shares) recommendedBySubject.set(share.subjectId, share.floor);
  }

  // التنفيذ على مرحلتين: الأولى الأضعف الأول ضمن توزيع مادته،
  // والتانية أي سعة فاضلة بتروح للي لسه مستني بدل ما تضيع عشان
  // جلسة أطول من توزيع مادتها بكام دقيقة. سقف اليوم وأيام الراحة
  // والامتحان حدود صلبة في المرحلتين، واللي يفضل بيتحسب notFitted.
  const usedByDay = new Map<string, number>();
  for (const d of studyWindowDays) usedByDay.set(d, loadByDay.get(d) || 0);
  const spentBySubject = new Map<string, number>();
  const proposal: DiagnosticProposalItem[] = [];
  const notFitted: DiagnosticProposalItem[] = [];
  const placedCandidates: { candidate: Candidate; toDate: string }[] = [];

  const toItem = (c: Candidate, toDate: string): DiagnosticProposalItem => ({
    kind: c.kind,
    sessionId:
      c.kind === 'add-review' ? `diag-${idOf(c.session)}-${today}` : idOf(c.session),
    ...(c.kind === 'add-review' ? { sourceSessionId: idOf(c.session) } : {}),
    subjectId: c.subjectId,
    subjectNameAr:
      buckets.get(c.subjectId)?.subjectNameAr || subjectNameOfSession(c.session),
    lessonTitle: c.lesson.lessonTitle,
    titleAr:
      c.kind === 'add-review'
        ? `مراجعة سريعة، ${c.session.titleAr || c.session.title}`
        : c.session.titleAr || c.session.title,
    title:
      c.kind === 'add-review'
        ? `Quick review, ${c.session.title || c.session.titleAr}`
        : c.session.title || c.session.titleAr,
    minutes: c.minutes,
    ...(c.kind === 'pull-forward' ? { fromDate: c.session.date } : {}),
    toDate,
    weakPercent: c.lesson.latestPercent
  });

  const waiting: Candidate[] = [];
  const tryPlace = (candidate: Candidate, respectAllocation: boolean): boolean => {
    const recommended = recommendedBySubject.get(candidate.subjectId) || 0;
    const spent = spentBySubject.get(candidate.subjectId) || 0;
    if (respectAllocation && spent + candidate.minutes > recommended) return false;
    const day = windowOpen
      ? studyWindowDays.find(d => (usedByDay.get(d) || 0) + candidate.minutes <= cap)
      : undefined;
    if (!day) return false;
    usedByDay.set(day, (usedByDay.get(day) || 0) + candidate.minutes);
    spentBySubject.set(candidate.subjectId, spent + candidate.minutes);
    proposal.push(toItem(candidate, day));
    placedCandidates.push({ candidate, toDate: day });
    return true;
  };
  for (const candidate of candidates) {
    if (!tryPlace(candidate, true)) waiting.push(candidate);
  }
  for (const candidate of waiting) {
    if (!tryPlace(candidate, false)) {
      // معادها الأصلي للمتقرّبة، والنهارده كمرجع للمراجعة اللي ما اتضافتش
      notFitted.push(
        toItem(candidate, candidate.kind === 'pull-forward' ? candidate.session.date : today)
      );
    }
  }

  // بناء الخطة المقترحة: تحريك المتقرّبة وإضافة المراجعات، من غير حذف
  const dayIndexOf = (date: string, fallback: number): number => {
    if (!isIsoDate(plan.startDate)) return fallback;
    const diff = daysBetween(plan.startDate, date);
    return diff >= 0 ? diff : fallback;
  };
  let changed = false;
  const pulledDate = new Map<StudySession, string>();
  const addedSessions: StudySession[] = [];
  for (const { candidate, toDate } of placedCandidates) {
    if (candidate.kind === 'pull-forward') {
      pulledDate.set(candidate.session, toDate);
    } else {
      const source = candidate.session;
      addedSessions.push({
        id: `diag-${idOf(source)}-${today}`,
        ...(source.lessonId ? { lessonId: source.lessonId } : {}),
        dayIndex: dayIndexOf(toDate, source.dayIndex),
        date: toDate,
        ...(source.subjectId ? { subjectId: source.subjectId } : {}),
        ...(source.subjectNameAr ? { subjectNameAr: source.subjectNameAr } : {}),
        chapterTitle: source.chapterTitle,
        chapterTitleAr: source.chapterTitleAr,
        pageFrom: source.pageFrom,
        pageTo: source.pageTo,
        durationMinutes: candidate.minutes,
        kind: 'revision',
        roundNumber: 0,
        title: `Quick review, ${source.title}`,
        titleAr: `مراجعة سريعة، ${source.titleAr}`,
        isCompleted: false,
        spacedReviewOf: source.id,
        ...(source.sourceUrl ? { sourceUrl: source.sourceUrl } : {})
      });
    }
  }
  let nextPlan = plan;
  if (placedCandidates.length > 0) {
    changed = true;
    const nextSessions = [
      ...plan.sessions.map(s => {
        const date = s ? pulledDate.get(s) : undefined;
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

  const subjects: SubjectDiagnostic[] = [...buckets.values()]
    .map(bucket => ({
      subjectId: bucket.subjectId,
      subjectNameAr: bucket.subjectNameAr,
      hasData: bucket.lessonsTested > 0,
      attempts: bucket.attempts,
      lessonsTested: bucket.lessonsTested,
      accuracyPercent:
        bucket.latestTotal > 0
          ? Math.round((bucket.latestCorrect / bucket.latestTotal) * 100)
          : null,
      weakLessonCount: bucket.weakLessonCount,
      remainingSessions: bucket.remainingSessions,
      remainingMinutes: bucket.remainingMinutes,
      overdueSessions: bucket.overdueSessions,
      overdueMinutes: bucket.overdueMinutes,
      overdueSharePercent:
        bucket.remainingMinutes > 0
          ? Math.round((bucket.overdueMinutes / bucket.remainingMinutes) * 100)
          : 0,
      recommendedMinutes: recommendedBySubject.get(bucket.subjectId) || 0
    }))
    .sort(
      (a, b) =>
        b.recommendedMinutes - a.recommendedMinutes ||
        (a.accuracyPercent ?? 101) - (b.accuracyPercent ?? 101) ||
        b.remainingMinutes - a.remainingMinutes ||
        a.subjectNameAr.localeCompare(b.subjectNameAr, 'ar')
    );

  return {
    hasQuizData: lessons.length > 0,
    windowStart: today,
    windowEnd,
    examDaysLeft,
    studyDaysInWindow: studyWindowDays.length,
    freeCapacityMinutes,
    subjects,
    proposal,
    notFitted,
    overflowMinutes: notFitted.reduce((sum, i) => sum + i.minutes, 0),
    unmatchedWeak,
    alreadyCoveredCount,
    plan: nextPlan,
    changed
  };
};

/**
 * نسخة العرض حسب الجمهور: `showDetail` false (تقارير ولي الأمر
 * مشمولة في باقة الطالب) بتشيل كل تفاصيل الضعف من الشكل نفسه،
 * مش بس من الواجهة: مفيش نسب، ولا عدد دروس ضعيفة، ولا توزيع
 * دقايق بيكشف ترتيب ضعف المواد، ولا عناوين دروس ضعيفة مالها
 * جلسة. اللي يفضل: حمل الخطة اللي فاضل (الطالب شايفه أصلًا)
 * والاقتراح نفسه بعناوين جلساته ومواعيده.
 */
export const diagnosticViewForAudience = (
  diagnostic: DiagnosticPlan,
  showDetail: boolean
): DiagnosticPlan => {
  if (showDetail) return diagnostic;
  return {
    ...diagnostic,
    subjects: diagnostic.subjects.map(subject => ({
      ...subject,
      hasData: false,
      attempts: 0,
      lessonsTested: 0,
      accuracyPercent: null,
      weakLessonCount: 0,
      recommendedMinutes: 0
    })),
    proposal: diagnostic.proposal.map(({ weakPercent: _weak, ...item }) => item),
    notFitted: diagnostic.notFitted.map(({ weakPercent: _weak, ...item }) => item),
    unmatchedWeak: []
  };
};

/**
 * تراجع الاقتراح: بيرجّع تواريخ الجلسات المتقرّبة، وبيشيل جلسات
 * المراجعة اللي الاقتراح ضافها ولسه ما اتعملتش، وبيحافظ على أي
 * شغل حصل بعد التطبيق (إتمام، رابط مصدر، مراجعات متباعدة جديدة).
 * مراجعة مقترحة الطالب خلّصها بتفضل: دي مذاكرة حصلت فعلًا.
 */
export const undoDiagnosticPlan = (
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
          idOf(s).startsWith('diag-') &&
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
