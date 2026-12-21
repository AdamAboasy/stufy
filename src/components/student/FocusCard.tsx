import React, { useEffect, useRef, useState } from 'react';
import { Check, Coffee, Pause, Play, RotateCcw, Sprout } from 'lucide-react';
import { track } from '../../lib/analytics';
import { PrayerBreaks } from './PrayerBreaks';
import type { StudySession } from '../../types';
import {
  FOCUS_PRESETS,
  breakMinutesFor,
  canFinishSession,
  encouragement,
  formatClock,
  greeting,
  microMinutes,
  parseTimerSnapshot,
  pickNextSession,
  restoreTimer,
  secondsLeft,
  secondsToUnlock,
  type TimerMode,
  type TimerPhase,
  type TimerSnapshot
} from '../../lib/focus';

interface FocusCardProps {
  /** عشان لقطة المؤقت ما تتخلطش بين طلبة على نفس الجهاز */
  studentId?: string;
  sessions: StudySession[];
  today: string;
  name: string;
  isArabic: boolean;
  onComplete: (session: StudySession) => void;
  /** بعد ما الطالب يقول «فهمت» والجلسة تتسجل: نفتح اختبار سريع لدرسها على طول */
  onFinished?: (session: StudySession) => void;
}

const storageKey = (studentId?: string): string =>
  studentId ? `ssp_focus_timer_v1:${encodeURIComponent(studentId)}` : 'ssp_focus_timer_v1';

const readSnapshot = (studentId?: string): TimerSnapshot | null => {
  try {
    return parseTimerSnapshot(window.localStorage.getItem(storageKey(studentId)));
  } catch {
    return null;
  }
};
const writeSnapshot = (studentId: string | undefined, snapshot: TimerSnapshot | null): void => {
  try {
    if (snapshot) window.localStorage.setItem(storageKey(studentId), JSON.stringify(snapshot));
    else window.localStorage.removeItem(storageKey(studentId));
  } catch {
    /* التخزين مقفول: المؤقت بيشتغل في الذاكرة عادي */
  }
};

/**
 * كارت «ابدأ دلوقتي»: جلسة واحدة، زرار كبير، ومؤقت هادي.
 * خيار «ابدأ ٥ دقايق بس» بيقلّل مقاومة البداية، وبريسيتس التركيز
 * (٢٥/٥ و٥٠/١٠) بيقسّموا الجلسة الطويلة لشرائح بينها راحة قصيرة.
 * المؤقت معتمد على الساعة وبيتحفظ على الجهاز، فالريفريش أو قفل
 * التاب ما بيضيّعش الجلسة، والراحة مش بتتحسب من وقت المذاكرة.
 */
