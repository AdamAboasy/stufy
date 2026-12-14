import React from 'react';
import { weekRhythm, type DayStatus } from '../../lib/focus';
import type { StudySession } from '../../types';

const dot: Record<DayStatus, string> = {
  done: 'bg-emerald-400 text-emerald-950',
  partial: 'bg-emerald-400/40 text-emerald-800',
  missed: 'bg-slate-200 text-slate-600',
  rest: 'bg-transparent border border-slate-300 text-slate-500',
  today: 'bg-transparent border-2 border-emerald-300 text-emerald-800',
  future: 'bg-transparent border border-slate-200 text-slate-600'
};

const label = (s: DayStatus, ar: boolean): string =>
  ({
    done: ar ? 'خلّصت' : 'done',
    partial: ar ? 'جزء منها' : 'partly done',
    missed: ar ? 'متأجل' : 'postponed',
    rest: ar ? 'راحة' : 'rest day',
    today: ar ? 'النهارده' : 'today',
    future: ''
  })[s];

/** آخر ٧ أيام بشكل لطيف: الراحة محايدة، والمتأجل مش بنلومه */
export const WeekRhythm: React.FC<{ sessions: StudySession[]; today: string; isArabic: boolean }> = ({ sessions, today, isArabic }) => {
  const days = weekRhythm(sessions, today);
  const doneDays = days.filter(d => d.status === 'done').length;
  return (
    <section className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4" aria-label={isArabic ? 'إيقاع الأسبوع' : 'Weekly rhythm'}>
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-bold text-slate-900">{isArabic ? 'أسبوعك' : 'Your week'}</h2>
        <span className="text-xs text-slate-500">
          {isArabic ? `${doneDays} أيام مكتملة` : `${doneDays} complete day(s)`}
        </span>
      </div>
      <ul className="flex items-center justify-between gap-1.5">
        {days.map(d => {
          const wd = new Date(`${d.date}T00:00:00`).toLocaleDateString(isArabic ? 'ar-EG' : 'en-US', { weekday: 'narrow' });
          return (
            <li key={d.date} className="flex flex-col items-center gap-1.5 flex-1">
              <span
                className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold ${dot[d.status]}`}
                title={`${d.date} · ${label(d.status, isArabic)}`}
                aria-label={`${d.date}: ${label(d.status, isArabic)}`}
              >
                {d.status === 'done' ? '✓' : ''}
              </span>
              <span className="text-xs text-slate-500">{wd}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
