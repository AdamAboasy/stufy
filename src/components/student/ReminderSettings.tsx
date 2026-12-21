import React, { useMemo, useState } from 'react';
import { Bell, BellOff, Clock, Info, Loader2, X } from 'lucide-react';
import type { Student } from '../../types';
import { DEFAULT_REMINDER, isValidReminderTime, nextReminderAt, type ReminderSettings as Settings } from '../../lib/reminders';
import { analyzeReminderTiming, minuteToTime, timingSignature } from '../../lib/reminderTiming';
import {
  disableReminders, enableReminders, permissionState, reminderSupport, requestReminderPermission,
  type ReminderSupport
} from '../../lib/notifications';

interface ReminderSettingsProps {
  student: Student;
  isArabic: boolean;
  onSave: (updated: Student) => void;
}

const DAY_NAMES = [
  { v: 6, ar: 'السبت', en: 'Sat' },
  { v: 0, ar: 'الأحد', en: 'Sun' },
  { v: 1, ar: 'الاتنين', en: 'Mon' },
  { v: 2, ar: 'التلات', en: 'Tue' },
  { v: 3, ar: 'الأربع', en: 'Wed' },
  { v: 4, ar: 'الخميس', en: 'Thu' },
  { v: 5, ar: 'الجمعة', en: 'Fri' }
];

const supportLine = (support: ReminderSupport, isArabic: boolean): string | null => {
  if (support === 'ok') return null;
  if (support === 'denied') {
    return isArabic
      ? 'الإشعارات مرفوضة من إعدادات المتصفح. التذكير مش هيشتغل غير لما تسمح بالإشعارات من هناك.'
      : 'Notifications are blocked in your browser settings. The reminder cannot work until you allow them there.';
  }
  if (support === 'needs-install') {
    return isArabic
      ? 'على الآيفون الإشعارات بتشتغل بعد ما تضيف التطبيق للشاشة الرئيسية: زرار المشاركة، وبعدها «إضافة إلى الشاشة الرئيسية».'
      : 'On iPhone, notifications work after you add the app to the home screen: Share, then Add to Home Screen.';
  }
  if (support === 'unsupported') {
    return isArabic
      ? 'المتصفح ده مش بيدعم الإشعارات، فالتذكير مش متاح عليه.'
      : 'This browser does not support notifications, so the reminder is not available here.';
  }
  return isArabic
    ? 'التذكير مش متظبّط على السيرفر لسه (مفتاح الإشعارات ناقص)، فالتشغيل مش هينفع دلوقتي.'
    : 'Reminders are not configured on the server yet (the notification key is missing), so this cannot be turned on.';
};

const formatTime = (hhmm: string, isArabic: boolean): string => {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(isArabic ? 'ar-EG' : 'en-US', {
    hour: 'numeric',
    minute: '2-digit'
  });
};

const readDismissed = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

