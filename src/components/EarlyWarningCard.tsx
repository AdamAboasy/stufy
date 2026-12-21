import React from 'react';
import { BellRing, CalendarClock, CheckCircle2, Share2 } from 'lucide-react';
import {
  earlyWarningMessage,
  type EarlyWarning,
  type EarlyWarningAudience
} from '../lib/earlyWarning';
import { whatsappShareUrl } from '../lib/parentAccount';

interface Props {
  warning: EarlyWarning;
  isArabic: boolean;
  /**
   * مين اللي بيقرا: ولي الأمر (متابعته مشمولة في باقة الطالب) أو الطالب
   * نفسه. الكارت ده مش بيظهر للمدرس ولا في عرض الأدمن.
   */
  audience: EarlyWarningAudience;
  studentName?: string;
  /**
   * ولي الأمر بيشوف الكارت حتى لو الحالة تمام، عشان يعرف إن مفيش توقف.
   * عند الطالب بيظهر بس لما يبقى فيه إنذار فعلًا.
   */
  showWhenOk?: boolean;
  /** للطالب بس: ترتيب الجلسات المتأجلة على الأيام الجاية (نفس فعل بانر المتأجل) */
  onReschedule?: () => void;
}

/**
 * إنذار مبكر هادي: توقف ٣ أيام مذاكرة أو تأخر واضح عن الخطة.
 * الأرقام من جلسات الطالب ونتائج اختباراته بس، والجملة آخرها خطوة واحدة
 * صغيرة. مفيش أي رسالة بتتبعت من عندنا: زرار الواتساب بيفتح نص جاهز
 * ولي الأمر يختار يبعته بنفسه، زي دعوة ولي الأمر بالظبط.
 */
export const EarlyWarningCard: React.FC<Props> = ({
  warning,
  isArabic,
  audience,
  studentName = '',
  showWhenOk = false,
  onReschedule
}) => {
  if (!warning.hasPlan) return null;
  if (warning.status === 'ok' && !showWhenOk) return null;

  const message = earlyWarningMessage(warning, audience, isArabic, studentName);
  const heading =
    audience === 'guardian'
      ? isArabic
        ? 'متابعة هادية'
        : 'A calm check-in'
      : isArabic
        ? 'نرجع بخطوة صغيرة'
        : 'Come back with one small step';

  const chip =
    warning.status === 'ok'
      ? {
          label: isArabic ? 'على الخطة' : 'On plan',
          className: 'border-emerald-300/60 bg-emerald-50 text-emerald-800'
        }
      : warning.severity === 'high'
        ? {
            label: isArabic ? 'محتاج متابعة أقرب' : 'Needs a closer look',
            className: 'border-rose-300/60 bg-rose-50 text-rose-700'
          }
        : {
            label: isArabic ? 'ملاحظة بدري' : 'Early note',
            className: 'border-amber-300/60 bg-amber-50 text-amber-800'
          };

  const lastActiveLabel = warning.lastActiveDate
    ? new Date(`${warning.lastActiveDate}T00:00:00`).toLocaleDateString(
        isArabic ? 'ar-EG' : 'en-GB',
        { day: 'numeric', month: 'short' }
      )
    : null;

  return (
    <section className="panel rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
          {warning.status === 'ok' ? (
            <CheckCircle2 aria-hidden="true" className="w-4 h-4 text-emerald-600" />
          ) : (
            <BellRing aria-hidden="true" className="w-4 h-4 text-brand-blue" />
          )}
          {heading}
        </h2>
        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-black ${chip.className}`}>
          {chip.label}
        </span>
      </div>

      <p className="text-xs sm:text-[13px] text-slate-700 leading-relaxed">{message}</p>

      {warning.status !== 'ok' && (
        <p className="text-[11px] text-slate-500 leading-relaxed flex flex-wrap gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1">
            <CalendarClock aria-hidden="true" className="w-3.5 h-3.5" />
            {lastActiveLabel
              ? isArabic
                ? `آخر مذاكرة متسجلة: ${lastActiveLabel}`
                : `Last recorded study: ${lastActiveLabel}`
              : isArabic
                ? 'لسه مفيش مذاكرة متسجلة'
                : 'No study recorded yet'}
          </span>
          {warning.overdueSessions > 0 && (
            <span>
              {isArabic
                ? `جلسات فايتة: ${warning.overdueSessions}`
                : `Overdue sessions: ${warning.overdueSessions}`}
            </span>
          )}
        </p>
      )}

      {audience === 'guardian' && warning.status !== 'ok' && (
        <div className="space-y-1.5">
          <a
            href={whatsappShareUrl(message)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2.5 text-xs font-black text-white"
          >
            <Share2 aria-hidden="true" className="w-4 h-4" />
            {isArabic ? 'ابعتها على واتساب' : 'Send it on WhatsApp'}
          </a>
          <p className="text-[10px] text-slate-500 leading-relaxed">
            {isArabic
              ? 'النص جاهز وإنت اللي بتختار تبعته لمين. التطبيق مش بيبعت أي رسالة لوحده.'
              : 'The text is ready and you choose who gets it. The app never sends a message by itself.'}
          </p>
        </div>
      )}

      {audience === 'student' && warning.overdueSessions > 0 && onReschedule && (
        <button
          type="button"
          onClick={onReschedule}
          className="inline-flex min-h-[44px] items-center rounded-xl bg-brand-blue hover:bg-brand-blue-dark px-4 py-2.5 text-xs font-black text-white"
        >
          {isArabic ? 'رتّب المتأجل على الأيام الجاية' : 'Spread the overdue sessions over the coming days'}
        </button>
      )}
    </section>
  );
};
