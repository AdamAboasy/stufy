/**
 * قائمة إكمال البداية وإرشاد أول أسبوع (حلقة التفعيل).
 * =====================================================================
 * كل خطوة بتتشتق من حالة الطالب الحقيقية المسجلة أصلاً، مفيش عدّادات
 * جديدة ولا حقول Firestore جديدة:
 * - الخطة من جلسات `generatedPlan`، وأول جلسة من `isCompleted`.
 * - تحديد المستوى من `placementDiagnostic` (اتعمل أو اتأجل)، ولو الطالب
 *   عنده اختبار درس أصلاً فالكارت مش بيتعرض له تاني (`placementPromptState`)
 *   فالخطوة «مش محتاجها دلوقتي» بدل ما تفضل معلّقة للأبد.
 * - أول اختبار من `quizResults` من غير درجة: نوع المدخل ما فيهوش
 *   `correct` أصلاً، فالقائمة مستحيل تسرّب نتيجة للطالب لما تقارير ولي
 *   الأمر مشمولة في باقته، وشكلها واحد في الحالتين. اختبار تحديد
 *   المستوى لوحده ما بيكمّلش خطوة أول اختبار درس.
 * - ولي الأمر خطوة بس لو تقاريره مشمولة في الباقة (`guardianInPlan`
 *   بيتحسب برّه من `lessonWeakness.weaknessAudience`)، وبتكمل لما دعوة
 *   حقيقية تتسجل على ملف الطالب، مش بمجرد فتح صفحة الإعداد.
 * - تثبيت التطبيق خطوة بس لو المتصفح عرض التثبيت فعلاً
 *   (`installPromptAvailable` بيتمرر من الواجهة) أو التطبيق متثبت
 *   أصلاً، فمفيش خطوة مستحيلة على متصفح ما بيدعمش التثبيت.
 * - التذكير من إعداد `reminder` المفعّل بساعة صالحة، ومصدر الدرس من
 *   رابط مصدر صالح مربوط على جلسة (`sessionSource`).
 * - المدرس مش طرف هنا: مراجعة وإضافة أسئلة بس، وغير مرتبط بالطلبة.
 *
 * الإخفاء محلي على الجهاز بمفتاح لكل طالب، والقائمة بتختفي لما تكمل
 * أو الطالب يخفيها. أي بيانات بايظة بتتقرا «لسه ما اتعملتش» بدل ما
 * تخترع إنجاز أو توقّع الشاشة.
 *
 * Pure module, unit-tested with node --test. No DOM, no Firebase.
 */
import type { PlacementDiagnosticState, QuizResult, StudySession } from '../types/index.ts';
import { isValidReminderTime } from './reminders.ts';
import { parseSessionSourceUrl } from './sessionSource.ts';

export type OnboardingStepId =
  | 'plan'
  | 'first-session'
  | 'placement'
  | 'first-quiz'
  | 'guardian'
  | 'install'
  | 'reminder'
  | 'source';

/** skipped وnot-needed محسومين في التقدم، بس متقالين بصراحة مش «خلصت» */
export type OnboardingStepState = 'done' | 'pending' | 'skipped' | 'not-needed';

/** الفعل الحقيقي اللي زرار الخطوة بيودي له في الواجهة */
export type OnboardingAction =
  | 'setup'
  | 'today-tasks'
  | 'placement'
  | 'questions'
  | 'settings'
  | 'install';

export interface OnboardingStep {
  id: OnboardingStepId;
  state: OnboardingStepState;
  /** محسومة في التقدم: خلصت أو اتأجلت بقرار الطالب أو مش محتاجها */
  resolved: boolean;
  labelAr: string;
  labelEn: string;
  hintAr: string;
  hintEn: string;
  action: OnboardingAction;
  actionLabelAr: string;
  actionLabelEn: string;
}

export type OnboardingPhase = 'setup' | 'first-week' | 'settling' | 'complete';

export interface OnboardingChecklist {
  steps: OnboardingStep[];
  /** خطوات محسومة من كل الخطوات المعروضة فعلاً */
  resolvedCount: number;
  totalCount: number;
  /** نسبة التقدم 0 لحد 100 */
  percent: number;
  complete: boolean;
  /** أول خطوة لسه مستنية، أو null لو القائمة كملت */
  nextStep: OnboardingStep | null;
  /** الكارت يظهر: لسه ما كملتش والطالب ما أخفاهاش على الجهاز ده */
  visible: boolean;
  dismissed: boolean;
  phase: OnboardingPhase;
  /** يوم الطالب في أول أسبوع (1 لحد 7)، أو null لو البداية مش معروفة */
  firstWeekDay: number | null;
}