/** إعداد واحد للتذكير: آه/لأ، الساعة، وأيام الراحة */
export const ReminderSettings: React.FC<ReminderSettingsProps> = ({ student, isArabic, onSave }) => {
  const saved: Settings = student.reminder || DEFAULT_REMINDER;
  const [time, setTime] = useState(saved.time || DEFAULT_REMINDER.time);
  const [restDays, setRestDays] = useState<number[]>(saved.restDays || student.studyProfile?.daysOff || []);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const support = reminderSupport();
  const line = supportLine(support, isArabic);

  const next = useMemo(
    () => nextReminderAt({ ...saved, enabled: saved.enabled, time, restDays }, new Date()),
    [saved, time, restDays]
  );

  // اقتراح الساعة من تاريخ الإتمام المتسجل: ساعة إتمام الجلسات الجديدة
  // وأيام إتمام القديمة، وساعة إتمام اختبارات الدروس (الطابع بس، من
  // غير أي درجات). الاقتراح كلام
  // بس لحد ما الطالب يضغط تطبيق، وساعتها بيعدّي على نفس حفظ الإعدادات.
  const timing = useMemo(
    () =>
      analyzeReminderTiming({
        completions: [
          ...(student.generatedPlan?.sessions || [])
            .filter(s => s.isCompleted && (s.completedAt || s.completedAtTime))
            .map(s => ({ completedAt: s.completedAt, completedAtTime: s.completedAtTime })),
          ...(student.quizResults || []).map(r => ({ completedAt: r.at }))
        ],
        restDays,
        currentTime: time
      }),
    [student.generatedPlan, student.quizResults, restDays, time]
  );
  const dismissKey = `ssp_reminder_timing_dismissed:${encodeURIComponent(student.id || student.ownerUid || '')}`;
  const [dismissed, setDismissed] = useState<{ key: string; sig: string | null }>({
    key: dismissKey,
    sig: readDismissed(dismissKey)
  });
  const dismissedSig = dismissed.key === dismissKey ? dismissed.sig : readDismissed(dismissKey);
  const showTiming = dismissedSig !== timingSignature(timing);

  const dismissTiming = () => {
    const sig = timingSignature(timing);
    try {
      localStorage.setItem(dismissKey, sig);
    } catch {
      /* الإخفاء هيعيش لحد قفل الصفحة بس */
    }
    setDismissed({ key: dismissKey, sig });
  };

  const persist = (patch: Partial<Settings>) => {
    onSave({ ...student, reminder: { ...saved, time, restDays, ...patch } });
  };

  const applySuggestion = () => {
    if (!timing.suggestedTime) return;
    setTime(timing.suggestedTime);
    persist({ time: timing.suggestedTime });
    setNote(
      isArabic
        ? saved.enabled
          ? `بقى التذكير الساعة ${formatTime(timing.suggestedTime, true)}. تقدر تغيّره في أي وقت من فوق.`
          : `اتحفظت الساعة ${formatTime(timing.suggestedTime, true)}، وهتشتغل أول ما تشغّل التذكير.`
        : saved.enabled
          ? `Reminder set to ${formatTime(timing.suggestedTime, false)}. You can change it above any time.`
          : `Saved ${formatTime(timing.suggestedTime, false)}; it applies when you turn the reminder on.`
    );
  };

  const turnOn = async () => {
    setBusy(true);
    setNote(null);
    try {
      if (permissionState() !== 'granted') {
        const permission = await requestReminderPermission();
        if (permission !== 'granted') {
          setNote(
            isArabic
              ? 'من غير إذن الإشعارات مفيش تذكير. تقدر تسمح بيه من إعدادات المتصفح وبعدها ترجع هنا.'
              : 'Without notification permission there is no reminder. You can allow it in your browser settings and come back here.'
          );
          return;
        }
      }
      const result = await enableReminders(student.id || student.ownerUid || '');
      if (!result.ok) {
        setNote(supportLine((result.error as ReminderSupport) || 'unsupported', isArabic));
        return;
      }
      persist({ enabled: true, time, restDays, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    setBusy(true);
    setNote(null);
    try {
      await disableReminders(student.id || student.ownerUid || '');
      persist({ enabled: false, time, restDays });
      setNote(isArabic ? 'التذكير وقف. مفيش إشعار هيجي لحد ما تشغّله تاني.' : 'Reminders stopped. Nothing will arrive until you turn it back on.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel rounded-3xl border border-slate-200 p-5 space-y-4" aria-labelledby="reminder-heading">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id="reminder-heading" className="text-sm font-bold text-slate-900 flex items-center gap-2">
            {saved.enabled ? <Bell aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" /> : <BellOff aria-hidden="true" className="w-4 h-4 text-slate-500" />}
            {isArabic ? 'تذكير واحد في اليوم' : 'One reminder a day'}
          </h3>
          <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
            {isArabic
              ? 'إشعار واحد بس في اليوم، في الساعة اللي تختارها، وفيه اسم جلسة النهاردة. مش هيجي أكتر من واحد، ومفيش تذكير في أيام الراحة.'
              : 'One notification a day, at the time you choose, with the name of today\'s session. Never more than one, and none on your rest days.'}
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={saved.enabled}
          aria-label={isArabic ? 'تشغيل التذكير اليومي' : 'Turn the daily reminder on'}
          disabled={busy || (!saved.enabled && support !== 'ok')}
          onClick={() => (saved.enabled ? turnOff() : turnOn())}
          className={`shrink-0 min-h-[44px] min-w-[92px] rounded-2xl px-4 text-xs font-black border transition-colors disabled:opacity-50 ${
            saved.enabled
              ? 'bg-brand-blue text-white border-brand-blue'
              : 'bg-slate-50 text-slate-700 border-slate-300'
          }`}
        >
          {busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin mx-auto" /> : saved.enabled ? (isArabic ? 'شغّال' : 'On') : (isArabic ? 'مقفول' : 'Off')}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="reminder-time" className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
          <Clock aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
          {isArabic ? 'الساعة' : 'Time'}
        </label>
        <input
          id="reminder-time"
          type="time"
          value={time}
          onChange={e => setTime(e.target.value)}
          onBlur={() => {
            if (isValidReminderTime(time) && saved.enabled) persist({ time });
          }}
          className="min-h-[44px] rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-bold text-slate-900"
        />
      </div>

      <div>
        <p id="reminder-rest-days" className="text-xs font-semibold text-slate-600 mb-1.5">{isArabic ? 'أيام الراحة (مفيش تذكير فيها)' : 'Rest days (no reminder)'}</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby="reminder-rest-days">
          {DAY_NAMES.map(day => {
            const on = restDays.includes(day.v);
            return (
              <button
                key={day.v}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  const nextDays = on ? restDays.filter(d => d !== day.v) : [...restDays, day.v];
                  setRestDays(nextDays);
                  if (saved.enabled) persist({ restDays: nextDays });
                }}
                className={`min-h-[44px] px-3 rounded-xl border text-xs font-bold ${
                  on ? 'bg-amber-50 border-amber-300 text-amber-900' : 'bg-slate-50 border-slate-300 text-slate-600'
                }`}
              >
                {isArabic ? day.ar : day.en}
              </button>
            );
          })}
        </div>
      </div>

      {showTiming && (
        <div className="rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-3">
          <div className="flex items-start gap-3">
            <Clock aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0 text-brand-blue-dark" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-slate-900">
                {isArabic ? 'أحسن وقت تذكير حسب مذاكرتك' : 'Best reminder time from your studying'}
              </p>
              {timing.status === 'ready' && timing.suggestedTime && timing.windowStart !== null && timing.windowEnd !== null ? (
                <>
                  <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                    {isArabic
                      ? `في آخر ٨ أسابيع عندك ${timing.timedDays} يوم مذاكرة متسجل بساعته، وفي ${timing.windowDays} منهم خلّصت بين ${formatTime(minuteToTime(timing.windowStart), true)} و${formatTime(minuteToTime(timing.windowEnd), true)} بتوقيت القاهرة. عشان كده بنقترح التذكير الساعة ${formatTime(timing.suggestedTime, true)}، قبل وقت إتمامك المعتاد بشوية.`
                      : `In the last 8 weeks you have ${timing.timedDays} study days recorded with a time, and on ${timing.windowDays} of them you finished between ${formatTime(minuteToTime(timing.windowStart), false)} and ${formatTime(minuteToTime(timing.windowEnd), false)} Cairo time. So we suggest the reminder at ${formatTime(timing.suggestedTime, false)}, a bit before your usual finish.`}
                  </p>
                  <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                    {isArabic
                      ? timing.verdict === 'matches'
                        ? `إعدادك الحالي ${formatTime(time, true)} قريب من الاقتراح، فهو مناسب لعادتك.`
                        : `إعدادك الحالي ${formatTime(time, true)}، والاقتراح ${timing.verdict === 'earlier' ? 'أبدر' : 'متأخر'} منه بـ${Math.abs(timing.diffMinutes || 0)} دقيقة.`
                      : timing.verdict === 'matches'
                        ? `Your current setting, ${formatTime(time, false)}, is already close to the suggestion.`
                        : `Your current setting is ${formatTime(time, false)}; the suggestion is ${Math.abs(timing.diffMinutes || 0)} minutes ${timing.verdict === 'earlier' ? 'earlier' : 'later'}.`}
                    {' '}
                    {isArabic
                      ? timing.confidence === 'high'
                        ? 'العادة واضحة وثابتة.'
                        : timing.confidence === 'medium'
                          ? 'العادة باينة، ولسه بتتأكد مع الأيام.'
                          : 'لسه بنتعرف على عادتك، فخد الاقتراح كبداية بس.'
                      : timing.confidence === 'high'
                        ? 'The habit looks steady.'
                        : timing.confidence === 'medium'
                          ? 'The habit is showing and still settling.'
                          : 'We are still learning your habit, so treat this as a starting point.'}
                    {timing.bestDay !== null && (
                      isArabic
                        ? ` أكتر يوم بتذاكر فيه بره أيام الراحة هو ${DAY_NAMES.find(d => d.v === timing.bestDay)?.ar}.`
                        : ` Your most active day outside rest days is ${DAY_NAMES.find(d => d.v === timing.bestDay)?.en}.`
                    )}
                  </p>
                  {timing.verdict !== 'matches' && (
                    <button
                      type="button"
                      onClick={applySuggestion}
                      className="mt-2 min-h-[44px] rounded-xl bg-brand-blue px-4 text-xs font-black text-white"
                    >
                      {isArabic
                        ? `طبّق ${formatTime(timing.suggestedTime, true)}`
                        : `Apply ${formatTime(timing.suggestedTime, false)}`}
                    </button>
                  )}
                </>
              ) : (
                <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                  {isArabic
                    ? `لسه محتاجين ${timing.neededDays} ${timing.neededDays === 1 ? 'يوم' : 'أيام'} مذاكرة متسجلة بساعتها عشان نقترح وقت على أساس عادتك، وعندك دلوقتي ${timing.timedDays} في آخر ٨ أسابيع${timing.datedDays > timing.timedDays ? `، و${timing.datedDays} يوم إتمام متسجل بالتاريخ` : ''}. بنحسب من ساعة إتمام الجلسات الجديدة واختبارات الدروس، وأيام إتمام الجلسات القديمة اللي مالهاش ساعة متسجلة، من غير درجات، وأيام الراحة بره الحساب. لحد ما البيانات تكمل، اختار الساعة بنفسك من فوق.`
                    : `We still need ${timing.neededDays} more study ${timing.neededDays === 1 ? 'day' : 'days'} recorded with a time before suggesting from your habit; you have ${timing.timedDays} in the last 8 weeks${timing.datedDays > timing.timedDays ? `, and ${timing.datedDays} completion days recorded by date` : ''}. We count new session finish times and lesson quiz finish times, plus completion days of older sessions with no recorded time, never scores, and rest days stay out. Until then, pick the time yourself above.`}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={dismissTiming}
              aria-label={isArabic ? 'إخفاء اقتراح الوقت' : 'Hide the time suggestion'}
              className="shrink-0 min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500"
            >
              <X aria-hidden="true" className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {saved.enabled && next && (
        <p className="text-[11px] text-slate-600">
          {isArabic
            ? `التذكير الجاي: ${next.toLocaleDateString('ar-EG', { weekday: 'long' })} الساعة ${next.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}.`
            : `Next reminder: ${next.toLocaleDateString('en-US', { weekday: 'long' })} at ${next.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}.`}
        </p>
      )}

      {line && (
        <p className="flex items-start gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] leading-relaxed text-slate-600" role="status">
          <Info aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{line}</span>
        </p>
      )}

      {note && (
        <p className="text-[11px] leading-relaxed text-slate-700" role="status">{note}</p>
      )}

      <p className="text-[10px] text-slate-500 leading-relaxed">
        {isArabic
          ? 'لو الجهاز كان مقفول في وقت التذكير، اليوم ده بيفوت من غير إشعار متأخر، والتذكير الجاي بكرة في نفس الساعة.'
          : 'If the device was off at the reminder time, that day passes with no late notification; the next one is tomorrow at the same time.'}
      </p>
    </section>
  );
};
