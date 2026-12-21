import React, { useMemo, useState } from 'react';
import { CalendarClock, Download } from 'lucide-react';
import type { GeneratedPlan } from '../../types';
import {
  buildCalendarExport, calendarFileName, CALENDAR_RANGE_DAYS, MAX_CALENDAR_EVENTS,
  SESSION_GAP_MINUTES, type CalendarMode, type CalendarRange
} from '../../lib/calendarExport';
import { formatDayAr } from '../../lib/printableWeek';

interface CalendarExportCardProps {
  plan: GeneratedPlan;
  today: string;
  isArabic: boolean;
}

const RANGES: { id: CalendarRange; ar: string; en: string }[] = [
  { id: 'week', ar: 'أسبوع', en: 'Week' },
  { id: 'month', ar: 'شهر', en: 'Month' },
  { id: 'all', ar: 'كل اللي جاي', en: 'All upcoming' }
];

/**
 * «حط خطتك في تقويم موبايلك»: ملف .ics بيتنزّل على الجهاز نفسه ويتفتح
 * بتطبيق التقويم. الجلسات في الخطة ليها يوم بس من غير ساعة، فالكارت
 * بيقول ده صراحة وبيخلي الطالب يختار: يوم كامل، أو ساعة بداية تتتابع
 * منها جلسات اليوم. مفيش درجات في أي حدث، والملف ما بيتبعتش لأي حد.
 */
