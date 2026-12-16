/**
 * حضور الطالب: إيه الشاشة اللي فاتحها دلوقتي، ومن إمتى.
 * ============================================================
 * تطبيق الطالب بيكتب نبضة صغيرة (`presence`) في ملفه كل ما يتنقل بين قسم،
 * ولوحة الأدمن (وضع المعاينة) بتقراها عشان تعرف الطالب بيعمل إيه دلوقتي.
 * الدوال هنا نقية (بلا Firebase ولا DOM) عشان تتختبر لوحدها.
 */
import type { StudentPresence } from '../types';

/** بعد المدة دي بنعتبر إن الطالب مش فاتح التطبيق، ومبنخمّنش إنه بيعمل إيه. */
export const PRESENCE_FRESH_MINUTES = 15;

export const minutesOfDay = (hhmm: string | undefined | null): number | null => {
  if (!hhmm) return null;
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
};

/** عمر النبضة بالدقايق، أو null لو الوقت مش مقروء. */
export const presenceAgeMinutes = (presence: StudentPresence | null | undefined, nowMs: number): number | null => {
  if (!presence?.at) return null;
  const at = new Date(presence.at).getTime();
  if (Number.isNaN(at)) return null;
  const diff = Math.floor((nowMs - at) / 60000);
  return diff < 0 ? 0 : diff;
};

export const isPresenceFresh = (presence: StudentPresence | null | undefined, nowMs: number): boolean => {
  const age = presenceAgeMinutes(presence, nowMs);
  return age !== null && age < PRESENCE_FRESH_MINUTES;
};

/** جملة قصيرة: «بيمتحن»، «بيتصفح المنهج»... */
export const presenceLabel = (presence: StudentPresence | null | undefined, isArabic: boolean): string => {
  const screen = presence?.screen;
  const map: Record<string, { ar: string; en: string }> = {
    home: { ar: 'في الرئيسية (بيشوف يومه)', en: 'On Home (viewing today)' },
    plan: { ar: 'بيراجع خطته', en: 'On the study plan' },
    curriculum: { ar: 'جوه المنهج (بيدرس درس)', en: 'In the curriculum (a lesson)' },
    questions: { ar: 'بيحل أسئلة', en: 'Answering questions' },
    exam: { ar: 'جوه امتحان', en: 'Taking an exam' },
    settings: { ar: 'في إعداداته', en: 'In settings' },
    devices: { ar: 'بيشوف الأجهزة والاشتراك', en: 'On devices & plan' }
  };
  const entry = screen ? map[screen] : undefined;
  if (!entry) return isArabic ? 'مش معروف' : 'Unknown';
  return isArabic ? entry.ar : entry.en;
};

/** الفتحة المجدولة اللي شغالة دلوقتي (لو فيه). */
export interface ScheduledSlot {
  id: string;
  title: string;
  titleAr: string;
  subject: string;
  scheduledTime: string;
  durationMinutes: number;
  isCompleted: boolean;
}

export const currentSlot = <T extends ScheduledSlot>(slots: T[], nowMinutes: number): T | null =>
  slots.find(slot => {
    const start = minutesOfDay(slot.scheduledTime);
    if (start === null) return false;
    return nowMinutes >= start && nowMinutes < start + (slot.durationMinutes || 0);
  }) ?? null;

export const nextSlot = <T extends ScheduledSlot>(slots: T[], nowMinutes: number): T | null =>
  slots
    .filter(slot => {
      const start = minutesOfDay(slot.scheduledTime);
      return start !== null && start > nowMinutes;
    })
    .sort((a, b) => (minutesOfDay(a.scheduledTime) ?? 0) - (minutesOfDay(b.scheduledTime) ?? 0))[0] ?? null;

/** نسبة ما مضى من الفتحة الحالية (0-100). */
export const slotProgressPercent = (slot: ScheduledSlot, nowMinutes: number): number => {
  const start = minutesOfDay(slot.scheduledTime);
  const total = slot.durationMinutes || 0;
  if (start === null || total <= 0) return 0;
  const elapsed = nowMinutes - start;
  return Math.max(0, Math.min(100, Math.round((elapsed / total) * 100)));
};

/** «منذ ٣ دقايق» / «منذ ساعتين» — بصيغة الجمع العربي الصحيحة. */
export const formatAgeMinutes = (minutes: number, isArabic: boolean): string => {
  if (minutes < 1) return isArabic ? 'دلوقتي' : 'just now';

  const arabic = (value: number, one: string, two: string, few: string, many: string): string => {
    if (value === 1) return one;
    if (value === 2) return two;
    return `${value} ${value >= 3 && value <= 10 ? few : many}`;
  };

  if (minutes < 60) {
    return isArabic ? `منذ ${arabic(minutes, 'دقيقة', 'دقيقتين', 'دقايق', 'دقيقة')}` : `${minutes} min ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return isArabic ? `منذ ${arabic(hours, 'ساعة', 'ساعتين', 'ساعات', 'ساعة')}` : `${hours} h ago`;
  }
  const days = Math.floor(hours / 24);
  return isArabic ? `منذ ${arabic(days, 'يوم', 'يومين', 'أيام', 'يوم')}` : `${days} d ago`;
};
