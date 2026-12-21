import React from 'react';
import { Flame } from 'lucide-react';
import { weekRhythm, type DayStatus } from '../../lib/focus';
import { computeStreak, streakMessage } from '../../lib/streak';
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
    future: ar ? 'لسه جاي' : 'upcoming'
  })[s];

/** آخر ٧ أيام بشكل لطيف: الراحة محايدة، والمتأجل مش بنلومه */
export const WeekRhythm: React.FC<{
  sessions: StudySession[];
  today: string;
  isArabic: boolean;
  /** أيام الراحة الأسبوعية (0=حد .. 6=سبت): محايدة في السلسلة */
  daysOff?: number[];
}> = ({ sessions, today, isArabic, daysOff = [] }) => {
  const days = weekRhythm(sessions, today);
  const streak = computeStreak(sessions, today, daysOff);
  const doneDays = days.filter(d => d.status === 'done').length;
  return (
    <section className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4" aria-label={isArabic ? 'إيقاع الأسبوع' : 'Weekly rhythm'}>
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-bold text-slate-900">{isArabic ? 'أسبوعك' : 'Your week'}</h2>
        <span className="text-xs text-slate-500">
          {isArabic ? `${doneDays} من ٧ أيام` : `${doneDays} of 7 days`}
        </span>
      </div>
      <p className="flex items-center gap-1.5 text-sm font-bold text-slate-900 mb-1">
        <Flame aria-hidden="true" className={`w-4 h-4 ${streak.current > 0 ? 'text-amber-600' : 'text-slate-500'}`} />
        {streakMessage(streak, isArabic)}
      </p>
      {streak.freezeUsed && streak.freezeDate && (
        <p className="text-xs text-slate-500 mb-3">
          {isArabic
            ? `التجميد حمى سلسلتك يوم ${new Date(`${streak.freezeDate}T00:00:00`).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' })}، فاليوم الفايت ما كسرهاش.`
            : `A freeze covered ${new Date(`${streak.freezeDate}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}, so the missed day did not break it.`}
        </p>
      )}
      <ul className="flex items-center justify-between gap-1.5">
        {days.map(d => {
          const wd = new Date(`${d.date}T00:00:00`).toLocaleDateString(isArabic ? 'ar-EG' : 'en-US', { weekday: 'narrow' });
          return (
            <li key={d.date} className="flex flex-col items-center gap-1.5 flex-1">
              <span
                role="img"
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
