import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, Share2 } from 'lucide-react';
import type { GeneratedPlan } from '../../types';
import {
  arabicMinutesLabel, buildPrintableWeek, formatDayAr, formatDayArWithYear,
  weeklyShareText, type PrintableWeek as Week
} from '../../lib/printableWeek';
import { kindStyles } from '../../lib/sessionKind';
import { whatsappShareUrl } from '../../lib/parentAccount';

/** مدى الأسبوع، وبالسنة لو الأسبوع بيعدّي حدود سنة */
const rangeLabel = (week: Week, isArabic: boolean): string => {
  if (!isArabic) return `${week.start} to ${week.end}`;
  const crossesYear = week.start.slice(0, 4) !== week.end.slice(0, 4);
  const fmt = crossesYear ? formatDayArWithYear : formatDayAr;
  return `من ${fmt(week.start)} لـ${fmt(week.end)}`;
};

interface PrintableWeekProps {
  plan: GeneratedPlan;
  today: string;
  isArabic: boolean;
  studentName?: string;
  stageLabel?: string;
  /** أيام الراحة الأسبوعية (0=الأحد .. 6=السبت) */
  daysOff?: number[];
}

/**
 * «أسبوعك على ورقة»: زرار طباعة بيفتح معاينة المتصفح على جدول أسبوعي نضيف
 * (A4، من غير واجهة التطبيق)، ومشاركة نصية للأسبوع. الورقة نفسها بتترسم
 * بره #root ومش بتظهر على الشاشة؛ قواعد الطباعة في index.css (.pw-sheet).
 */
export const PrintableWeek: React.FC<PrintableWeekProps> = ({
  plan, today, isArabic, studentName, stageLabel, daysOff
}) => {
  const week = useMemo(
    () => buildPrintableWeek(plan.sessions, today, { daysOff, defaultSubjectAr: plan.subject }),
    [plan.sessions, plan.subject, today, daysOff]
  );
  const shareText = useMemo(
    () => weeklyShareText(week, { studentName, stageLabel, isArabic }),
    [week, studentName, stageLabel, isArabic]
  );
  const [canShare] = useState(
    () => typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  );

  const onShare = async () => {
    try {
      await navigator.share({
        title: isArabic ? 'خطة الأسبوع' : 'Weekly plan',
        text: shareText
      });
    } catch {
      // الطالب لغى المشاركة من نافذة النظام، مفيش حاجة تتعمل
    }
  };

  return (
    <div className="panel rounded-3xl border border-slate-200 p-5 space-y-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-slate-900">
            {isArabic ? 'أسبوعك على ورقة' : 'Your week on paper'}
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {week.isEmpty
              ? isArabic
                ? 'الأسبوع ده مفيهوش جلسات، فمفيش حاجة تتطبع دلوقتي.'
                : 'No sessions this week, so there is nothing to print yet.'
              : isArabic
                ? `${rangeLabel(week, true)} · ${week.totalSessions} جلسة · ${arabicMinutesLabel(week.totalMinutes)}. اطبعه وعلّقه قدامك، وعلّم على اللي خلصته بإيدك.`
                : `${rangeLabel(week, false)} · ${week.totalSessions} sessions · ${week.totalMinutes} min. Print it, pin it up, and tick sessions off by hand.`}
          </p>
        </div>
      </div>

      {!week.isEmpty && (
        <>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => window.print()}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-brand-blue text-white text-xs font-bold flex items-center gap-2"
            >
              <Printer aria-hidden="true" className="w-4 h-4" />
              {isArabic ? 'اطبع الأسبوع' : 'Print the week'}
            </button>
            {canShare && (
              <button
                onClick={onShare}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-2"
              >
                <Share2 aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
                {isArabic ? 'شارك الأسبوع' : 'Share the week'}
              </button>
            )}
            <a
              href={whatsappShareUrl(shareText)}
              target="_blank"
              rel="noreferrer"
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-2"
            >
              {isArabic ? 'ابعتها واتساب' : 'Send on WhatsApp'}
            </a>
          </div>
          <p className="text-[11px] text-slate-500">
            {isArabic
              ? 'الطباعة بتفتح معاينة المتصفح، ومنها تقدر تحفظ PDF. المشاركة والواتساب بيفتحوا النص جاهز وإنت اللي تختار تبعته لمين.'
              : 'Printing opens your browser preview, where you can also save a PDF. Share and WhatsApp open the text ready-made; you choose who receives it.'}
          </p>
        </>
      )}

      {!week.isEmpty && createPortal(
        <PrintSheet
          week={week}
          isArabic={isArabic}
          studentName={studentName}
          stageLabel={stageLabel}
        />,
        document.body
      )}
    </div>
  );
};

