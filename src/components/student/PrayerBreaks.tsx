import React, { useEffect, useMemo, useState } from 'react';
import {
  GOVERNORATES,
  PRAYER_LABELS,
  PRAYER_ORDER,
  breakSuggestion,
  cairoDateIso,
  formatPrayerTime,
  governorateById,
  parsePrayerSettings,
  prayerSettingsKey,
  prayerTimesForDate,
  type PrayerSettings
} from '../../lib/prayerTimes';

interface PrayerBreaksProps {
  studentId?: string;
  isArabic: boolean;
  /** شريحة التركيز المخططة والراحة بعدها، للاقتراح بس */
  focusMinutes: number;
  breakMinutes: number;
}

const readSettings = (studentId?: string): PrayerSettings => {
  const key = prayerSettingsKey(studentId);
  if (!key) return parsePrayerSettings(null);
  try {
    return parsePrayerSettings(window.localStorage.getItem(key));
  } catch {
    return parsePrayerSettings(null);
  }
};

/**
 * راحة حوالين الصلاة: اختياري ومقفول افتراضيًا. المواقيت تقريبية
 * وبتتحسب على الجهاز من محافظة الطالب بيختارها، من غير إذن موقع
 * ومن غير شبكة. الاقتراح بيعدّل خطة الراحة بس، ومفيش حاجة بتقطع
 * المؤقت أو الجلسة لوحدها أبدًا.
 */
