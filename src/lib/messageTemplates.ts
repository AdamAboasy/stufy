/**
 * قوالب رسائل الأدمن للطالب — **عامية مصرية**، بأكتر من نص لكل نوع
 * (زرار «رسالة تانية» بيولّد نص مختلف)، بتخاطب مذكر/مؤنث صح، وبتتكلم
 * عن مستوى الطالب الفعلي (المرحلة، نسبة الخطة، أقوى مادة، ستريك المذاكرة)
 * من البيانات اللي الأدمن أصلاً شايفها في الملف — من غير أي AI ولا قراءة
 * إضافية.
 *
 * القالب نقطة بداية: الأدمن بيعدّله قبل الإرسال زي ما هو عايز.
 */

export type MessageTemplateType =
  | 'welcome'
  | 'follow_up'
  | 'not_started'
  | 'parent_welcome'
  | 'parent_follow_up'
  | 'parent_warning'
  | 'parent_plans'
  | 'parent_renewal';
export type MessageGender = 'male' | 'female';

export interface MessageTypeOption {
  type: MessageTemplateType;
  labelAr: string;
  labelEn: string;
}

export const MESSAGE_TYPE_OPTIONS: MessageTypeOption[] = [
  { type: 'welcome', labelAr: 'ترحيب', labelEn: 'Welcome' },
  { type: 'follow_up', labelAr: 'متابعة', labelEn: 'Follow-up' },
  { type: 'not_started', labelAr: 'ليه لسه مبدأتش؟', labelEn: 'Not started yet' }
];

/** أنواع رسائل ولي الأمر — بتظهر لمن شريط المرسل لولي الأمر بس */
export const PARENT_MESSAGE_TYPE_OPTIONS: MessageTypeOption[] = [
  { type: 'parent_welcome', labelAr: 'ترحيب', labelEn: 'Welcome' },
  { type: 'parent_follow_up', labelAr: 'متابعة وتقرير', labelEn: 'Follow-up' },
  { type: 'parent_warning', labelAr: 'تحذير', labelEn: 'Warning' },
  { type: 'parent_plans', labelAr: 'عرض الباقات', labelEn: 'Plan offer' },
  { type: 'parent_renewal', labelAr: 'تجديد الاشتراك', labelEn: 'Renewal' }
];

export const typeLabel = (type: MessageTemplateType, isArabic: boolean): string => {
  const found =
    MESSAGE_TYPE_OPTIONS.find(t => t.type === type) ||
    PARENT_MESSAGE_TYPE_OPTIONS.find(t => t.type === type) ||
    MESSAGE_TYPE_OPTIONS[0];
  return isArabic ? found.labelAr : found.labelEn;
};

/* ------------------------------------------------------------------ */
/*  الاقتراح: أحسن نوع حسب حالة الطالب                                 */
/* ------------------------------------------------------------------ */

/** الحقول اللي الاقتراح محتاجها من ملف الطالب */
export interface StudentMessageSnapshot {
  fullNameAr?: string;
  fullName?: string;
  registrationDate?: string;
  subscriptionExpiryDate?: string;
  lastActivity?: string;
  status?: string;
  /** الباقة الحالية — الاقتراح لولي الأمر بيعرض باقة أعلى لما مش «بطل» */
  subscriptionPlan?: string;
  generatedPlan?: unknown;
  studyPlans?: unknown[];
  subjects?: unknown[];
  /* للتخصيص (المستوى) */
  gender?: string;
  academicYearAr?: string;
  overallProgress?: number;
  performanceReport?: {
    studyStreakDays?: number;
    subjectMastery?: { subject: string; score: number }[];
  };
}

export interface MessageSuggestion {
  type: MessageTemplateType;
  reasonAr: string;
  reasonEn: string;
}

const DAY_MS = 86_400_000;

/** فرق الأيام من تاريخ ISO؛ تاريخ غلط/ناقص → null */
const daysBetween = (iso: string | undefined, now: Date): number | null => {
  if (!iso) return null;
  const time = new Date(iso).getTime();
  if (!Number.isFinite(time)) return null;
  return Math.floor((now.getTime() - time) / DAY_MS);
};

/**
 * اقتراح أحسن رسالة — أول قاعدة منطبقه بتكسب:
 * 1. مسجل ≤ يومين            → ترحيب
 * 2. ما بدأش خطته            → «ليه لسه مبدأتش؟»
 * 3. الاشتراك خلص/≤3 أيام    → متابعة (تجديد)
 * 4. آخر نشاط ≥7 أيام/مافيش  → متابعة
 * 5. الباقي                  → متابعة عامة
 */
