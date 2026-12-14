/** اختيار «هذاكر كام ساعة في اليوم» وقت التسجيل — منطق نقي بيتختبر */
export const STUDY_HOUR_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export const DEFAULT_DAILY_HOURS = 2;

export const clampDailyHours = (value: unknown): number => {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return DEFAULT_DAILY_HOURS;
  return Math.min(12, Math.max(0.5, Math.round(n * 2) / 2));
};

export const formatHours = (hours: number, isArabic: boolean): string => {
  if (isArabic) {
    if (hours === 1) return 'ساعة';
    if (hours === 1.5) return 'ساعة ونص';
    if (hours === 2) return 'ساعتين';
    if (Number.isInteger(hours)) return `${hours} ساعات`;
    return `${hours} ساعة`;
  }
  return `${hours} h`;
};

/** نصيحة واقعية (من غير تخويف): بتساعد الطالب يختار رقم يقدر يلتزم بيه */
export const hoursHint = (hours: number, isArabic: boolean): string => {
  if (hours <= 1.5)
    return isArabic ? 'خفيفة وسهل الالتزام بيها. مناسبة لو الامتحان لسه بعيد.' : 'Light and easy to keep. Fine if the exam is far away.';
  if (hours <= 3)
    return isArabic ? 'مناسبة لمعظم الطلاب. تقدر تلتزم بيها كل يوم.' : 'A good fit for most students — easy to keep every day.';
  if (hours <= 4)
    return isArabic ? 'جيدة قبل الامتحان. خد استراحة ١٠ دقايق كل ساعة.' : 'Good near exams. Take a 10-minute break every hour.';
  return isArabic
    ? 'كثيفة. ما تنفعش كل يوم لوقت طويل. نقدر نقلّلها بعدين من الإعدادات.'
    : 'Intense. Hard to sustain for long. You can lower it later in settings.';
};