export const PrayerBreaks: React.FC<PrayerBreaksProps> = ({
  studentId,
  isArabic,
  focusMinutes,
  breakMinutes
}) => {
  const [settings, setSettings] = useState<PrayerSettings>(() => readSettings(studentId));
  const [settingsStudent, setSettingsStudent] = useState(studentId);
  const [storageNote, setStorageNote] = useState(false);
  const [now, setNow] = useState(() => new Date());

  // تبديل الطالب على نفس الجهاز بيبدّل إعداده في نفس العرض
  if (settingsStudent !== studentId) {
    setSettingsStudent(studentId);
    setSettings(readSettings(studentId));
    setStorageNote(false);
  }

  useEffect(() => {
    if (!settings.enabled) return;
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, [settings.enabled]);

  const save = (next: PrayerSettings) => {
    setSettings(next);
    const key = prayerSettingsKey(studentId);
    if (!key) {
      setStorageNote(true);
      return;
    }
    try {
      window.localStorage.setItem(key, JSON.stringify(next));
      setStorageNote(false);
    } catch {
      setStorageNote(true);
    }
  };

  const governorate = governorateById(settings.governorateId);
  const today = cairoDateIso(now);
  const day = useMemo(
    () => (settings.enabled && today ? prayerTimesForDate(today, governorate) : null),
    [settings.enabled, today, governorate]
  );
  const suggestion = useMemo(
    () =>
      settings.enabled
        ? breakSuggestion(now, governorate, focusMinutes, breakMinutes)
        : null,
    [settings.enabled, now, governorate, focusMinutes, breakMinutes]
  );

  const prayerName = suggestion
    ? isArabic
      ? PRAYER_LABELS[suggestion.prayer.name].ar
      : PRAYER_LABELS[suggestion.prayer.name].en
    : '';
  const prayerTime = suggestion ? formatPrayerTime(suggestion.prayer.at, isArabic) : '';
  const untilText = suggestion
    ? suggestion.prayer.minutesUntil >= 60
      ? isArabic
        ? `بعد حوالي ${Math.floor(suggestion.prayer.minutesUntil / 60)} س و${suggestion.prayer.minutesUntil % 60} د`
        : `in about ${Math.floor(suggestion.prayer.minutesUntil / 60)}h ${suggestion.prayer.minutesUntil % 60}m`
      : isArabic
        ? `بعد حوالي ${suggestion.prayer.minutesUntil} دقيقة`
        : `in about ${suggestion.prayer.minutesUntil} min`
    : '';

  const suggestionText = !suggestion
    ? null
    : suggestion.kind === 'prayer-soon'
      ? isArabic
        ? `${prayerName} قربت. لو حابب، خد راحتك دلوقتي وارجع بعدها. المؤقت مش هيقف لوحده.`
        : `${prayerName} is close. If you like, take your break now and come back after. The timer will not stop on its own.`
      : suggestion.kind === 'shorten-focus'
        ? isArabic
          ? `اقتراح: ركّز حوالي ${suggestion.suggestedFocusMinutes} دقيقة وبعدها خد راحتك مع ${prayerName}. ده اقتراح بس، والمؤقت مش هيقطعك.`
          : `Suggestion: focus for about ${suggestion.suggestedFocusMinutes} min, then break around ${prayerName}. A suggestion only, the timer will not interrupt you.`
        : suggestion.kind === 'break-aligns'
          ? isArabic
            ? `راحتك المخططة قريبة من ${prayerName}. تقدر تمدّها لحوالي ${suggestion.suggestedBreakMinutes} دقيقة لو حابب.`
            : `Your planned break lands near ${prayerName}. You can stretch it to about ${suggestion.suggestedBreakMinutes} min if you like.`
          : isArabic
            ? 'شريحة التركيز والراحة المخططين مش هيتعارضوا مع الصلاة الجاية.'
            : 'Your planned focus and break do not clash with the next prayer.';

  return (
    <div className="relative z-10 mt-5 border-t border-[color:var(--fc-border)] pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-[color:var(--fc-ink)]">
            {isArabic ? 'راحة حوالين الصلاة' : 'Breaks around prayer'}
          </h3>
          <p className="mt-1 max-w-xl text-xs leading-relaxed text-[color:var(--fc-muted)]">
            {isArabic
              ? 'اختياري. مواقيت تقريبية بتتحسب على جهازك من المحافظة اللي تختارها، من غير إذن موقع. الاقتراح بيظبط الراحة بس ومش بيقطع المذاكرة أبدًا.'
              : 'Optional. Approximate times calculated on your device from the governorate you pick, with no location permission. Suggestions only adjust your break and never interrupt studying.'}
          </p>
        </div>
        <button
          type="button"
          aria-pressed={settings.enabled}
          onClick={() => save({ ...settings, enabled: !settings.enabled })}
          className="focus-soft inline-flex min-h-[44px] shrink-0 items-center rounded-xl px-4 py-2.5 text-sm font-bold"
        >
          {settings.enabled
            ? isArabic
              ? 'اقفلها'
              : 'Turn off'
            : isArabic
              ? 'شغّلها'
              : 'Turn on'}
        </button>
      </div>

      {storageNote && (
        <p role="status" className="mt-2 text-xs leading-relaxed text-[color:var(--fc-muted)]">
          {isArabic
            ? 'الإعداد ده هيعيش لحد ما تقفل الصفحة بس، لأن التخزين على الجهاز مش متاح دلوقتي.'
            : 'This setting will only last until you close the page, because device storage is unavailable right now.'}
        </p>
      )}

      {settings.enabled && (
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="prayer-governorate" className="text-xs font-bold text-[color:var(--fc-ink)]">
              {isArabic ? 'المحافظة' : 'Governorate'}
            </label>
            <select
              id="prayer-governorate"
              value={governorate.id}
              onChange={event => save({ ...settings, governorateId: event.target.value })}
              className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-900"
            >
              {GOVERNORATES.map(g => (
                <option key={g.id} value={g.id}>
                  {isArabic ? g.nameAr : g.nameEn}
                </option>
              ))}
            </select>
          </div>

          {day && suggestion ? (
            <>
              <p role="status" className="text-sm leading-relaxed text-[color:var(--fc-ink)]">
                <span className="font-black">
                  {isArabic ? 'الصلاة الجاية: ' : 'Next prayer: '}
                  {prayerName}
                  {suggestion.prayer.isTomorrow
                    ? isArabic
                      ? ' بكرة'
                      : ' tomorrow'
                    : ''}{' '}
                  {prayerTime}
                </span>{' '}
                <span className="text-[color:var(--fc-muted)]">({untilText})</span>
              </p>
              {suggestionText && (
                <p className="text-xs leading-relaxed text-[color:var(--fc-muted)]">{suggestionText}</p>
              )}
              <ul
                className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[color:var(--fc-muted)]"
                aria-label={isArabic ? 'مواقيت النهاردة التقريبية' : "Today's approximate times"}
              >
                {PRAYER_ORDER.map(name => (
                  <li key={name}>
                    {isArabic ? PRAYER_LABELS[name].ar : PRAYER_LABELS[name].en}{' '}
                    <span className="font-bold text-[color:var(--fc-ink)]">
                      {formatPrayerTime(day.times[name], isArabic)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p role="status" className="text-xs leading-relaxed text-[color:var(--fc-muted)]">
              {isArabic
                ? 'مش قادرين نحسب المواقيت دلوقتي. جرّب محافظة تانية أو اقفل الميزة وافتحها تاني.'
                : 'We could not calculate the times right now. Try another governorate, or turn this off and on again.'}
            </p>
          )}

          <p className="text-[11px] leading-relaxed text-[color:var(--fc-muted)]">
            {isArabic
              ? 'المواقيت تقريبية وممكن تفرق دقايق حسب مكانك جوّه المحافظة، فهي لتنظيم الراحة بس ومش مرجع للصلاة. اعتمد على مواقيت المسجد أو الجهة الرسمية.'
              : 'Times are approximate and can differ by a few minutes within the governorate, so they are only for planning breaks, not a prayer reference. Rely on your mosque or the official timetable.'}
          </p>
        </div>
      )}
    </div>
  );
};
