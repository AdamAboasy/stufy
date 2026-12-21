import React, { useState } from 'react';
import { Bell, X } from 'lucide-react';
import type { Student } from '../../types';
import { DEFAULT_REMINDER } from '../../lib/reminders';
import { enableReminders, permissionState, reminderSupport, requestReminderPermission } from '../../lib/notifications';

// مفتاح لكل طالب لوحده بصيغة ssp_ عشان طلبة على نفس الجهاز ما
// يخفوش التنبيه عن بعض، ومسح بيانات الجهاز يشيله مع باقي المفاتيح
const dismissKey = (studentId: string): string | null =>
  studentId.trim()
    ? `ssp_reminder_prompt_dismissed:${encodeURIComponent(studentId.trim())}`
    : null;

interface ReminderPromptProps {
  student: Student;
  isArabic: boolean;
  onSave: (updated: Student) => void;
}

/**
 * طلب الإذن بييجي بعد أول جلسة مكتملة، مش أول ما التطبيق يفتح.
 * الطالب اللي لسه مذاكرش حاجة ملوش لازمة يتطلب منه إذن إشعارات.
 */
export const ReminderPrompt: React.FC<ReminderPromptProps> = ({ student, isArabic, onSave }) => {
  const key = dismissKey(student.id || student.ownerUid || '');
  const [hidden, setHidden] = useState(() => {
    try {
      return key !== null && localStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  });
  const [busy, setBusy] = useState(false);

  if (hidden || student.reminder?.enabled) return null;
  const support = reminderSupport();
  if (support === 'unsupported' || support === 'not-configured') return null;

  const dismiss = () => {
    try {
      if (key) localStorage.setItem(key, '1');
    } catch {
      /* ignore */
    }
    setHidden(true);
  };

  const accept = async () => {
    setBusy(true);
    try {
      if (permissionState() !== 'granted') {
        const permission = await requestReminderPermission();
        if (permission !== 'granted') {
          dismiss();
          return;
        }
      }
      const result = await enableReminders(student.id || student.ownerUid || '');
      if (result.ok) {
        onSave({
          ...student,
          reminder: {
            ...DEFAULT_REMINDER,
            enabled: true,
            restDays: student.studyProfile?.daysOff || [],
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
          }
        });
        setHidden(true);
      } else {
        dismiss();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-brand-blue/30 bg-brand-blue/5 px-3.5 py-3 flex items-start gap-3">
      <Bell aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0 text-brand-blue-dark" />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold text-slate-900">
          {isArabic ? 'أول جلسة خلصت. تحب نفكّرك كل يوم؟' : 'First session done. Want a daily reminder?'}
        </p>
        <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
          {support === 'needs-install'
            ? (isArabic
                ? 'على الآيفون الإشعارات بتشتغل بعد ما تضيف التطبيق للشاشة الرئيسية.'
                : 'On iPhone, notifications work after you add the app to the home screen.')
            : (isArabic
                ? 'إشعار واحد بس في اليوم، في الساعة اللي تختارها. وتقدر تقفله في أي وقت من إعداداتك.'
                : 'One notification a day, at a time you choose. You can turn it off any time in settings.')}
        </p>
        {support === 'ok' && (
          <div className="flex flex-wrap gap-2 mt-2">
            <button
              type="button"
              onClick={accept}
              disabled={busy}
              className="min-h-[44px] rounded-xl bg-brand-blue px-4 text-xs font-black text-white disabled:opacity-60"
            >
              {isArabic ? 'فعّل التذكير' : 'Turn it on'}
            </button>
            <button
              type="button"
              onClick={dismiss}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-slate-50 px-4 text-xs font-bold text-slate-700"
            >
              {isArabic ? 'مش دلوقتي' : 'Not now'}
            </button>
          </div>
        )}
      </div>
      <button type="button" onClick={dismiss} aria-label={isArabic ? 'إغلاق' : 'Dismiss'} className="shrink-0 min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500">
        <X aria-hidden="true" className="w-4 h-4" />
      </button>
    </div>
  );
};
