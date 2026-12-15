import React, { useMemo, useState } from 'react';
import { Bell, BellOff, Clock, Info, Loader2 } from 'lucide-react';
import type { Student } from '../../types';
import { DEFAULT_REMINDER, isValidReminderTime, nextReminderAt, type ReminderSettings as Settings } from '../../lib/reminders';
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

  const persist = (patch: Partial<Settings>) => {
    onSave({ ...student, reminder: { ...saved, time, restDays, ...patch } });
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
        <p className="text-xs font-semibold text-slate-600 mb-1.5">{isArabic ? 'أيام الراحة (مفيش تذكير فيها)' : 'Rest days (no reminder)'}</p>
        <div className="flex flex-wrap gap-1.5">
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