export const suggestMessageType = (
  student: StudentMessageSnapshot,
  now: Date = new Date()
): MessageSuggestion => {
  const daysRegistered = daysBetween(student.registrationDate, now);
  const started = !!(
    student.generatedPlan ||
    (student.studyPlans && student.studyPlans.length > 0) ||
    (student.subjects && student.subjects.length > 0) ||
    student.lastActivity
  );
  const daysActive = daysBetween(student.lastActivity, now);
  const sinceExpiry = daysBetween(student.subscriptionExpiryDate, now);
  const daysToExpiry = sinceExpiry === null ? null : -sinceExpiry;

  if (daysRegistered !== null && daysRegistered <= 2) {
    return {
      type: 'welcome',
      reasonAr: `سجل حديثًا${daysRegistered >= 0 ? ` (من ${daysRegistered} يوم)` : ''}`,
      reasonEn: 'Fresh registration'
    };
  }

  if (!started) {
    return {
      type: 'not_started',
      reasonAr: daysRegistered !== null && daysRegistered > 0
        ? `سجل من ${daysRegistered} يوم ولم يبدأ خطته بعد`
        : 'سجل ولم يبدأ خطته بعد',
      reasonEn: 'Registered but never started the plan'
    };
  }

  const expiredByStatus = student.status === 'Expired';
  if (expiredByStatus || (daysToExpiry !== null && daysToExpiry <= 3)) {
    const detail = daysToExpiry === null
      ? 'انتهى'
      : daysToExpiry < 0
        ? `خلص من ${Math.abs(daysToExpiry)} يوم`
        : `باقي ${daysToExpiry} يوم`;
    return {
      type: 'follow_up',
      reasonAr: `الاشتراك ${detail} — متابعة/تجديد`,
      reasonEn: `Subscription ${detail} — renewal follow-up`
    };
  }

  if (daysActive === null || daysActive >= 7) {
    return {
      type: 'follow_up',
      reasonAr: daysActive === null ? 'ملحوظ إن مافيش نشاط مسجّل' : `مافيش نشاط من ${daysActive} يوم`,
      reasonEn: daysActive === null ? 'No recorded activity' : `No activity for ${daysActive} days`
    };
  }

  return {
    type: 'follow_up',
    reasonAr: `نشط آخر مرة من ${daysActive} يوم — متابعة عامة`,
    reasonEn: `Active ${daysActive} days ago — general check-in`
  };
};

/**
 * اقتراح رسالة ولي الأمر — نفس منطق الطالب بترتيب مظبوط لولي الأمر:
 * 1. حساب جديد (≤ يومين)          → ترحيب لولي الأمر
 * 2. ما بدأش خطته                → تحذير
 * 3. الاشتراك خلص/≤3 أيام        → تجديد
 * 4. آخر نشاط ≥7 أيام/مافيش      → تحذير
 * 5. الباقة مش «بطل»              → عرض الباقات
 * 6. الباقي                       → متابعة وتقرير
 */