export const CalendarExportCard: React.FC<CalendarExportCardProps> = ({
  plan, today, isArabic
}) => {
  const [range, setRange] = useState<CalendarRange>('month');
  const [mode, setMode] = useState<CalendarMode>('all-day');
  const [startTime, setStartTime] = useState('16:00');
  // التنبيه الافتراضي بيتبع الوضع: الليلة اللي قبلها في اليوم الكامل،
  // وقبل الجلسة بساعة في وضع الساعة
  const [reminder, setReminder] = useState<number | null>(300);
  const [downloaded, setDownloaded] = useState(false);

  const pickMode = (next: CalendarMode) => {
    setMode(next);
    setReminder(next === 'timed' ? 60 : 300);
    setDownloaded(false);
  };

  const result = useMemo(
    () =>
      buildCalendarExport(plan.sessions, {
        today,
        range,
        mode,
        startTime,
        reminderMinutesBefore: reminder,
        examDate: plan.examDate,
        planId: plan.id,
        defaultSubjectAr: plan.subject,
        isArabic
      }),
    [plan.sessions, plan.examDate, plan.id, plan.subject, today, range, mode, startTime, reminder, isArabic]
  );

  // عشان الحالة الفاضية تقول بصراحة: مفيش حاجة أصلًا، ولا النطاق ضيّق
  const widest = useMemo(
    () =>
      buildCalendarExport(plan.sessions, {
        today, range: 'all', examDate: plan.examDate, isArabic
      }),
    [plan.sessions, plan.examDate, today, isArabic]
  );

  const onDownload = () => {
    const url = URL.createObjectURL(
      new Blob([result.ics], { type: 'text/calendar;charset=utf-8' })
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = calendarFileName(today);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setDownloaded(true);
  };

  const rangeNote = isArabic
    ? range === 'all'
      ? `كل اللي جاي لحد ${CALENDAR_RANGE_DAYS.all} يوم، وبسقف ${MAX_CALENDAR_EVENTS} حدث في الملف الواحد.`
      : `من النهارده لحد ${formatDayAr(result.rangeEnd)}.`
    : range === 'all'
      ? `Everything upcoming for the next ${CALENDAR_RANGE_DAYS.all} days, capped at ${MAX_CALENDAR_EVENTS} events per file.`
      : `From today to ${result.rangeEnd}.`;

  const segmentClass = (active: boolean) =>
    `min-h-[44px] flex-1 rounded-xl px-3 py-2 text-xs font-bold border ${
      active
        ? 'bg-brand-blue text-white border-brand-blue'
        : 'bg-slate-50 text-slate-700 border-slate-200'
    }`;

  return (
    <div className="panel rounded-3xl border border-slate-200 p-5 space-y-3">
      <div className="min-w-0">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <CalendarClock aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
          {isArabic ? 'حط خطتك في تقويم موبايلك' : 'Put your plan in your phone calendar'}
        </h3>
        <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
          {isArabic
            ? 'جلسات الخطة ليها يوم بس، من غير ساعة بداية. اختار تنزل يوم كامل في التقويم، ولا بساعة بداية تختارها إنت وتتتابع منها جلسات اليوم، وهنعملك ملف تقويم (.ics) تنزّله وتفتحه بتطبيق التقويم. يوم الامتحان بيتحط دايمًا لو لسه جاي.'
            : 'Plan sessions have a day but no start time. Choose all-day calendar events, or a start time you pick that each day’s sessions follow on from, and we will make a calendar file (.ics) to download and open in your calendar app. Exam day is always included while it is still ahead.'}
        </p>
      </div>

      {widest.isEmpty ? (
        <p className="text-[11px] text-slate-500 leading-relaxed">
          {isArabic
            ? 'مفيش جلسات جاية في خطتك ولا يوم امتحان لسه جاي، فمفيش حاجة تتحط في التقويم دلوقتي. أول ما الخطة يبقى فيها جلسات جاية، الملف هيبقى جاهز هنا.'
            : 'Your plan has no upcoming sessions and no exam day ahead, so there is nothing to put in a calendar yet. Once the plan has upcoming sessions, the file will be ready here.'}
        </p>
      ) : (
        <>
          <div className="space-y-2">
            <span className="block text-[11px] font-bold text-slate-700" id="cal-range-label">
              {isArabic ? 'النطاق' : 'Range'}
            </span>
            <div className="flex gap-2" role="group" aria-labelledby="cal-range-label">
              {RANGES.map(r => (
                <button
                  key={r.id}
                  onClick={() => { setRange(r.id); setDownloaded(false); }}
                  aria-pressed={range === r.id}
                  className={segmentClass(range === r.id)}
                >
                  {isArabic ? r.ar : r.en}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-500">{rangeNote}</p>
          </div>

          <div className="space-y-2">
            <span className="block text-[11px] font-bold text-slate-700" id="cal-mode-label">
              {isArabic ? 'شكل الحدث في التقويم' : 'How events appear'}
            </span>
            <div className="flex gap-2" role="group" aria-labelledby="cal-mode-label">
              <button
                onClick={() => pickMode('all-day')}
                aria-pressed={mode === 'all-day'}
                className={segmentClass(mode === 'all-day')}
              >
                {isArabic ? 'يوم كامل' : 'All day'}
              </button>
              <button
                onClick={() => pickMode('timed')}
                aria-pressed={mode === 'timed'}
                className={segmentClass(mode === 'timed')}
              >
                {isArabic ? 'بساعة بداية أختارها' : 'Start time I pick'}
              </button>
            </div>
            {mode === 'timed' && (
              <div className="flex items-center gap-2 flex-wrap">
                <label htmlFor="cal-start-time" className="text-[11px] font-bold text-slate-700">
                  {isArabic ? 'أبدأ مذاكرة الساعة' : 'I start studying at'}
                </label>
                <input
                  id="cal-start-time"
                  type="time"
                  value={startTime}
                  onChange={e => { setStartTime(e.target.value); setDownloaded(false); }}
                  className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
                />
                <span className="text-[11px] text-slate-500">
                  {isArabic
                    ? `بتوقيت موبايلك، وجلسات اليوم بتتتابع ورا بعض بمدتها وبينها ${SESSION_GAP_MINUTES} دقايق راحة.`
                    : `In your phone’s time zone. Each day’s sessions follow on from it at their real length, with ${SESSION_GAP_MINUTES} minutes between them.`}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <label htmlFor="cal-reminder" className="text-[11px] font-bold text-slate-700">
              {isArabic ? 'التنبيه' : 'Reminder'}
            </label>
            <select
              id="cal-reminder"
              value={reminder === null ? 'none' : String(reminder)}
              onChange={e => {
                setReminder(e.target.value === 'none' ? null : Number(e.target.value));
                setDownloaded(false);
              }}
              className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900"
            >
              <option value="none">{isArabic ? 'من غير تنبيه' : 'No reminder'}</option>
              {mode === 'timed' ? (
                <>
                  <option value="15">{isArabic ? 'قبل الجلسة بـ١٥ دقيقة' : '15 minutes before'}</option>
                  <option value="60">{isArabic ? 'قبل الجلسة بساعة' : '1 hour before'}</option>
                  <option value="1440">{isArabic ? 'قبل الجلسة بيوم' : '1 day before'}</option>
                </>
              ) : (
                <>
                  <option value="300">{isArabic ? 'الليلة اللي قبلها ٧ مساءً' : '7 pm the evening before'}</option>
                  <option value="960">{isArabic ? 'صباح اليوم اللي قبله ٨' : '8 am the day before'}</option>
                </>
              )}
            </select>
            {reminder !== null && result.examIncluded && (
              <span className="text-[11px] text-slate-500">
                {isArabic
                  ? 'وتنبيه الامتحان قبلها بيوم.'
                  : 'Exam reminder is 1 day before.'}
              </span>
            )}
          </div>

          {result.isEmpty ? (
            <p className="text-[11px] text-slate-500 leading-relaxed" role="status">
              {isArabic
                ? 'النطاق ده مفيهوش جلسات جاية. جرّب نطاق أوسع، وهتلاقي جلساتك الجاية هناك.'
                : 'No upcoming sessions in this range. Try a wider range to find your upcoming sessions.'}
            </p>
          ) : (
            <>
              <p className="text-[11px] text-slate-700 leading-relaxed" role="status">
                {isArabic
                  ? `الملف فيه ${result.sessionCount} جلسة${result.examIncluded ? ' ويوم الامتحان' : ''}. الجلسات اللي خلصت أو فات يومها مش بتتحط.`
                  : `The file has ${result.sessionCount} sessions${result.examIncluded ? ' plus exam day' : ''}. Finished and past sessions are left out.`}
                {result.truncatedSessions > 0 &&
                  (isArabic
                    ? ` خطتك فيها ${result.truncatedSessions} جلسة زيادة عن سقف ${MAX_CALENDAR_EVENTS} حدث، فالملف واخد الأقرب بس. نزّل ملف جديد بعد ما تخلّص شوية منهم عشان الباقي يدخل.`
                    : ` Your plan has ${result.truncatedSessions} sessions over the ${MAX_CALENDAR_EVENTS}-event cap, so the file takes the nearest ones. Download a fresh file later to bring in the rest.`)}
              </p>
              <button
                onClick={onDownload}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-brand-blue text-white text-xs font-bold flex items-center gap-2"
              >
                <Download aria-hidden="true" className="w-4 h-4" />
                {isArabic ? 'نزّل ملف التقويم (.ics)' : 'Download calendar file (.ics)'}
              </button>
            </>
          )}

          <p className="text-[11px] text-slate-500 leading-relaxed">
            {isArabic
              ? 'بعد التنزيل افتح الملف من موبايلك: على آيفون هيعرض إضافة الأحداث لتقويمك، وعلى أندرويد افتحه بتطبيق التقويم أو استورده من إعدادات تقويم جوجل. الملف بيتبني على جهازك بس ومش بيتبعت لأي حد، ومفيهوش درجات. لو عدّلت خطتك ونزّلت ملف جديد، امسح الأحداث القديمة من تقويمك الأول عشان ما تتكررش، لأن تطبيقات تقويم كتير بتضيف الملف الجديد نسخة تانية.'
              : 'After downloading, open the file on your phone: on iPhone it offers to add the events, and on Android open it with your calendar app or import it in Google Calendar settings. The file is built on your device only, is sent nowhere, and contains no scores. If you change your plan and download a new file, delete the old events first so they do not duplicate, since many calendar apps add the new file as a second copy.'}
          </p>
          {downloaded && (
            <p className="text-[11px] font-bold text-slate-700" role="status">
              {isArabic
                ? 'الملف نزل على جهازك. افتحه بتطبيق التقويم عشان الأحداث تدخل.'
                : 'The file downloaded to your device. Open it with your calendar app to add the events.'}
            </p>
          )}
        </>
      )}
    </div>
  );
};