export const FocusCard: React.FC<FocusCardProps> = ({ studentId, sessions, today, name, isArabic, onComplete, onFinished }) => {
  const next = pickNextSession(sessions, today);
  const todays = sessions.filter(s => s.date === today);
  const doneToday = todays.filter(s => s.isCompleted).length;

  const [phase, setPhase] = useState<TimerPhase>('idle');
  const [mode, setMode] = useState<TimerMode>('focus');
  const [endsAt, setEndsAt] = useState(0);
  const [pausedLeft, setPausedLeft] = useState(0);
  const [totalSeconds, setTotalSeconds] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [micro, setMicro] = useState(false);
  const [breakMinutes, setBreakMinutes] = useState(5);
  // وقت المذاكرة المتراكم قبل الشريحة الحالية (الراحة بره الحساب)
  const [studiedMs, setStudiedMs] = useState(0);
  const segmentStartedAt = useRef<number | null>(null);
  const activeId = useRef<string | null>(null);
  const restored = useRef(false);

  const resetTimer = () => {
    setPhase('idle');
    setMode('focus');
    setEndsAt(0);
    setPausedLeft(0);
    setTotalSeconds(0);
    setMicro(false);
    setStudiedMs(0);
    segmentStartedAt.current = null;
    activeId.current = null;
    writeSnapshot(studentId, null);
  };

  // استرجاع مؤقت محفوظ لنفس الجلسة مرة واحدة عند الفتح
  useEffect(() => {
    if (restored.current || !next) return;
    restored.current = true;
    const timer = restoreTimer(readSnapshot(studentId), next.session.id, Date.now());
    if (!timer) return;
    activeId.current = next.session.id;
    setPhase(timer.phase);
    setMode(timer.mode);
    setEndsAt(timer.endsAt);
    setPausedLeft(timer.pausedLeft);
    setTotalSeconds(timer.totalSeconds);
    setStudiedMs(timer.studiedMs);
    setBreakMinutes(timer.breakMinutes);
    setMicro(timer.micro);
    segmentStartedAt.current = timer.segmentStartedAt;
    setNow(Date.now());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next?.session.id]);

  // لو الجلسة المعروضة اتغيّرت (خلصت/اتبدّلت) نرجع للبداية
  useEffect(() => {
    if (next && activeId.current && activeId.current !== next.session.id) resetTimer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next?.session.id]);

  useEffect(() => {
    if (phase !== 'running') return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [phase]);

  const left = phase === 'running' ? secondsLeft(endsAt, now) : phase === 'paused' ? pausedLeft : 0;

  // نهاية الشريحة: وقت المذاكرة بيتراكم لحد موعد الانتهاء بس
  useEffect(() => {
    if (phase !== 'running' || left > 0) return;
    if (mode === 'focus' && segmentStartedAt.current !== null) {
      setStudiedMs(prev => prev + Math.max(0, endsAt - (segmentStartedAt.current as number)));
    }
    segmentStartedAt.current = null;
    setPausedLeft(0);
    setPhase('done');
  }, [phase, left, mode, endsAt]);

  // حفظ اللقطة مع كل تغيير حالة (مش كل ثانية)
  useEffect(() => {
    if (phase === 'idle' || !activeId.current) return;
    writeSnapshot(studentId, {
      v: 1,
      sessionId: activeId.current,
      phase,
      mode,
      endsAt,
      pausedLeft,
      totalSeconds,
      studiedMs,
      segmentStartedAt: segmentStartedAt.current,
      breakMinutes,
      micro,
      savedAt: Date.now()
    });
  }, [studentId, phase, mode, endsAt, pausedLeft, totalSeconds, studiedMs, breakMinutes, micro]);

  const startSegment = (minutes: number, segmentMode: TimerMode, isMicro: boolean, restMinutes: number) => {
    if (!next) return;
    const t = Date.now();
    activeId.current = next.session.id;
    setMicro(isMicro);
    setMode(segmentMode);
    setBreakMinutes(restMinutes);
    setTotalSeconds(minutes * 60);
    setNow(t);
    setEndsAt(t + minutes * 60_000);
    segmentStartedAt.current = segmentMode === 'focus' ? t : null;
    setPhase('running');
  };

  const start = (minutes: number, isMicro: boolean, restMinutes = breakMinutesFor(minutes)) => {
    if (!next) return;
    void track('session_started', { minutes, chapter: next.session.chapterTitle });
    startSegment(minutes, 'focus', isMicro, restMinutes);
  };

  const pause = () => {
    const t = Date.now();
    if (mode === 'focus' && segmentStartedAt.current !== null) {
      setStudiedMs(prev => prev + Math.max(0, t - (segmentStartedAt.current as number)));
      segmentStartedAt.current = null;
    }
    setPausedLeft(secondsLeft(endsAt, t));
    setPhase('paused');
  };

  const resume = () => {
    const t = Date.now();
    setNow(t);
    setEndsAt(t + pausedLeft * 1000);
    segmentStartedAt.current = mode === 'focus' ? t : null;
    setPhase('running');
  };

  /** فهمت: (١) الجلسة تتسجل مذاكرة أوتوماتيك، (٢) اختبار سريع للدرس يفتح على طول. */
  const finish = () => {
    if (!next || !canFinishSession(studiedSeconds, minutes)) return;
    onComplete(next.session);
    resetTimer();
    onFinished?.(next.session);
  };

  const hour = new Date().getHours();
  const title = next ? (isArabic ? next.session.titleAr : next.session.title) : '';
  const minutes = next?.session.durationMinutes || 40;
  const microMin = microMinutes(minutes);
  const ratio = phase === 'idle' || totalSeconds === 0 ? 0 : Math.min(1, 1 - left / totalSeconds);
  const studiedSeconds = Math.floor(
    (studiedMs +
      (phase === 'running' && mode === 'focus' && segmentStartedAt.current !== null
        ? Math.max(0, now - segmentStartedAt.current)
        : 0)) /
      1000
  );
  const canFinish = canFinishSession(studiedSeconds, minutes);
  const unlockLeft = secondsToUnlock(studiedSeconds, minutes);
  const remainingMinutes = Math.max(0, minutes - Math.ceil(studiedSeconds / 60));
  const R = 52;
  const C = 2 * Math.PI * R;

  const chip =
    next?.kind === 'overdue'
      ? (isArabic ? 'جلسة اتأجلت، من غير قلق، ابدأ بيها' : 'A postponed session, no worries, start here')
      : next?.kind === 'upcoming'
        ? (isArabic ? 'يومك خلص. تقدر تسبق بجلسة جاية' : 'Today is done. You can get ahead')
        : (isArabic ? 'جلستك الجاية' : 'Your next session');

  const timerLabel =
    phase === 'paused'
      ? (isArabic ? 'متوقف' : 'Paused')
      : phase === 'done'
        ? mode === 'break'
          ? (isArabic ? 'الراحة خلصت' : 'Break over')
          : (isArabic ? 'خلص الوقت' : "Time's up")
        : mode === 'break'
          ? (isArabic ? 'راحة' : 'Break')
          : (isArabic ? 'ركّز' : 'Focus');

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
            <div className="space-y-2.5 pt-1">
              <div className="flex flex-col sm:flex-row gap-2.5">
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
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label={isArabic ? 'بريسيتس التركيز' : 'Focus presets'}>
                <span className="text-xs text-[color:var(--fc-muted)]">{isArabic ? 'أو قسّمها:' : 'Or split it:'}</span>
                {FOCUS_PRESETS.filter(p => p.focusMinutes < minutes).map(p => (
                  <button
                    key={p.id}
                    onClick={() => start(p.focusMinutes, false, p.breakMinutes)}
                    className="focus-soft inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-bold"
                  >
                    {isArabic
                      ? `تركيز ${p.focusMinutes} د + راحة ${p.breakMinutes} د`
                      : `Focus ${p.focusMinutes} + break ${p.breakMinutes}`}
                  </button>
                ))}
              </div>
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
                <span className="text-xs text-[color:var(--fc-muted)]">{timerLabel}</span>
              </div>
            </div>

            <div className="flex flex-wrap justify-center gap-2">
              {phase === 'running' && (
                <button onClick={pause} className="focus-soft inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-bold">
                  <Pause aria-hidden="true" className="w-4 h-4" />
                  {isArabic ? 'إيقاف' : 'Pause'}
                </button>
              )}
              {phase === 'paused' && (
                <button onClick={resume} className="focus-start inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-bold">
                  <Play aria-hidden="true" className="w-4 h-4" />
                  {isArabic ? 'كمّل' : 'Resume'}
                </button>
              )}
              {phase === 'done' && mode === 'focus' && remainingMinutes > 0 && (
                <>
                  <button
                    onClick={() => startSegment(breakMinutes, 'break', false, breakMinutes)}
                    className="focus-soft inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-bold"
                  >
                    <Coffee aria-hidden="true" className="w-4 h-4" />
                    {isArabic ? `خد راحة ${breakMinutes} د` : `Take a ${breakMinutes} min break`}
                  </button>
                  <button
                    onClick={() => start(remainingMinutes, false)}
                    className="focus-soft inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-bold"
                  >
                    <RotateCcw aria-hidden="true" className="w-4 h-4" />
                    {isArabic ? `كمّل ${remainingMinutes} د على طول` : `Continue ${remainingMinutes} min`}
                  </button>
                </>
              )}
              {phase === 'done' && mode === 'break' && remainingMinutes > 0 && (
                <button
                  onClick={() => start(remainingMinutes, false)}
                  className="focus-start inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-bold"
                >
                  <Play aria-hidden="true" className="w-4 h-4" />
                  {isArabic ? `ارجع للجلسة (${remainingMinutes} د)` : `Back to the session (${remainingMinutes} min)`}
                </button>
              )}
              <button
                onClick={finish}
                disabled={!canFinish}
                aria-describedby={canFinish ? undefined : 'finish-locked-hint'}
                className="focus-start inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Check aria-hidden="true" className="w-4 h-4" />
                {isArabic ? 'فهمت' : 'I got it'}
              </button>
              <button
                onClick={resetTimer}
                className="focus-soft inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-bold"
              >
                <RotateCcw aria-hidden="true" className="w-4 h-4" />
                {isArabic ? 'إعادة' : 'Reset'}
              </button>
            </div>

            {!canFinish && (
              <p id="finish-locked-hint" className="max-w-[220px] text-center text-[11px] leading-snug text-[color:var(--fc-muted)]">
                {isArabic
                  ? `«فهمت» بيفتح بعد نص وقت الدرس (${Math.round(minutes / 2)} دقيقة)، وبعده اختبار سريع ٥ أسئلة. فاضل ${formatClock(unlockLeft)}.`
                  : `"I got it" opens at half the lesson time (${Math.round(minutes / 2)} min), then a quick 5-question quiz. ${formatClock(unlockLeft)} to go.`}
              </p>
            )}
          </div>
        )}
      </div>
      <PrayerBreaks
        studentId={studentId}
        isArabic={isArabic}
        focusMinutes={next ? minutes : 25}
        breakMinutes={phase === 'idle' ? breakMinutesFor(next ? minutes : 25) : breakMinutes}
      />
    </section>
  );
};