export const suggestParentMessageType = (
  student: StudentMessageSnapshot,
  now: Date = new Date()
): MessageSuggestion => {
  const daysRegistered = daysBetween(student.registrationDate, now);
  const started = !!(
    student.generatedPlan ||
    (student.studyPlans && student.studyPlans.length > 0) ||
    (student.subjects && student.subjects.length > 0) ||
    student.lastActivity
  );
  const daysActive = daysBetween(student.lastActivity, now);
  const sinceExpiry = daysBetween(student.subscriptionExpiryDate, now);
  const daysToExpiry = sinceExpiry === null ? null : -sinceExpiry;
  const expiredByStatus = student.status === 'Expired';

  if (daysRegistered !== null && daysRegistered <= 2) {
    return {
      type: 'parent_welcome',
      reasonAr: `حساب جديد${daysRegistered >= 0 ? ` (من ${daysRegistered} يوم)` : ''} — ترحيب لولي الأمر`,
      reasonEn: 'Fresh parent account'
    };
  }
  if (!started) {
    return {
      type: 'parent_warning',
      reasonAr: 'سجل ولم يبدأ خطته — تنبيه لولي الأمر',
      reasonEn: 'Never started — warn the guardian'
    };
  }
  if (expiredByStatus || (daysToExpiry !== null && daysToExpiry <= 3)) {
    const detail = daysToExpiry === null
      ? 'انتهى'
      : daysToExpiry < 0
        ? `خلص من ${Math.abs(daysToExpiry)} يوم`
        : `باقي ${daysToExpiry} يوم`;
    return {
      type: 'parent_renewal',
      reasonAr: `الاشتراك ${detail} — تجديد`,
      reasonEn: `Subscription ${detail} — renewal`
    };
  }
  if (daysActive === null || daysActive >= 7) {
    return {
      type: 'parent_warning',
      reasonAr: daysActive === null
        ? 'مافيش نشاط مسجّل — تنبيه لولي الأمر'
        : `مافيش نشاط من ${daysActive} يوم — تنبيه لولي الأمر`,
      reasonEn: 'No recent activity — warn the guardian'
    };
  }
  if (student.subscriptionPlan !== 'Elite') {
    return {
      type: 'parent_plans',
      reasonAr: `الحساب في باقة «${student.subscriptionPlan || 'مجانية'}» — عرض باقة «بطل»`,
      reasonEn: 'Non-Elite plan — offer Batal'
    };
  }
  return {
    type: 'parent_follow_up',
    reasonAr: `نشط آخر مرة من ${daysActive} يوم — تقرير لولي الأمر`,
    reasonEn: `Active ${daysActive} days ago — guardian report`
  };
};

/* ------------------------------------------------------------------ */
/*  سياق الرسالة: الاسم والجنس والمستوى                                */
/* ------------------------------------------------------------------ */

export interface MessageContext {
  name: string;
  gender: MessageGender;
  stageAr?: string;
  subjectsCount?: number;
  planProgressPercent?: number | null;
  strongSubject?: string;
  streakDays?: number;
  lastActivityDays?: number | null;
  /** أيام متبقية للاشتراك (سالب = خلص) — لرسائل تجديد ولي الأمر */
  subscriptionDaysLeft?: number | null;
}

export const messageContextFrom = (
  student: StudentMessageSnapshot,
  gender: MessageGender,
  now: Date = new Date()
): MessageContext => {
  const mastery = student.performanceReport?.subjectMastery || [];
  const best = mastery.length
    ? [...mastery].sort((a, b) => (b.score || 0) - (a.score || 0))[0]
    : undefined;
  const streak = student.performanceReport?.studyStreakDays || 0;
  return {
    name: (student.fullNameAr || student.fullName || '').trim(),
    gender,
    stageAr: student.academicYearAr || undefined,
    subjectsCount:
      Array.isArray(student.subjects) && student.subjects.length > 0
        ? student.subjects.length
        : undefined,
    planProgressPercent:
      typeof student.overallProgress === 'number' && Number.isFinite(student.overallProgress)
        ? student.overallProgress
        : null,
    strongSubject: best && best.score >= 70 ? best.subject : undefined,
    streakDays: streak >= 3 ? streak : undefined,
    lastActivityDays: daysBetween(student.lastActivity, now),
    subscriptionDaysLeft: (() => {
      const since = daysBetween(student.subscriptionExpiryDate, now);
      return since === null ? null : -since;
    })()
  };
};

/* ------------------------------------------------------------------ */
/*  النصوص: عامية مصرية × مذكر/مؤنث ×4 نصوص لكل نوع                  */
/* ------------------------------------------------------------------ */

export interface MessageVariant {
  id: number;
  build: (ctx: MessageContext) => string;
}

const she = (ctx: MessageContext): boolean => ctx.gender === 'female';
const nm = (ctx: MessageContext): string => ctx.name || 'بك';

/** سطر المستوى — اللي موجود بس من بيانات الطالب، وبيترجع '' لو مافيش */
const levelLine = (ctx: MessageContext): string => {
  const bits: string[] = [];
  if (ctx.stageAr) bits.push(`${she(ctx) ? 'إنتِ' : 'إنت'} في ${ctx.stageAr}`);
  const facts: string[] = [];
  if (ctx.subjectsCount) facts.push(`خطتك فيها ${ctx.subjectsCount} مواد`);
  if (ctx.planProgressPercent != null && ctx.planProgressPercent > 0) {
    facts.push(`وعملت ${Math.round(ctx.planProgressPercent)}% منها لحد دلوقتي`);
  }
  if (facts.length) bits.push(facts.join(' '));
  if (ctx.strongSubject) bits.push(`${ctx.strongSubject} كمان من أقوى موادك`);
  if (ctx.streakDays) bits.push(`ومذاكر ${ctx.streakDays} أيام وراك بعض — كمّل كده`);
  return bits.join('، ');
};