export interface OnboardingInput {
  /** جلسات الخطة، أو null/undefined لو مفيش خطة أصلاً */
  sessions?: StudySession[] | null;
  /** حالة تحديد المستوى على ملف الطالب: تواريخ بس */
  placement?: PlacementDiagnosticState | null;
  /**
   * نتائج الاختبارات من غير الدرجة: النوع بيمنع قراءة `correct` هنا،
   * فمفيش طريق لعرض نتيجة على الطالب من القائمة دي.
   */
  quizResults?: Pick<QuizResult, 'lessonId' | 'total' | 'at' | 'source'>[] | null;
  /** تقارير ولي الأمر مشمولة في باقة الطالب؟ من غيرها مفيش خطوة ولي أمر */
  guardianInPlan?: boolean;
  /** دعوة ولي الأمر المسجلة على ملف الطالب، لو اتعملت */
  parentInvite?: { code?: unknown; status?: unknown } | null;
  /** المتصفح عرض تثبيت التطبيق فعلاً دلوقتي */
  installPromptAvailable?: boolean;
  /** التطبيق شغال متثبت أصلاً (standalone أو اتثبت في الزيارة دي) */
  appInstalled?: boolean;
  /** إعداد التذكير اليومي على ملف الطالب */
  reminder?: { enabled?: unknown; time?: unknown } | null;
  /** الطالب أخفى القائمة على الجهاز ده */
  dismissed?: boolean;
  /** بداية الخطة أو التسجيل YYYY-MM-DD، لإرشاد أول أسبوع */
  startedOn?: string | null;
  /** النهاردة YYYY-MM-DD زي ما اللوحة بتحسبها */
  today?: string | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const realIsoDay = (day: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const parsed = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === day;
};

/** جلسة حقيقية بس: معرّف وتاريخ صالحين، فشكل بايظ ما يعملش خطة مخترعة */
const cleanSessions = (sessions: OnboardingInput['sessions']): Record<string, unknown>[] =>
  (Array.isArray(sessions) ? sessions : []).filter(
    (s): s is StudySession =>
      isRecord(s) &&
      typeof s.id === 'string' &&
      s.id.trim().length > 0 &&
      typeof s.date === 'string' &&
      realIsoDay(s.date)
  ) as unknown as Record<string, unknown>[];

/** لحظة ISO حقيقية بس: تاريخ مستحيل أو كلام حر ما يكمّلش خطوة */
const validMoment = (value: unknown): boolean => {
  if (typeof value !== 'string') return false;
  const m = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.exec(
    value.trim()
  );
  if (!m || !realIsoDay(m[1])) return false;
  if (m[2] !== undefined && (Number(m[2]) > 23 || Number(m[3]) > 59 || Number(m[4] || 0) > 59)) {
    return false;
  }
  return Number.isFinite(Date.parse(value.trim()));
};

/** نتيجة اختبار حقيقية للعدّ: درس معروف وأسئلة حقيقية ووقت صالح، من غير درجة */
const validQuizzes = (
  results: OnboardingInput['quizResults']
): Record<string, unknown>[] =>
  ((Array.isArray(results) ? results : []) as unknown[]).filter(
    (q): q is Record<string, unknown> =>
      isRecord(q) &&
      typeof q.lessonId === 'string' &&
      q.lessonId.trim().length > 0 &&
      typeof q.total === 'number' &&
      Number.isFinite(q.total) &&
      q.total > 0 &&
      validMoment(q.at)
  );

const isoDay = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const day = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const parsed = Date.parse(`${day}T00:00:00Z`);
  if (!Number.isFinite(parsed)) return null;
  // تاريخ مستحيل زي 2026-02-31 بيتلف لشهر تاني: بنرفضه بدل ما نخترع يوم
  return new Date(parsed).toISOString().slice(0, 10) === day ? day : null;
};

