/**
 * منطق التذكير اليومي — خالص (بدون React وبدون شبكة) عشان يتختبر لوحده.
 *
 * القاعدة اللي الكود كله مبني عليها: **تذكير واحد في اليوم، مش أكتر**.
 * - مفيش تذكير لكل مادة، ولا محاولة تانية لو الإرسال فشل، ولا قضاء لما الجهاز كان مقفول.
 * - لو الوقت عدّى والنافذة اتقفلت، اليوم بيتسجّل «فات» ومفيش إرسال متأخر.
 */

export interface ReminderSettings {
  enabled: boolean;
  /** الساعة المحلية بصيغة HH:MM (24 ساعة) */
  time: string;
  /** أيام الراحة 0=الأحد .. 6=السبت (زي StudyProfile.daysOff) */
  restDays: number[];
  /** آخر يوم اتبعت فيه تذكير (YYYY-MM-DD) — بيمنع التكرار لو السيرفر اشتغل مرتين */
  lastSentOn?: string;
  /** منطقة الطالب الزمنية وقت التفعيل — السيرفر بيحسب ساعته المحلية بيها */
  timeZone?: string;
}

/** النافذة اللي بعدها التذكير يعتبر فات ومش بيتبعت متأخر */
export const REMINDER_WINDOW_MINUTES = 180;

export const DEFAULT_REMINDER: ReminderSettings = {
  enabled: false,
  time: '19:00',
  restDays: []
};

export const isValidReminderTime = (time: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(time);

const minutesOf = (time: string): number => {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
};

export const isoDate = (d: Date): string =>
  `${d.getFullYear()}-${`${d.getMonth() + 1}`.padStart(2, '0')}-${`${d.getDate()}`.padStart(2, '0')}`;

export type ReminderReason =
  | 'ok'
  | 'off'
  | 'rest-day'
  | 'no-session'
  | 'already-sent'
  | 'too-early'
  | 'missed-window';

export interface ReminderDecision {
  send: boolean;
  reason: ReminderReason;
}

/**
 * هل نبعت التذكير دلوقتي؟
 * كل الأسباب بترجّع send:false، ومفيش حالة بتبعت أكتر من مرة في نفس اليوم.
 */
export const decideReminder = (params: {
  settings: ReminderSettings;
  now: Date;
  /** هل النهاردة فيه جلسة في خطة الطالب؟ */
  hasSession: boolean;
}): ReminderDecision => {
  const { settings, now, hasSession } = params;
  // ساعة بايظة أو إعدادات قديمة ناقصة: مفيش إرسال على تخمين
  if (!settings || !settings.enabled) return { send: false, reason: 'off' };
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) return { send: false, reason: 'off' };
  if (!isValidReminderTime(settings.time)) return { send: false, reason: 'off' };
  const restDays = Array.isArray(settings.restDays) ? settings.restDays : [];
  if (restDays.includes(now.getDay())) return { send: false, reason: 'rest-day' };
  if (settings.lastSentOn === isoDate(now)) return { send: false, reason: 'already-sent' };
  if (!hasSession) return { send: false, reason: 'no-session' };

  const minutesNow = now.getHours() * 60 + now.getMinutes();
  const target = minutesOf(settings.time);
  if (minutesNow < target) return { send: false, reason: 'too-early' };
  if (minutesNow - target > REMINDER_WINDOW_MINUTES) return { send: false, reason: 'missed-window' };
  return { send: true, reason: 'ok' };
};

/** جملة واحدة في الإشعار: كلام جلسة النهاردة */
export const reminderBody = (sessionTitle: string, isArabic: boolean): string => {
  const title = typeof sessionTitle === 'string' ? sessionTitle.trim().slice(0, 120) : '';
  if (!title) return isArabic ? 'جلسة النهاردة مستنياك' : "Today's session is waiting";
  return isArabic ? `النهاردة: ${title}` : `Today: ${title}`;
};

export const reminderTitle = (isArabic: boolean): string =>
  isArabic ? 'وقت المذاكرة' : 'Study time';

/** أقرب تذكير جاي — بيتعرض في الإعدادات عشان الطالب يشوف النتيجة قبل ما يحصل */
export const nextReminderAt = (settings: ReminderSettings, now: Date): Date | null => {
  if (!settings || !settings.enabled || !isValidReminderTime(settings.time)) return null;
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) return null;
  const restDays = Array.isArray(settings.restDays) ? settings.restDays : [];
  const target = minutesOf(settings.time);
  for (let add = 0; add < 8; add++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + add);
    if (restDays.includes(day.getDay())) continue;
    // تذكير النهاردة اتبعت خلاص: المعاينة ما توعدش بواحد تاني النهاردة
    if (settings.lastSentOn === isoDate(day)) continue;
    const candidate = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(target / 60), target % 60);
    // لحظة التذكير بالظبط لسه «النهاردة»: القرار بيبعت فيها، فالمعاينة ما توعدش ببكرة
    if (candidate.getTime() >= now.getTime()) return candidate;
  }
  return null;
};