/** ورقة الطباعة نفسها: بتظهر في الطباعة بس (شوف .pw-sheet في index.css) */
const PrintSheet: React.FC<{
  week: Week;
  isArabic: boolean;
  studentName?: string;
  stageLabel?: string;
}> = ({ week, isArabic, studentName, stageLabel }) => {
  const who = [studentName, stageLabel].filter(Boolean).join(' · ');
  return (
    <div className="pw-sheet" dir={isArabic ? 'rtl' : 'ltr'} lang={isArabic ? 'ar' : 'en'}>
      <header className="pw-head">
        <div>
          <h1>{isArabic ? 'خطة الأسبوع' : 'Weekly plan'}</h1>
          {who && <p className="pw-who">{who}</p>}
        </div>
        <p className="pw-range">
          {rangeLabel(week, isArabic)}
          <br />
          {isArabic
            ? `${week.doneSessions} من ${week.totalSessions} جلسة خلصت · ${arabicMinutesLabel(week.totalMinutes)}`
            : `${week.doneSessions} of ${week.totalSessions} sessions done · ${week.totalMinutes} min`}
        </p>
      </header>

      <table className="pw-table">
        <thead>
          <tr>
            <th scope="col" className="pw-day-col">{isArabic ? 'اليوم' : 'Day'}</th>
            <th scope="col">{isArabic ? 'الجلسات' : 'Sessions'}</th>
            <th scope="col" className="pw-min-col">{isArabic ? 'الدقايق' : 'Minutes'}</th>
          </tr>
        </thead>
        <tbody>
          {week.days.map(day => (
            <tr key={day.date} className={day.isToday ? 'pw-today' : undefined}>
              <th scope="row" className="pw-day">
                <strong>{isArabic ? day.dayNameAr : day.dayNameEn}</strong>
                <span>{isArabic ? day.dateLabelAr : day.date}</span>
                {day.isToday && (
                  <span className="pw-today-tag">{isArabic ? 'النهارده' : 'Today'}</span>
                )}
              </th>
              <td>
                {day.sessions.length === 0 ? (
                  <span className="pw-rest">
                    {day.isRest
                      ? isArabic ? 'يوم راحة' : 'Rest day'
                      : isArabic ? 'مفيش جلسات' : 'No sessions'}
                  </span>
                ) : (
                  <ul className="pw-sessions">
                    {day.sessions.map(s => {
                      const kind = kindStyles(s.kind);
                      return (
                        <li key={s.id} className={s.done ? 'pw-done' : undefined}>
                          <span className="pw-box" aria-hidden="true">{s.done ? '✓' : ''}</span>
                          <span className="pw-session-text">
                            {isArabic && s.subjectAr ? <strong>{s.subjectAr}: </strong> : null}
                            {isArabic ? s.titleAr : s.titleEn}
                            <span className="pw-kind">
                              {' '}({isArabic ? kind.labelAr : kind.labelEn} ·{' '}
                              {isArabic ? arabicMinutesLabel(s.minutes) : `${s.minutes} min`})
                            </span>
                            {s.overdue && (
                              <span className="pw-late">{isArabic ? ' متأجلة' : ' postponed'}</span>
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </td>
              <td className="pw-min">{day.totalMinutes}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <footer className="pw-foot">
        {isArabic
          ? 'علّم ✓ في المربع على كل جلسة تخلصها. مخطط الدراسة الذكي SSP'
          : 'Tick the box as you finish each session. Smart Study Planner SSP'}
      </footer>
    </div>
  );
};
