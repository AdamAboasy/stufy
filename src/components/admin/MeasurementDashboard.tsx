import React, { useEffect, useState } from 'react';
import { BarChart3, RefreshCw } from 'lucide-react';
import { Button } from '../ui/button';
import { fetchRecentEvents, type StoredEvent } from '../../lib/eventsStore';
import { biggestDrop, compareWeeks, type FunnelRow } from '../../lib/funnel';
import { AdminInsightsPanel } from './AdminInsightsPanel';
import type { Student } from '../../types';

interface MeasurementDashboardProps {
  isArabic: boolean;
  /** قائمة الطلاب المحملة في اللوحة أصلًا، للرؤى المجمعة تحت الفانل */
  students?: Student[];
}

const LABELS: Record<string, { ar: string; en: string }> = {
  entry_view: { ar: 'فتح شاشة الدخول', en: 'Opened the entry screen' },
  signup_start: { ar: 'بدأ تسجيل', en: 'Started signing up' },
  account_created: { ar: 'الحساب اتعمل', en: 'Account created' },
  plan_created: { ar: 'خطة اتعملت', en: 'Plan created' },
  session_started: { ar: 'بدأ أول جلسة', en: 'Started a session' },
  session_done: { ar: 'خلّص جلسة', en: 'Finished a session' },
  return_d1: { ar: 'رجع في يوم تاني', en: 'Came back another day' }
};

const label = (step: string, isArabic: boolean) => (isArabic ? LABELS[step]?.ar : LABELS[step]?.en) || step;

/** لوحة القياس: كل رقم هنا محسوب من الأحداث، مفيش رقم مكتوب بإيد */
export const MeasurementDashboard: React.FC<MeasurementDashboardProps> = ({ isArabic, students = [] }) => {
  const [events, setEvents] = useState<StoredEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    setError(null);
    fetchRecentEvents(14)
      .then(rows => setEvents(rows))
      .catch(() => setError(isArabic ? 'تعذّر تحميل الأحداث.' : 'Could not load the events.'))
      .finally(() => setLoading(false));
  };

  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps

  const weeks = events ? compareWeeks(events, new Date()) : null;
  const drop = weeks ? biggestDrop(weeks.thisWeek) : null;

  const row = (r: FunnelRow, previous?: FunnelRow) => (
    <tr key={r.step} className="border-t border-line">
      <td className="py-2 text-start text-xs font-semibold text-ink">{label(r.step, isArabic)}</td>
      <td className="py-2 text-center text-xs font-black text-ink tabular-nums">{r.accounts}</td>
      <td className="py-2 text-center text-xs text-slate-600 tabular-nums">
        {r.fromPrevious === null ? '—' : `${r.fromPrevious}%`}
      </td>
      <td className="py-2 text-center text-xs tabular-nums">
        {r.dropped > 0 ? (
          <span className="font-bold text-amber-900">{r.dropped}</span>
        ) : (
          <span className="text-slate-400">0</span>
        )}
      </td>
      <td className="py-2 text-center text-xs text-slate-600 tabular-nums">
        {previous ? previous.accounts : '—'}
      </td>
    </tr>
  );

  return (
    <section className="space-y-4" aria-labelledby="measurement-heading">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 id="measurement-heading" className="text-base font-black text-ink flex items-center gap-2">
            <BarChart3 aria-hidden="true" className="w-5 h-5 text-brand-blue-dark" />
            {isArabic ? 'القياس: فين الطالب بينزل' : 'Measurement: where students drop'}
          </h2>
          <p className="text-[11px] text-slate-600 mt-1">
            {isArabic
              ? 'الأرقام دي محسوبة من الأحداث المسجّلة، آخر ١٤ يوم. الحساب بيتحسب مرة واحدة في كل خطوة.'
              : 'These numbers are computed from the recorded events, last 14 days. An account counts once per step.'}
          </p>
        </div>
        <Button variant="secondary" onClick={load} className="shrink-0">
          <RefreshCw aria-hidden="true" className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span className="sr-only">{isArabic ? 'تحديث' : 'Refresh'}</span>
        </Button>
      </div>

      {error && <p className="rounded-2xl border border-red-300/50 bg-red-50/40 px-3 py-2 text-xs text-red-900">{error}</p>}

      {!error && events && events.length === 0 && (
        <p className="rounded-2xl border border-line bg-surface px-3 py-3 text-xs text-slate-600">
          {isArabic
            ? 'مفيش أحداث مسجّلة في الفترة دي لسه. أول ما حد يفتح التطبيق هتظهر هنا.'
            : 'No events recorded in this period yet. They appear here as soon as someone opens the app.'}
        </p>
      )}

      {weeks && events && events.length > 0 && (
        <>
          {drop && (
            <p className="rounded-2xl border border-amber-300/50 bg-amber-50/40 px-3.5 py-3 text-xs leading-relaxed text-amber-900">
              {isArabic
                ? `أكبر نزول في الأسبوع ده: بين «${label(drop.from, true)}» و«${label(drop.to, true)}»، ${drop.lost} حساب وقف هناك.`
                : `Biggest drop this week: between "${label(drop.from, false)}" and "${label(drop.to, false)}", ${drop.lost} account(s) stopped there.`}
            </p>
          )}

          <div className="overflow-x-auto rounded-2xl border border-line bg-surface p-3">
            <table className="w-full">
              <thead>
                <tr className="text-[10px] font-bold text-slate-500">
                  <th className="text-start pb-1">{isArabic ? 'الخطوة' : 'Step'}</th>
                  <th className="text-center pb-1">{isArabic ? 'الأسبوع ده' : 'This week'}</th>
                  <th className="text-center pb-1">{isArabic ? 'من اللي قبله' : 'From previous'}</th>
                  <th className="text-center pb-1">{isArabic ? 'وقفوا' : 'Stopped'}</th>
                  <th className="text-center pb-1">{isArabic ? 'الأسبوع اللي فات' : 'Last week'}</th>
                </tr>
              </thead>
              <tbody>
                {weeks.thisWeek.map((r, i) => row(r, weeks.lastWeek[i]))}
              </tbody>
            </table>
          </div>

          <p className="text-[10px] text-slate-500 leading-relaxed">
            {isArabic
              ? 'الحدث بيتسجّل مرة واحدة لكل حساب في اليوم، فالتكرار ما بيزوّدش الأرقام. مفيش إيميل ولا اسم ولا رقم تليفون في أي حدث.'
              : 'An event is recorded once per account per day, so repeats do not inflate the numbers. No email, name or phone number is in any event.'}
          </p>
        </>
      )}

      <AdminInsightsPanel isArabic={isArabic} students={students} />
    </section>
  );
};
