/**
 * قوالب رسائل الأدمن للطالب — **عامية مصرية**، بأكتر من نص لكل نوع
 * (زرار «رسالة تانية» بيولّد نص مختلف)، بتخاطب مذكر/مؤنث صح، وبتتكلم
 * عن مستوى الطالب الفعلي (المرحلة، نسبة الخطة، أقوى مادة، ستريك المذاكرة)
 * من البيانات اللي الأدمن أصلاً شايفها في الملف — من غير أي AI ولا قراءة
 * إضافية.
 *
 * القالب نقطة بداية: الأدمن بيعدّله قبل الإرسال زي ما هو عايز.
 */

export type MessageTemplateType = 'welcome' | 'follow_up' | 'not_started';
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

export const typeLabel = (type: MessageTemplateType, isArabic: boolean): string => {
  const found = MESSAGE_TYPE_OPTIONS.find(t => t.type === type) || MESSAGE_TYPE_OPTIONS[0];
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
}

export const messageContextFrom = (
  student: StudentMessageSnapshot,
  gender: MessageGender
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
    lastActivityDays: daysBetween(student.lastActivity, new Date())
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