/** سطر المستوى مع بدائل لو مافيش بيانات — كل رسالة لازم تتكلم عن مستواه */
const levelOr = (ctx: MessageContext, fallback: string): string =>
  levelLine(ctx) || fallback;

/** آخر نشاط بصيغة المخاطَب */
const lastSeen = (ctx: MessageContext): string => {
  if (ctx.lastActivityDays == null) return 'مافيش نشاط جديد مسجّل';
  if (ctx.lastActivityDays <= 1) return 'آخر مرة من إمبارح';
  return she(ctx)
    ? `من ${ctx.lastActivityDays} يوم ما شوفناكيش`
    : `من ${ctx.lastActivityDays} يوم ما شوفناكش`;
};

const FOOT = '— فريق SSP';

/* ---- مساعدين رسائل ولي الأمر: «حضرتك» للولي + الطالب بالغائب ---- */

/** «ابنك سامح» / «بنتك سارة» — جنس الطالب بس؛ ولي الأمر يتخاطب بـ«حضرتك» (محايد) */
const kid = (ctx: MessageContext): string =>
  ctx.name ? `${she(ctx) ? 'بنتك' : 'ابنك'} ${ctx.name}` : she(ctx) ? 'بنتك' : 'ابنك';

/** وقائع المستوى بصيغة الغائب عن الطفل — نفس مصادر levelLine بالحرف */
const levelLineForParent = (ctx: MessageContext): string => {
  const parts: string[] = [];
  if (ctx.stageAr) parts.push(`${kid(ctx)} في ${ctx.stageAr}`);
  const facts: string[] = [];
  if (ctx.subjectsCount) facts.push(`خطته فيها ${ctx.subjectsCount} مواد`);
  if (ctx.planProgressPercent != null && ctx.planProgressPercent > 0) {
    const pct = Math.round(ctx.planProgressPercent);
    facts.push(she(ctx) ? `وعملت ${pct}% منها لحد دلوقتي` : `وعمل ${pct}% منها لحد دلوقتي`);
  }
  if (facts.length) parts.push(ctx.stageAr ? facts.join(' ') : `${kid(ctx)} ${facts.join(' ')}`);
  if (ctx.strongSubject) {
    parts.push(`و${ctx.strongSubject} كمان من أقوى مواد${she(ctx) ? 'ها' : 'ه'}`);
  }
  if (ctx.streakDays) {
    parts.push(
      she(ctx)
        ? `وذاكرت ${ctx.streakDays} أيام وراك بعض — كمّلي كده`
        : `ومذاكر ${ctx.streakDays} أيام وراك بعض — كمّل كده`
    );
  }
  return parts.join('، ');
};

const levelOrParent = (ctx: MessageContext, fallback: string): string =>
  levelLineForParent(ctx) || fallback;

/** وصف آخر نشاط بصيغة الغائب (لرسائل التحذير) */
const stoppedLine = (ctx: MessageContext): string => {
  if (ctx.lastActivityDays == null) return 'مافيش نشاط مسجّل لحد دلوقتي';
  if (ctx.lastActivityDays <= 1) return 'آخر نشاط من إمبارح';
  return `${ctx.lastActivityDays} يوم مافيش نشاط جديد`;
};

/** باقي الاشتراك بصيغة جملة (لتجديد ولي الأمر) */
const expiryPhrase = (ctx: MessageContext, fallback: string): string => {
  const d = ctx.subscriptionDaysLeft;
  if (d == null) return fallback;
  if (d <= 0) return `خلص من ${Math.abs(d)} يوم`;
  return `باقي ${d} يوم`;
};

