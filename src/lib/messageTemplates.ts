/**
 * قوالب رسائل الأدمن للطالب + اقتراح أحسن رسالة حسب حالة الطالب.
 *
 * القالب مجرد **نقطة بداية**: الأدمن بيعدّله قبل الإرسال زي ما هو عايز.
 * الاقتراح بيتحسب من بيانات الملف اللي الأدمن أصلاً شايفها (تاريخ التسجيل،
 * هل بدأ خطته، آخر نشاط، تاريخ الانتهاء) — من غير أي قراءة إضافية.
 */

export type MessageTemplateType = 'welcome' | 'follow_up' | 'not_started';

export interface MessageTemplate {
  type: MessageTemplateType;
  labelAr: string;
  labelEn: string;
  /** نص القالب — بيتعمله replace لـ{name} */
  build: (studentName: string) => string;
}

const nameOr = (studentName: string, fallback: string): string =>
  studentName.trim() || fallback;

export const MESSAGE_TEMPLATES: MessageTemplate[] = [
  {
    type: 'welcome',
    labelAr: 'ترحيب',
    labelEn: 'Welcome',
    build: name => [
      `أهلاً ${nameOr(name, 'بك')} 👋`,
      'أهلاً بك في SSP! خطتك وموادك جاهزة — ابدأ بأول درس النهارده وهتلاقي كل حاجة مرتبة قدامك.',
      'لو احتجت أي مساعدة وأنت بتبدأ، احنا هنا.',
      '— فريق SSP'
    ].join('\n\n')
  },
  {
    type: 'follow_up',
    labelAr: 'متابعة',
    labelEn: 'Follow-up',
    build: name => [
      `أهلاً ${nameOr(name, 'بك')} 👋`,
      'بسناك في SSP — خطتك مستنياك، ومافيش يوم بيعدّي من غير ما تضيف. خصص نص ساعة النهارده وكمّل من حيث ما وقفت.',
      'لو واجهتك مشكلة في التطبيق، رد على الرسالة دي وهنرد عليك.',
      '— فريق SSP'
    ].join('\n\n')
  },
  {
    type: 'not_started',
    labelAr: 'ليه لسه مبدأتش؟',
    labelEn: 'Not started yet',
    build: name => [
      `أهلاً ${nameOr(name, 'بك')} 👋`,
      'سجلت في SSP بس لسه ما بدأت خطتكش — وكل اللي محتاجه هو نص ساعة: راجع موادك وسيب الخطة ترتبلك يومك.',
      'ابدأ دلوقتي وهتلاقي أول درس بياخد منك دقايق بس.',
      '— فريق SSP'
    ].join('\n\n')
  }
];

export const templateFor = (type: MessageTemplateType): MessageTemplate =>
  MESSAGE_TEMPLATES.find(t => t.type === type) || MESSAGE_TEMPLATES[0];

/** الحقول اللي الاقتراح محتاجها من ملف الطالب (مختصرة عشان تتجرب بسهولة) */
export interface StudentMessageSnapshot {
  registrationDate?: string;
  subscriptionExpiryDate?: string;
  lastActivity?: string;
  status?: string;
  generatedPlan?: unknown;
  studyPlans?: unknown[];
  subjects?: unknown[];
}

export interface MessageSuggestion {
  type: MessageTemplateType;
  reasonAr: string;
  reasonEn: string;
}

const DAY_MS = 86_400_000;

/** فرق الأيام من تاريخ ISO لحد دلوقتي (سالب = التاريخ قادم)؛ تاريخ غلط → null */
const daysSince = (iso: string | undefined, now: Date): number | null => {
  if (!iso) return null;
  const time = new Date(iso).getTime();
  if (!Number.isFinite(time)) return null;
  return Math.floor((now.getTime() - time) / DAY_MS);
};

/**
 * اقتراح أحسن رسالة لهذا الطالب — أول قاعدة منطبقه بتكسب:
 * 1. مسجل ≤ يومين                     → ترحيب
 * 2. لسه ما بدأش خطته                 → «ليه لسه مبدأتش؟»
 * 3. الاشتراك خلص / باقي ≤ 3 أيام     → متابعة (تجديد)
 * 4. آخر نشاط ≥ 7 أيام أو مافيش نشاط  → متابعة (نفتكره)
 * 5. الباقي                            → متابعة عامة
 */
export const suggestMessageType = (
  student: StudentMessageSnapshot,
  now: Date = new Date()
): MessageSuggestion => {
  const daysRegistered = daysSince(student.registrationDate, now);
  const started = !!(
    student.generatedPlan ||
    (student.studyPlans && student.studyPlans.length > 0) ||
    (student.subjects && student.subjects.length > 0) ||
    student.lastActivity
  );
  const daysActive = daysSince(student.lastActivity, now);
  const sinceExpiry = daysSince(student.subscriptionExpiryDate, now);
  const daysToExpiry = sinceExpiry === null ? null : -sinceExpiry;

  // 1) جديد
  if (daysRegistered !== null && daysRegistered <= 2) {
    return {
      type: 'welcome',
      reasonAr: `سجل حديثًا${daysRegistered >= 0 ? ` (من ${daysRegistered} يوم)` : ''}`,
      reasonEn: 'Fresh registration'
    };
  }

  // 2) مسجل وما بدأش
  if (!started) {
    return {
      type: 'not_started',
      reasonAr: daysRegistered !== null && daysRegistered > 0
        ? `سجل من ${daysRegistered} يوم ولم يبدأ خطته بعد`
        : 'سجل ولم يبدأ خطته بعد',
      reasonEn: 'Registered but never started the plan'
    };
  }

  // 3) الاشتراك خلص أو هخلص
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

  // 4) نشاطه وقف
  if (daysActive === null || daysActive >= 7) {
    const detail = daysActive === null
      ? 'ملحوظ إن مافيش نشاط مسجّل'
      : `مافيش نشاط من ${daysActive} يوم`;
    return {
      type: 'follow_up',
      reasonAr: detail,
      reasonEn: daysActive === null ? 'No recorded activity' : `No activity for ${daysActive} days`
    };
  }

  // 5) لاعب نشط
  return {
    type: 'follow_up',
    reasonAr: `نشط آخر مرة من ${daysActive} يوم — متابعة عامة`,
    reasonEn: `Active ${daysActive} days ago — general check-in`
  };
};
