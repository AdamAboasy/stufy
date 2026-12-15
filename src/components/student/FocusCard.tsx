import React, { useEffect, useRef, useState } from 'react';
import { Check, Pause, Play, RotateCcw, Sprout } from 'lucide-react';
import { track } from '../../lib/analytics';
import type { StudySession } from '../../types';
import {
  encouragement, formatClock, greeting, microMinutes, pickNextSession, secondsLeft
} from '../../lib/focus';

interface FocusCardProps {
  sessions: StudySession[];
  today: string;
  name: string;
  isArabic: boolean;
  onComplete: (session: StudySession) => void;
}

type Phase = 'idle' | 'running' | 'paused' | 'done';

/**
 * كارت «ابدأ دلوقتي»: جلسة واحدة، زرار كبير، ومؤقت هادي.
 * خيار «ابدأ ٥ دقايق بس» بيقلّل مقاومة البداية — وغالباً الطالب بيكمّل.
 * المؤقت معتمد على الساعة (مش عدّاد)، فمايتأخرش لو التاب اتأجّل في الخلفية.
 */
export const FocusCard: React.FC<FocusCardProps> = ({ sessions, today, name, isArabic, onComplete }) => {
  const next = pickNextSession(sessions, today);
  const todays = sessions.filter(s => s.date === today);
  const doneToday = todays.filter(s => s.isCompleted).length;

  const [phase, setPhase] = useState<Phase>('idle');
  const [endsAt, setEndsAt] = useState(0);
  const [pausedLeft, setPausedLeft] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [micro, setMicro] = useState(false);
  const activeId = useRef<string | null>(null);

  // لو الجلسة المعروضة اتغيّرت (خلصت/اتبدّلت) نرجع للبداية
  useEffect(() => {
    if (next && activeId.current && activeId.current !== next.session.id) {
      setPhase('idle');
      activeId.current = null;
    }
  }, [next?.session.id]);

  useEffect(() => {
    if (phase !== 'running') return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [phase]);

  const left = phase === 'running' ? secondsLeft(endsAt, now) : phase === 'paused' ? pausedLeft : 0;
  useEffect(() => {
    if (phase === 'running' && left <= 0) setPhase('done');
  }, [phase, left]);

  const start = (minutes: number, isMicro: boolean) => {
    if (!next) return;
    void track('session_started', { minutes, chapter: next.session.chapterTitle });
    activeId.current = next.session.id;
    setMicro(isMicro);
    const t = Date.now();
    setNow(t);
    setEndsAt(t + minutes * 60_000);
    setPhase('running');
  };
  const pause = () => {
    setPausedLeft(secondsLeft(endsAt, Date.now()));
    setPhase('paused');
  };
  const resume = () => {
    const t = Date.now();
    setNow(t);
    setEndsAt(t + pausedLeft * 1000);
    setPhase('running');
  };
  const finish = () => {
    if (next) onComplete(next.session);
    setPhase('idle');
    activeId.current = null;
  };

  const hour = new Date().getHours();
  const title = next ? (isArabic ? next.session.titleAr : next.session.title) : '';
  const minutes = next?.session.durationMinutes || 40;
  const microMin = microMinutes(minutes);
  const total = micro ? microMin * 60 : minutes * 60;
  const ratio = phase === 'idle' || total === 0 ? 0 : Math.min(1, 1 - left / total);
  const R = 52;
  const C = 2 * Math.PI * R;

  const chip =
    next?.kind === 'overdue'
      ? (isArabic ? 'جلسة اتأجلت، من غير قلق، ابدأ بيها' : 'A postponed session، no worries, start here')
      : next?.kind === 'upcoming'
        ? (isArabic ? 'يومك خلص. تقدر تسبق بجلسة جاية' : 'Today is done. You can get ahead')
        : (isArabic ? 'جلستك الجاية' : 'Your next session');

  return (
    <section
      className="focus-card rounded-3xl p-5 sm:p-7 relative overflow-hidden"
      aria-label={isArabic ? 'ابدأ المذاكرة' : 'Start studying'}
    >
      <div className="relative z-10 flex flex-col sm:flex-row sm:items-center gap-5 sm:gap-8">
        <div className="flex-1 min-w-0 space-y-3">
          <p className="text-sm sm:text-base font-semibold text-[color:var(--fc-muted)]">
            {greeting(hour, isArabic)} {name}
          </p>
          {next ? (
            <>
              <p className="text-xs text-[color:var(--fc-muted)]">{chip}</p>
              <h2 className="text-lg sm:text-2xl font-black leading-snug break-words text-[color:var(--fc-ink)]">{title}</h2>
              <p className="text-sm text-[color:var(--fc-muted)]">
                {minutes} {isArabic ? 'دقيقة' : 'min'} · {encouragement(doneToday, todays.length, isArabic)}
              </p>
            </>
          ) : (
            <h2 className="text-lg sm:text-2xl font-black leading-snug text-[color:var(--fc-ink)]">
              {todays.length > 0
                ? (isArabic ? 'خلّصت كل جلساتك. استريح 🌿' : 'All sessions done. Rest up 🌿')
                : (isArabic ? 'مفيش جلسات دلوقتي' : 'No sessions right now')}
            </h2>
          )}

          {next && phase === 'idle' && (
            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                onClick={() => start(minutes, false)}
                className="focus-start inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl text-base font-black"
              >
                <Play aria-hidden="true" className="w-5 h-5" />
                {isArabic ? `ابدأ دلوقتي (${minutes} د)` : `Start now (${minutes} min)`}
              </button>
              {minutes > microMin && (
                <button
                  onClick={() => start(microMin, true)}
                  className="focus-soft inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl text-sm font-bold"
                >
                  <Sprout aria-hidden="true" className="w-5 h-5" />
                  {isArabic ? `ابدأ ${microMin} دقايق بس` : `Just ${microMin} minutes`}
                </button>
              )}
            </div>
          )}
        </div>

        {next && phase !== 'idle' && (
          <div className="flex flex-col items-center gap-3 shrink-0">
            <div className="relative w-36 h-36" role="timer" aria-live="off">
              <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90" aria-hidden="true">
                <circle cx="60" cy="60" r={R} fill="none" stroke="var(--fc-track)" strokeWidth="8" />
                <circle
                  cx="60" cy="60" r={R} fill="none" stroke="var(--fc-ring)" strokeWidth="8" strokeLinecap="round"
                  strokeDasharray={C} strokeDashoffset={C * (1 - ratio)}
                  style={{ transition: 'stroke-dashoffset 0.5s linear' }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-3xl font-black font-mono tabular-nums text-[color:var(--fc-ink)]" dir="ltr">
                  {phase === 'done' ? '00:00' : formatClock(left)}
                </span>
                <span className="text-xs text-[color:var(--fc-muted)]">
                  {phase === 'paused' ? (isArabic ? 'متوقف' : 'Paused') : phase === 'done' ? (isArabic ? 'خلص الوقت' : "Time's up") : (isArabic ? 'ركّز' : 'Focus')}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap justify-center gap-2">
              {phase === 'running' && (
                <button onClick={pause} className="focus-soft inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-bold">
                  <Pause aria-hidden="true" className="w-4 h-4" />
                  {isArabic ? 'إيقاف' : 'Pause'}
                </button>
              )}
              {phase === 'paused' && (
                <button onClick={resume} className="focus-start inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-bold">
                  <Play aria-hidden="true" className="w-4 h-4" />
                  {isArabic ? 'كمّل' : 'Resume'}
                </button>
              )}
              {phase === 'done' && micro && minutes > microMin && (
                <button
                  onClick={() => start(minutes - microMin, false)}
                  className="focus-soft inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-bold"
                >
                  <RotateCcw aria-hidden="true" className="w-4 h-4" />
                  {isArabic ? `كمّل ${minutes - microMin} د` : `Continue ${minutes - microMin} min`}
                </button>
              )}
              <button onClick={finish} className="focus-start inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-bold">
                <Check aria-hidden="true" className="w-4 h-4" />
                {isArabic ? 'خلّصت الجلسة' : 'I finished'}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