export const MESSAGE_VARIANTS: Record<MessageTemplateType, MessageVariant[]> = {
  welcome: [
    {
      id: 0,
      build: ctx => [
        `أهلاً ${nm(ctx)} 👋`,
        'أهلاً بك في SSP! خطتك وموادك جاهزة — ابدأ بأول درس النهارده وهتلاقي كل حاجة مرتبة قدامك.',
        levelOr(ctx, 'أول خطوة بس هي اللي بتفرق'),
        she(ctx)
          ? 'لو احتجتِ أي مساعدة وإنتِ بتبدأ، إحنا هنا.'
          : 'لو احتجت أي مساعدة وأنت بتبدأ، إحنا هنا.',
        FOOT
      ].filter(Boolean).join('\n\n')
    },
    {
      id: 1,
      build: ctx => [
        `${nm(ctx)} 👋 مرحباً بك في SSP!`,
        levelOr(ctx, 'كل حاجة هنا مترتبة ومجهزة ليك'),
        'يلا نبدأ: اختار أول درس وشوف بنفسك الموضوع سهل قد إيه — هتاخد منك دقايق.',
        'أي سؤال، اسألنا في أي وقت.',
        FOOT
      ].filter(Boolean).join('\n\n')
    },
    {
      id: 2,
      build: ctx => [
        `${nm(ctx)} 👋 إحنا مبسوطين إنك معانا في SSP.`,
        levelOr(ctx, 'أول خطوة بس هي الأصعب'),
        she(ctx)
          ? 'خدي نص ساعة النهارده وابدئي بأول حاجة قدامك — هتلاقي نفسك مخلصة أسرع مما تتخيلي.'
          : 'خد نص ساعة النهارده وابدأ بأول حاجة قدامك — هتلاقي نفسك مخلص أسرع مما تتخيل.',
        FOOT
      ].filter(Boolean).join('\n\n')
    },
    {
      id: 3,
      build: ctx => [
        `${nm(ctx)} 👋 أخيراً وصلت SSP!`,
        levelOr(ctx, 'كل حاجة مترتبة قدامك'),
        she(ctx)
          ? 'ابدئي بأول درس دلوقتي، ولو احتجتِ أي حاجة إحنا معاكي خطوة بخطوة.'
          : 'ابدأ بأول درس دلوقتي، ولو احتجت أي حاجة إحنا معاك خطوة بخطوة.',
        FOOT
      ].filter(Boolean).join('\n\n')
    }
  ],
  follow_up: [
    {
      id: 0,
      build: ctx => [
        `${nm(ctx)} 👋 ${she(ctx) ? 'عاملة إيه؟' : 'عامل إيه؟'}`,
        lastSeen(ctx) + ' — ' + (she(ctx) ? 'خطتك مستنياكي' : 'خطتك مستنياك'),
        she(ctx)
          ? 'خدي نص ساعة النهارده وكمّلي من حيث ما وقفتِ.'
          : 'خد نص ساعة النهارده وكمّل من حيث ما وقفت.',
        levelOr(ctx, 'أي يوم تأخير بيفصل بينك وبين تقدمك'),
        she(ctx)
          ? 'لو واجهتكِ مشكلة في التطبيق، ردّي على الرسالة دي وإحنا معاكي.'
          : 'لو واجهتك مشكلة في التطبيق، رد على الرسالة دي وإحنا معاك.',
        FOOT
      ].filter(Boolean).join('\n\n')
    },
    {
      id: 1,
      build: ctx => [
        `${nm(ctx)} 👋 ${she(ctx) ? 'إنتِ غايبة عننا من زمان!' : 'إنت غايب عننا من زمان!'}`,
        levelOr(ctx, 'خطتك لسه مستنياك'),
        she(ctx)
          ? 'تعالي كمّلي — المواد مرتبة وهتلاقي الموضوع أسهل مما تتخيلي.'
          : 'تعالى كمّل — المواد مرتبة وهتلاقي الموضوع أسهل مما تتخيل.',
        FOOT
      ].filter(Boolean).join('\n\n')
    },
    {
      id: 2,
      build: ctx => [
        `${nm(ctx)} 👋 تذكير صغير مننا:`,
        ctx.streakDays
          ? `${she(ctx) ? 'إنتِ ماشية' : 'إنت ماشي'} ${ctx.streakDays} أيام وراك بعض — سيبك كده!`
          : lastSeen(ctx),
        levelOr(ctx, 'خطتك معمولة عشان تمشي بيها يوميًا'),
        she(ctx)
          ? 'ارجعي للخطة النهارده بنص ساعة — الفرق بيتجمع يوم ورا يوم.'
          : 'ارجع للخطة النهارده بنص ساعة — الفرق بيتجمع يوم ورا يوم.',
        FOOT
      ].filter(Boolean).join('\n\n')
    },
    {
      id: 3,
      build: ctx => [
        `${nm(ctx)} 👋 ${she(ctx) ? 'محتاجة ترجعي' : 'محتاج ترجع'} للخطة!`,
        lastSeen(ctx),
        levelOr(ctx, 'كل يوم بيعدّي من غير تقدم بيفرق في الآخر'),
        she(ctx)
          ? 'افتحي SSP دلوقتي وكمّلي من حيث ما وقفتِ.'
          : 'افتح SSP دلوقتي وكمّل من حيث ما وقفت.',
        FOOT
      ].filter(Boolean).join('\n\n')
    }
  ],
  not_started: [
    {
      id: 0,
      build: ctx => [
        `${nm(ctx)} 👋 سجلت في SSP بس لسه ما بدأت خطتكش — وكل اللي محتاجه هو نص ساعة: راجع موادك وسيب الخطة ترتبلك يومك.`,
        levelOr(ctx, 'خطتك جاهزة ومترتبة قدامك'),
        she(ctx)
          ? 'ابدئي دلوقتي وهتلاقي أول درس بياخد منكِ دقايق بس.'
          : 'ابدأ دلوقتي وهتلاقي أول درس بياخد منك دقايق بس.',
        FOOT
      ].filter(Boolean).join('\n\n')
    },
    {
      id: 1,
      build: ctx => [
        `${nm(ctx)} 👋 ${
          ctx.lastActivityDays != null && ctx.lastActivityDays > 2
            ? `سجلت من ${ctx.lastActivityDays} يوم وما بدأتتش لسه`
            : 'سجلت وما بدأتتش لسه'
        } — يلا نكسر الحيرة.`,
        levelOr(ctx, 'كل اللي محتاجه أول درس واحد'),
        she(ctx)
          ? 'اختاري موادك وسيب الباقي علينا.'
          : 'اختار موادك وسيب الباقي علينا.',
        FOOT
      ].filter(Boolean).join('\n\n')
    },
    {
      id: 2,
      build: ctx => [
        `${nm(ctx)} 👋 ${she(ctx) ? 'ليه لسه ما بدأتِش؟' : 'ليه لسه ما بدأتتش؟'} الموضوع أسهل مما تتخيل.`,
        levelOr(ctx, 'خطتك جاهزة من أول ما سجلت'),
        she(ctx)
          ? 'افتحي الخطة واختاري أول درس — هتلاقي نفسك داخلة في الموضوع بسرعة.'
          : 'افتح الخطة واختار أول درس — هتلاقي نفسك داخل في الموضوع بسرعة.',
        FOOT
      ].filter(Boolean).join('\n\n')
    },
    {
      id: 3,
      build: ctx => [
        `${nm(ctx)} 👋 ${she(ctx) ? 'خطتك جاهزة ومستنياكي' : 'خطتك جاهزة ومستنياك'}!`,
        levelOr(ctx, 'موادك مرتبة وكل حاجة جاهزة'),
        she(ctx)
          ? 'خدي نص ساعة بس النهارده وابدئي بأول درس — وإحنا هنا لو احتجتِ أي حاجة.'
          : 'خد نص ساعة بس النهارده وابدأ بأول درس — وإحنا هنا لو احتجت أي حاجة.',
        FOOT
      ].filter(Boolean).join('\n\n')
    }
  ],
  /* ---- رسائل ولي الأمر: «حضر الطفل» بالغائب، والولي بـ«حضرتك» (محايد) ---- */
  parent_welcome: [
    {
      id: 0,
      build: ctx => [
        `حضرتك 👋 أهلاً بيك في SSP — حسابك مربوط بحساب ${kid(ctx)}.`,
        levelOrParent(ctx, 'كل حاجة جاهزة ويقدر يبدأ في أي وقت.'),
        'هنبعتلك تقرير أسبوعي تعرف بيه بيدرس إمتى وبيوصل فين، وأي وقت تحب تغيّر إعدادات الخطة كلّمنا.',
        FOOT
      ].filter(Boolean).join('\n\n')
    },
    {
      id: 1,
      build: ctx => [
        `أهلاً بيك في SSP يا فندم 👋 — ${kid(ctx)} ${she(ctx) ? 'سجلت' : 'سجل'} وخطته لسه مستنيا${she(ctx) ? 'ها' : 'ه'}.`,
        levelOrParent(ctx, 'كل حاجة مترتبة ويقدر يبدأ فورًا.'),
        'التقارير بتوصلك على إيميلك دورياً، وبنك الأسئلة لكل درس متاح على طول — مافيش حاجة مخبية عنك.',
        FOOT
      ].filter(Boolean).join('\n\n')
    },
    {
      id: 2,
      build: ctx => [
        `حضرتك 👋 دلوقتي تقدر تتابع ${kid(ctx)} من SSP: خطة أسبوعية مرتبة على قد وقته، وبنك أسئلة لكل درس.`,
        levelOrParent(ctx, 'المواد مترتبة ويقدر يبدأ من أول درس.'),
        'لو عايز نظبطلك التقارير على إيميلك أو نشرحلك النظام، رد على الرسالة دي وإحنا معاك.',
        FOOT
      ].filter(Boolean).join('\n\n')
    }
  ],
  parent_follow_up: [
    {
      id: 0,
      build: ctx => [
        `حضرتك 👋 تقرير سريع عن ${kid(ctx)}:`,
        levelOrParent(ctx, 'الخطة ماشية والمواد مترتبة.'),
        'التقرير الأسبوعي الكامل بيوصلك على إيميلك — ولو عايز تفاصيل يوم معين رد علينا.',
        FOOT
      ].filter(Boolean).join('\n\n')
    },
    {
      id: 1,
      build: ctx => [
        `حضرتك 👋 نبقي نقولك: ${kid(ctx)} — ${levelLineForParent(ctx) || 'الخطة ماشية تمام'}.`,
        'أي تغيير في الروتين أو المذاكرة كلّمنا — إحنا معاك خطوة بخطوة.',
        FOOT
      ].filter(Boolean).join('\n\n')
    },
    {
      id: 2,
      build: ctx => [
        `حضرتك 👋 ${kid(ctx)} ${she(ctx) ? 'ماشية' : 'ماشي'} على خطته${
          ctx.streakDays
            ? she(ctx)
              ? ` وذاكرت ${ctx.streakDays} أيام وراك بعض`
              : ` ومذاكر ${ctx.streakDays} أيام وراك بعض`
            : ''
        }.`,
        levelOrParent(ctx, 'كل حاجة تحت السيطرة والتقارير بتوصلك دورياً.'),
        'لو حبيت نراجع معاه أي درس أو نظبطله وقت أكتر، قولنا.',
        FOOT
      ].filter(Boolean).join('\n\n')
    }
  ],
  parent_warning: [
    {
      id: 0,
      build: ctx => [
        `حضرتك ⚠️ محتاجين نقولك: ${kid(ctx)} ${stoppedLine(ctx)}.`,
        levelOrParent(ctx, 'الخطة لسه مستنياه.'),
        'ادّيله النهارده وقت في اليوم يرجع فيه لأول درس — الفرق بيبان في أول أسبوع.',
        'لو عايز تعرف تفاصيل إيه اللي وقف، رد على الرسالة دي وإحنا نبعتهالك.',
        FOOT
      ].filter(Boolean).join('\n\n')
    },
    {
      id: 1,
      build: ctx => [
        `حضرتك ⚠️ تنبيه بخصوص ${kid(ctx)}: ${stoppedLine(ctx)} والخطة لسه مستنياه يكمّل.`,
        levelOrParent(ctx, 'المواد مرتبة ومستنياه.'),
        'كل يوم تأخير بيفصل بينه وبين تقدمه — تدخلك الصغير دلوقتي بيوفر أسابيع.',
        FOOT
      ].filter(Boolean).join('\n\n')
    },
    {
      id: 2,
      build: ctx => [
        `حضرتك، لاحظنا إن ${kid(ctx)} ${stoppedLine(ctx)}.`,
        levelOrParent(ctx, 'خطته جاهزة ومستنياه.'),
        'كلّمه النهارده وشجّعه يفتح أول درس — ولو احتجت أي مساعدة مننا إحنا هنا.',
        FOOT
      ].filter(Boolean).join('\n\n')
    }
  ],
  parent_plans: [
    {
      id: 0,
      build: ctx => [
        `حضرتك 🎁 تقدر تفتح أكتر مع ${kid(ctx)} بباقة «بطل»:`,
        'كل المواد وبنك الأسئلة كله مفتوح، ومحاكيات وامتحانات، وتقارير ولي الأمر الأسبوعية أدق.',
        levelOrParent(ctx, 'الحساب الحالي شغّال والباقة بتكمل الباقي.'),
        'شوف الباقات من التطبيق، أو رد على الرسالة دي ونساعدك تختار اللي يناسبك.',
        FOOT
      ].filter(Boolean).join('\n\n')
    },
    {
      id: 1,
      build: ctx => [
        `حضرتك 👋 عرض لحساب ${kid(ctx)} في SSP: باقة «بطل» — كل المواد والأسئلة والتقارير في مكان واحد.`,
        levelOrParent(ctx, 'خطته الحالية شغالة والباقي مفتوح في الباقة.'),
        'ابدأ من التطبيق في أي وقت والتحويل بياخد أقل من ساعة.',
        FOOT
      ].filter(Boolean).join('\n\n')
    },
    {
      id: 2,
      build: ctx => [
        `حضرتك، لو حابب تدي ${kid(ctx)} أقصى استفادة:`,
        'باقة «بطل» بتفتح بنك الأسئلة كله + المحاكاة + تقارير ولي الأمر الكاملة — من غير قيود.',
        levelOrParent(ctx, 'خطته الحالية شغالة والباقي على الباقة.'),
        'عندك سؤال عن الفرق بين الباقات؟ رد علينا وهنشرحلك بالتفصيل.',
        FOOT
      ].filter(Boolean).join('\n\n')
    }
  ],
  parent_renewal: [
    {
      id: 0,
      build: ctx => [
        `حضرتك ⏳ اشتراك ${kid(ctx)} في SSP ${expiryPhrase(ctx, 'قرب يخلص')}.`,
        levelOrParent(ctx, 'خطته لسه ماشية والعمر الباقي للاشتراك هو اللي هيقطعها.'),
        'التجديد بياخد دقيقة من التطبيق والخطة ما بتوقفش بعدها.',
        'لو حابب تجدّد أو عندك سؤال، رد على الرسالة دي وإحنا معاك.',
        FOOT
      ].filter(Boolean).join('\n\n')
    },
    {
      id: 1,
      build: ctx => [
        `حضرتك، ${expiryPhrase(ctx, 'الاشتراك قرب يخلص')} — عشان تقارير ${kid(ctx)} ما توقفش.`,
        levelOrParent(ctx, 'خطته لسه ماشية والأيام بتمشي.'),
        'جدّد من التطبيق في أي وقت، ولو عايز تغيّر الباقة كلّمنا الأول.',
        FOOT
      ].filter(Boolean).join('\n\n')
    },
    {
      id: 2,
      build: ctx => [
        `⏳ تجديد لحساب ${kid(ctx)}: ${expiryPhrase(ctx, 'الاشتراك قرب يخلص')}.`,
        levelOrParent(ctx, 'خطته مستنياه تكمل قبل ما الأيام تخلص.'),
        'بعد الانتهاء الأسئلة والتقارير بتقف — التجديد دلوقتي بيوصل نفس التقدم من غير فجوة.',
        'أي مشكلة في التجديد رد علينا وإحنا معاك.',
        FOOT
      ].filter(Boolean).join('\n\n')
    }
  ]
};

