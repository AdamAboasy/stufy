/**
 * مركز «أسبوعي» على شاشة النهاردة: تجميع كروت الأسبوع الخمسة
 * (تحدي، مراجعة، ملخص، تقدم، رفيق) في تابات بدل خمسة كروت ورا بعض.
 * المكتبة دي نقية: ترتيب التابات وإتاحتها والتاب الافتراضي وشارات
 * التنبيه وتنقّل الكيبورد، من غير ما تقرا درجات ولا حالة طالب.
 * إتاحة «ملخص» بتتحسم بره (قاعدة ولي الأمر في الشاشة المضيفة)
 * وبتوصل هنا كعلم بس، فالملخص ما بيظهرش لطالب تقاريره عند ولي أمره.
 * الإنذار المبكر بره المركز أصلًا: العاجل ما بيستخباش ورا تاب.
 */

export type TodayHubTab = 'challenge' | 'review' | 'digest' | 'progress' | 'buddy';

export const TODAY_HUB_TABS: readonly TodayHubTab[] = [
  'challenge',
  'review',
  'digest',
  'progress',
  'buddy'
];

export const todayHubTabLabel = (tab: TodayHubTab, isArabic: boolean): string => {
  switch (tab) {
    case 'challenge':
      return isArabic ? 'تحدي' : 'Challenge';
    case 'review':
      return isArabic ? 'مراجعة' : 'Review';
    case 'digest':
      return isArabic ? 'ملخص' : 'Summary';
    case 'progress':
      return isArabic ? 'تقدم' : 'Progress';
    case 'buddy':
      return isArabic ? 'رفيق' : 'Buddy';
  }
};

export interface TodayHubAvailability {
  hasPlan: boolean;
  /** ملخص الأسبوع ظاهر للطالب نفسه؟ بيتحسم بقاعدة ولي الأمر بره */
  digestAvailable: boolean;
}

/**
 * التابات الظاهرة بالترتيب الثابت. من غير خطة التابات هي نفس الكروت
 * اللي كانت ظاهرة قبل التجميع بحالاتها الفاضية (تحدي ومراجعة ورفيق)،
 * والملخص وبطاقة التقدم ما بيخترعوش ظهور جديد. بخطة، الملخص بيظهر
 * بس لما يكون من حق الطالب، وباقي التابات موجودة دايمًا.
 */
export const todayHubTabs = ({ hasPlan, digestAvailable }: TodayHubAvailability): TodayHubTab[] => {
  if (!hasPlan) return ['challenge', 'review', 'buddy'];
  return TODAY_HUB_TABS.filter(tab => tab !== 'digest' || digestAvailable);
};

/** يوم الأسبوع من تاريخ ISO حقيقي (0=الأحد .. 6=السبت)، أو null لو بايظ */
export const todayHubWeekday = (today: string | null | undefined): number | null => {
  if (typeof today !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  // تاريخ مستحيل (31 فبراير) بيتلف ليوم تاني، فبنرفضه بدل ما نخترع يوم
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date.getUTCDay();
};

export interface TodayHubContext {
  today?: string | null;
  hasPlan: boolean;
  digestAvailable: boolean;
  /** الطالب خلّص جلسة النهاردة، فتشيك-إن الرفيق جاهز يتبعت */
  buddyCheckInReady?: boolean;
  /** تشيك-إن الرفيق النهاردة اتعلّم خلاص، فمفيش تنبيه يستاهل شارة */
  buddyCheckInDone?: boolean;
}

/**
 * التاب اللي المركز بيفتح عليه. الجمعة قفل الأسبوع والسبت فتح اللي
 * بعده، فمراجعة الأسبوع هي الطقس في اليومين دول. باقي الأسبوع التحدي
 * هو الشغل الجاري، ومن غير خطة التحدي بيشرح الحالة الفاضية الأول.
 * التاب الافتراضي لازم يكون من المتاح، وإلا أول تاب متاح.
 */
export const defaultTodayHubTab = (context: TodayHubContext): TodayHubTab => {
  const available = todayHubTabs(context);
  const weekday = todayHubWeekday(context.today);
  const preferred: TodayHubTab =
    context.hasPlan && (weekday === 5 || weekday === 6) ? 'review' : 'challenge';
  return available.includes(preferred) ? preferred : (available[0] ?? 'challenge');
};

/**
 * التاب المعروض فعلًا: اختيار الطالب بيكسب طول ما تابه لسه متاح
 * (تغيّر الباقة ممكن يشيل الملخص)، ومن غير اختيار الافتراضي بيحكم.
 */
export const resolveTodayHubTab = (
  choice: TodayHubTab | null | undefined,
  context: TodayHubContext
): TodayHubTab => {
  const available = todayHubTabs(context);
  if (choice && available.includes(choice)) return choice;
  return defaultTodayHubTab(context);
};

export type TodayHubBadgeKind = 'ritual' | 'closing' | 'ready';

export const todayHubBadgeLabel = (kind: TodayHubBadgeKind, isArabic: boolean): string => {
  switch (kind) {
    case 'ritual':
      return isArabic ? 'طقس النهاردة' : 'Today is the day';
    case 'closing':
      return isArabic ? 'التحدي بيخلص' : 'Challenge is closing';
    case 'ready':
      return isArabic ? 'تشيك-إن جاهز' : 'Check-in ready';
  }
};

/**
 * شارات التنبيه على التابات: مراجعة الأسبوع في يوم طقسها (جمعة وسبت)،
 * والتحدي وهو بيقفل (خميس وجمعة، والأسبوع السبت للجمعة)، والرفيق لما
 * تشيك-إن النهاردة جاهز ولسه ما اتعلّمش: أول ما يتعلم الشارة بتتشال،
 * ولو اتشال التعليم بترجع طول ما جلسة النهاردة مخلّصة. الشارة تنبيه
 * بس، مش رقم ولا درجة، وبتظهر على تابات متاحة بس. من غير خطة مفيش
 * شارات: مفيش حاجة مستعجلة.
 */
export const todayHubBadges = (
  context: TodayHubContext
): Partial<Record<TodayHubTab, TodayHubBadgeKind>> => {
  if (!context.hasPlan) return {};
  const available = todayHubTabs(context);
  const weekday = todayHubWeekday(context.today);
  const badges: Partial<Record<TodayHubTab, TodayHubBadgeKind>> = {};
  if ((weekday === 5 || weekday === 6) && available.includes('review')) {
    badges.review = 'ritual';
  }
  if ((weekday === 4 || weekday === 5) && available.includes('challenge')) {
    badges.challenge = 'closing';
  }
  if (context.buddyCheckInReady && !context.buddyCheckInDone && available.includes('buddy')) {
    badges.buddy = 'ready';
  }
  return badges;
};

/**
 * تنقّل الكيبورد في شريط التابات: الأسهم بتلف وبتتبع اتجاه الصفحة
 * (في العربي الشمال هو اللي جاي)، وHome/End لأول وآخر تاب.
 * بيرجع رقم التاب الجديد أو null لو المفتاح مش مفتاح تنقّل.
 */
export const nextTodayHubTabIndex = (input: {
  currentIndex: number;
  key: string;
  count: number;
  rtl: boolean;
}): number | null => {
  const { currentIndex, key, count, rtl } = input;
  if (!Number.isInteger(count) || count <= 0) return null;
  if (!Number.isInteger(currentIndex) || currentIndex < 0 || currentIndex >= count) return null;
  const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
  const backward = rtl ? 'ArrowRight' : 'ArrowLeft';
  if (key === forward) return (currentIndex + 1) % count;
  if (key === backward) return (currentIndex - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
};