const firstWeekDayOf = (startedOn: unknown, today: unknown): number | null => {
  const start = isoDay(startedOn);
  const now = isoDay(today);
  if (!start || !now) return null;
  const diff = Math.round(
    (Date.parse(`${now}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000
  );
  if (!Number.isFinite(diff) || diff < 0 || diff > 6) return null;
  return diff + 1;
};

type StepCopy = Pick<
  OnboardingStep,
  'labelAr' | 'labelEn' | 'hintAr' | 'hintEn' | 'action' | 'actionLabelAr' | 'actionLabelEn'
>;

const COPY: Record<OnboardingStepId, StepCopy> = {
  plan: {
    labelAr: 'اعمل خطتك',
    labelEn: 'Build your plan',
    hintAr: 'اختار سنتك وساعات مذاكرتك، وهنوزّع المنهج على أيامك قبل الامتحان.',
    hintEn: 'Pick your year and daily study hours, and we spread the curriculum over your days.',
    action: 'setup',
    actionLabelAr: 'ابدأ الإعداد',
    actionLabelEn: 'Start setup'
  },
  'first-session': {
    labelAr: 'خلّص أول جلسة',
    labelEn: 'Finish your first session',
    hintAr: 'جلسة واحدة من خطة النهاردة، وعلّمها خلصت لما تخلصها فعلاً.',
    hintEn: 'One session from today\u2019s plan, marked done when you really finish it.',
    action: 'today-tasks',
    actionLabelAr: 'شوف جلسات النهاردة',
    actionLabelEn: 'See today\u2019s sessions'
  },
  placement: {
    labelAr: 'اختبار تحديد المستوى',
    labelEn: 'Placement check',
    hintAr: 'اختبار قصير من دروس خطتك، أو أجّله من كارته لو مش جاهز دلوقتي.',
    hintEn: 'A short check from your plan lessons, or postpone it from its card.',
    action: 'placement',
    actionLabelAr: 'روح للاختبار',
    actionLabelEn: 'Go to the check'
  },
  'first-quiz': {
    labelAr: 'اعمل أول اختبار درس',
    labelEn: 'Take your first lesson quiz',
    hintAr: 'بعد ما تخلّص جلسة، جرّب الاختبار السريع بتاع درسها من صفحة الأسئلة.',
    hintEn: 'After a session, try its quick lesson quiz from the questions page.',
    action: 'questions',
    actionLabelAr: 'افتح الأسئلة',
    actionLabelEn: 'Open questions'
  },
  guardian: {
    labelAr: 'ادعُ ولي أمرك',
    labelEn: 'Invite your guardian',
    hintAr: 'متابعة ولي الأمر مشمولة في باقتك، والدعوة بتكمل لما كودها يتسجل.',
    hintEn: 'Guardian follow-up is in your plan, and the invite counts once its code is saved.',
    action: 'settings',
    actionLabelAr: 'افتح الإعدادات',
    actionLabelEn: 'Open settings'
  },
  install: {
    labelAr: 'ثبّت التطبيق',
    labelEn: 'Install the app',
    hintAr: 'المتصفح سامح بالتثبيت دلوقتي، وخطة النهاردة هتفتح بسرعة من شاشتك.',
    hintEn: 'Your browser can install it now, so today\u2019s plan opens fast from your home screen.',
    action: 'install',
    actionLabelAr: 'ثبّت دلوقتي',
    actionLabelEn: 'Install now'
  },
  reminder: {
    labelAr: 'فعّل تذكير يومي',
    labelEn: 'Turn on a daily reminder',
    hintAr: 'إشعار واحد بس في اليوم في الساعة اللي تختارها، من إعداداتك.',
    hintEn: 'One notification a day at a time you choose, from your settings.',
    action: 'settings',
    actionLabelAr: 'افتح الإعدادات',
    actionLabelEn: 'Open settings'
  },
  source: {
    labelAr: 'اربط مصدر درس',
    labelEn: 'Link a lesson source',
    hintAr: 'الزق رابط الدرس اللي بتذاكر منه فعلاً، يوتيوب أو منصة مدرسك، على جلسة من جلسات النهاردة.',
    hintEn: 'Paste the lesson link you really study from, YouTube or your teacher\u2019s platform, on a session today.',
    action: 'today-tasks',
    actionLabelAr: 'شوف جلسات النهاردة',
    actionLabelEn: 'See today\u2019s sessions'
  }
};

const step = (id: OnboardingStepId, state: OnboardingStepState): OnboardingStep => ({
  id,
  state,
  resolved: state !== 'pending',
  ...COPY[id]
});

export const buildOnboardingChecklist = (
  input: OnboardingInput | null | undefined
): OnboardingChecklist => {
  const safe: OnboardingInput = isRecord(input) ? input : {};
  const sessions = cleanSessions(safe.sessions);
  const quizzes = validQuizzes(safe.quizResults);
  const lessonQuizzes = quizzes.filter(q => q.source !== 'placement');
  const placement = isRecord(safe.placement) ? safe.placement : {};

  const planDone = sessions.length > 0;
  const firstSessionDone = sessions.some(s => s.isCompleted === true);

  const placementTaken =
    validMoment(placement.lastAttemptAt) || quizzes.some(q => q.source === 'placement');
  const placementState: OnboardingStepState = placementTaken
    ? 'done'
    : validMoment(placement.skippedAt)
      ? 'skipped'
      : lessonQuizzes.length > 0
        ? 'not-needed'
        : 'pending';

  const invite = isRecord(safe.parentInvite) ? safe.parentInvite : null;
  const guardianInvited = Boolean(
    invite &&
      typeof invite.code === 'string' &&
      invite.code.trim().length > 0 &&
      invite.status !== 'revoked'
  );

  const reminder = isRecord(safe.reminder) ? safe.reminder : null;
  const reminderSet = Boolean(
    reminder &&
      reminder.enabled === true &&
      typeof reminder.time === 'string' &&
      isValidReminderTime(reminder.time)
  );

  const sourceLinked = sessions.some(
    s => typeof s.sourceUrl === 'string' && parseSessionSourceUrl(s.sourceUrl).ok
  );

  const steps: OnboardingStep[] = [
    step('plan', planDone ? 'done' : 'pending'),
    step('first-session', firstSessionDone ? 'done' : 'pending'),
    step('placement', placementState),
    step('first-quiz', lessonQuizzes.length > 0 ? 'done' : 'pending')
  ];
  if (safe.guardianInPlan === true) {
    steps.push(step('guardian', guardianInvited ? 'done' : 'pending'));
  }
  if (safe.installPromptAvailable === true || safe.appInstalled === true) {
    steps.push(step('install', safe.appInstalled === true ? 'done' : 'pending'));
  }
  steps.push(step('reminder', reminderSet ? 'done' : 'pending'));
  steps.push(step('source', sourceLinked ? 'done' : 'pending'));

  const resolvedCount = steps.filter(s => s.resolved).length;
  const totalCount = steps.length;
  const complete = resolvedCount === totalCount;
  const dismissed = safe.dismissed === true;
  const firstWeekDay = firstWeekDayOf(safe.startedOn, safe.today);

  return {
    steps,
    resolvedCount,
    totalCount,
    percent: totalCount === 0 ? 100 : Math.round((resolvedCount / totalCount) * 100),
    complete,
    nextStep: steps.find(s => !s.resolved) ?? null,
    visible: !complete && !dismissed,
    dismissed,
    phase: complete
      ? 'complete'
      : !planDone
        ? 'setup'
        : firstWeekDay !== null
          ? 'first-week'
          : 'settling',
    firstWeekDay
  };
};

/* ------------------------------------------------------------------ */
/* الإخفاء المحلي لكل طالب                                              */
/* ------------------------------------------------------------------ */

/** مفتاح `ssp_` عشان مسح بيانات الجهاز المحلي يشيله مع باقي بيانات التطبيق */
export const onboardingDismissKey = (studentId: unknown): string | null => {
  if (typeof studentId !== 'string' || !studentId.trim()) return null;
  return `ssp_onboarding_checklist_v1:${encodeURIComponent(studentId.trim())}`;
};

export interface OnboardingDismissState {
  version: 1;
  /** لحظة الإخفاء ISO، وفاضية لو القائمة لسه ظاهرة */
  dismissedAt: string;
}

export const emptyOnboardingDismissState = (): OnboardingDismissState => ({
  version: 1,
  dismissedAt: ''
});

/** قراءة حالة الإخفاء: أي شكل بايظ بيرجع «لسه ظاهرة» بدل إخفاء مخترع */
export const parseOnboardingDismissState = (raw: unknown): OnboardingDismissState => {
  let value: unknown = raw;
  if (typeof raw === 'string') {
    const text = raw.trim();
    if (!text) return emptyOnboardingDismissState();
    try {
      value = JSON.parse(text);
    } catch {
      return emptyOnboardingDismissState();
    }
  }
  if (!isRecord(value)) return emptyOnboardingDismissState();
  return {
    version: 1,
    dismissedAt: validMoment(value.dismissedAt) ? (value.dismissedAt as string) : ''
  };
};

export const serializeOnboardingDismissState = (
  state: OnboardingDismissState | null | undefined
): string =>
  JSON.stringify({
    version: 1,
    dismissedAt: state && validMoment(state.dismissedAt) ? state.dismissedAt : ''
  });