/** عدد النصوص المتاحة لنوع */
export const variantCount = (type: MessageTemplateType): number =>
  (MESSAGE_VARIANTS[type] || MESSAGE_VARIANTS.welcome).length;

/** بناء نص محدد (id خارج النطاق → أول نص) */
export const buildMessage = (
  type: MessageTemplateType,
  variantId: number,
  ctx: MessageContext
): string => {
  const pool = MESSAGE_VARIANTS[type] || MESSAGE_VARIANTS.welcome;
  const variant = pool[variantId] || pool[0];
  return variant.build(ctx);
};

/** اختيار id نص — بيتجنب النص الحالي لو اتحط (لزرار «رسالة تانية») */
export const pickVariantId = (type: MessageTemplateType, exclude?: number): number => {
  const count = variantCount(type);
  if (count <= 1) return 0;
  let id = Math.floor(Math.random() * count);
  if (exclude === undefined) return id;
  if (id !== exclude) return id;
  return (id + 1) % count; // احتياطي: نص تاني أكيد
};

/**
 * هل النص لسه منقول من القوالب؟ (فاضي أو مطابق لأي نص مولّد بنفس السياق)
 * — بيمنع مسح كلام الأدمن لو عدّل النص وغيّر النوع/الجنس.
 */
export const isGeneratedMessage = (current: string, ctx: MessageContext): boolean => {
  const text = current.trim();
  if (!text) return true;
  return (Object.keys(MESSAGE_VARIANTS) as MessageTemplateType[]).some(type =>
    MESSAGE_VARIANTS[type].some(v => v.build(ctx) === text)
  );
};
