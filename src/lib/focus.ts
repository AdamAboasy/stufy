/**
 * منطق شاشة «ابدأ دلوقتي» — دوال نقية (بتتختبر بـ node --test).
 * الفكرة: نقلّل احتكاك البداية. الطالب يشوف جلسة واحدة بس، ويقدر يبدأ بـ ٥ دقايق.
 */
import type { StudySession } from '../types/index.ts';

export type DayPart = 'morning' | 'afternoon' | 'evening' | 'night';

export const dayPartOf = (hour: number): DayPart => {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 22) return 'evening';
  return 'night';
};

export const greeting = (hour: number, isArabic: boolean): string => {
  const part = dayPartOf(hour);
  const ar: Record<DayPart, string> = {
    morning: 'صباح الخير',
    afternoon: 'نهارك سعيد',
    evening: 'مساء الخير',
    night: 'ليلة هادية'
  };
  const en: Record<DayPart, string> = {
    morning: 'Good morning',
    afternoon: 'Good afternoon',
    evening: 'Good evening',
    night: 'Good night'
  };
  return (isArabic ? ar : en)[part];
};

/**
 * الجلسة اللي المفروض يبدأ بيها: أول جلسة ناقصة النهاردة،
 * وإلا أقدم جلسة متأخرة، وإلا أقرب جلسة جاية.
 */
export const pickNextSession = (
  sessions: StudySession[],
  today: string
): { session: StudySession; kind: 'today' | 'overdue' | 'upcoming' } | null => {
  const open = sessions.filter(s => !s.isCompleted);
  const todays = open.find(s => s.date === today);
  if (todays) return { session: todays, kind: 'today' };
  const overdue = open.filter(s => s.date < today).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (overdue) return { session: overdue, kind: 'overdue' };
  const upcoming = open.filter(s => s.date > today).sort((a, b) => a.date.localeCompare(b.date))[0];
  return upcoming ? { session: upcoming, kind: 'upcoming' } : null;
};

/** رسالة تشجيع هادية حسب تقدّم اليوم (من غير ضغط أو تأنيب) */
export const encouragement = (done: number, total: number, isArabic: boolean): string => {
  if (total === 0) return isArabic ? 'النهارده يوم راحة. استريح، بتستاهل.' : 'Rest day today. You earned it.';
  if (done >= total) return isArabic ? 'خلّصت يومك. فخور بيك 🌿' : 'Day done. Well done 🌿';
  if (done === 0) return isArabic ? 'خطوة صغيرة بتبدأ اليوم.' : 'One small step starts the day.';
  if (done / total >= 0.5) return isArabic ? 'عدّيت النص. كمّل بهدوء.' : 'Past halfway. Keep a calm pace.';
  return isArabic ? 'بداية حلوة. كمّل.' : 'Nice start. Keep going.';
};

/** مدة «ابدأ بخمس دقايق بس»: لو الجلسة أقصر من كده نفس مدتها */
export const MICRO_START_MINUTES = 5;
export const microMinutes = (sessionMinutes: number): number =>
  Math.max(1, Math.min(MICRO_START_MINUTES, Math.round(sessionMinutes) || MICRO_START_MINUTES));

export const formatClock = (totalSeconds: number): string => {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const m = Math.floor(s / 60);
  return `${`${m}`.padStart(2, '0')}:${`${s % 60}`.padStart(2, '0')}`;
};

/** الثواني المتبقية من موعد الانتهاء (بيعتمد على الساعة فمايتأثرش لو التاب اتأجّل) */
export const secondsLeft = (endsAt: number, now: number): number => Math.max(0, Math.ceil((endsAt - now) / 1000));

export type DayStatus = 'done' | 'partial' | 'missed' | 'rest' | 'today' | 'future';
export interface WeekDay { date: string; status: DayStatus }

const addDays = (iso: string, n: number): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * إيقاع آخر ٧ أيام (ينتهي النهاردة). «يوم راحة» محايد — مش بيتعدّ فشل.
 */
export const weekRhythm = (sessions: StudySession[], today: string): WeekDay[] => {
  const days: WeekDay[] = [];
  for (let i = 6; i >= 0; i--) {
    const date = addDays(today, -i);
    const day = sessions.filter(s => s.date === date);
    const done = day.filter(s => s.isCompleted).length;
    let status: DayStatus;
    if (date === today) status = day.length > 0 && done === day.length ? 'done' : done > 0 ? 'partial' : day.length === 0 ? 'rest' : 'today';
    else if (day.length === 0) status = 'rest';
    else if (done === day.length) status = 'done';
    else status = done > 0 ? 'partial' : 'missed';
    days.push({ date, status });
  }
  return days;
};

/* ------------------------------------------------------------------ */
/*  شرط «خلصت»: ما ينفعش تسجّل درس قبل نص وقته                          */
/* ------------------------------------------------------------------ */

/**
 * الثواني اللي لازم تعدّي على الطالب في الجلسة قبل ما زرار «خلّصت» يفتح.
 * نص المدة المخصّصة للدرس: درس ٤٠ دقيقة → ٢٠ دقيقة.
 */
export const finishUnlockSeconds = (sessionMinutes: number): number => {
  const minutes = Number(sessionMinutes);
  if (!Number.isFinite(minutes) || minutes <= 0) return 0;
  return Math.round(minutes * 60) / 2;
};

/** فتح الزرار ولا لأ: الوقت اللي قعد فيه فعلاً ضد نص المدة. */
export const canFinishSession = (elapsedSeconds: number, sessionMinutes: number): boolean =>
  Math.max(0, Math.floor(Number(elapsedSeconds) || 0)) >= finishUnlockSeconds(sessionMinutes);

/** كام ثانية باقية لحد ما الزرار يفتح (صفر = فتح خلاص). */
export const secondsToUnlock = (elapsedSeconds: number, sessionMinutes: number): number =>
  Math.max(0, finishUnlockSeconds(sessionMinutes) - Math.max(0, Math.floor(Number(elapsedSeconds) || 0)));

/** الوقت المتراكم في الجلسة عبر البدء/الإيقاف/الاستكمال. */
export const elapsedSeconds = (startedAt: number, now: number, pausedMs: number): number =>
  Math.max(0, Math.floor((now - startedAt - Math.max(0, pausedMs)) / 1000));

/* ------------------------------------------------------------------ */
/*  بريسيتس التركيز والراحة + حفظ المؤقت عبر الريفريش                    */
/* ------------------------------------------------------------------ */

export interface FocusPreset {
  id: 'pomodoro' | 'deep';
  focusMinutes: number;
  breakMinutes: number;
}

/** بومودورو كلاسيكي، وتركيز عميق للجلسات الطويلة */
export const FOCUS_PRESETS: FocusPreset[] = [
  { id: 'pomodoro', focusMinutes: 25, breakMinutes: 5 },
  { id: 'deep', focusMinutes: 50, breakMinutes: 10 }
];

/** راحة متناسبة مع طول التركيز: ٥ دقايق لكل ٢٥، بحد أدنى ٣ وأقصى ١٥ */
export const breakMinutesFor = (focusMinutes: number): number => {
  const m = Number(focusMinutes);
  if (!Number.isFinite(m) || m <= 0) return 5;
  return Math.min(15, Math.max(3, Math.round(m / 5)));
};

export type TimerPhase = 'idle' | 'running' | 'paused' | 'done';
export type TimerMode = 'focus' | 'break';

/**
 * لقطة المؤقت اللي بتتحفظ على الجهاز (localStorage) عشان الريفريش
 * أو قفل التاب ما يضيّعش الجلسة. كلها أرقام وسلاسل بسيطة.
 */
export interface TimerSnapshot {
  v: 1;
  sessionId: string;
  phase: Exclude<TimerPhase, 'idle'>;
  mode: TimerMode;
  /** موعد انتهاء الشريحة الحالية (ms) لو شغالة */
  endsAt: number;
  /** الثواني الباقية لو متوقفة */
  pausedLeft: number;
  /** طول الشريحة الحالية بالثواني (لشريط التقدم) */
  totalSeconds: number;
  /** وقت المذاكرة المتراكم قبل الشريحة الحالية (ms)، الراحة مش بتتحسب */
  studiedMs: number;
  /** بداية شريحة التركيز الشغالة (ms) أو null */
  segmentStartedAt: number | null;
  breakMinutes: number;
  micro: boolean;
  savedAt: number;
}

const SNAPSHOT_MAX_AGE_MS = 12 * 60 * 60 * 1000;

/** تحقق صارم من لقطة مقروءة من التخزين: أي حاجة مش مظبوطة ترجع null */
export const parseTimerSnapshot = (raw: string | null): TimerSnapshot | null => {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as Partial<TimerSnapshot>;
    if (o.v !== 1 || typeof o.sessionId !== 'string' || !o.sessionId) return null;
    if (!['running', 'paused', 'done'].includes(o.phase as string)) return null;
    if (!['focus', 'break'].includes(o.mode as string)) return null;
    const nums = [o.endsAt, o.pausedLeft, o.totalSeconds, o.studiedMs, o.breakMinutes, o.savedAt];
    if (!nums.every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0)) return null;
    if ((o.totalSeconds as number) <= 0 || (o.totalSeconds as number) > 4 * 3600) return null;
    if ((o.pausedLeft as number) > (o.totalSeconds as number)) return null;
    if ((o.breakMinutes as number) > 60) return null;
    // وقت مذاكرة متراكم أكتر من يوم مش لقطة حقيقية
    if ((o.studiedMs as number) > 24 * 3600 * 1000) return null;
    if (
      o.segmentStartedAt !== null &&
      (typeof o.segmentStartedAt !== 'number' ||
        !Number.isFinite(o.segmentStartedAt) ||
        o.segmentStartedAt < 0)
    ) return null;
    return {
      v: 1,
      sessionId: o.sessionId,
      phase: o.phase as TimerSnapshot['phase'],
      mode: o.mode as TimerMode,
      endsAt: o.endsAt as number,
      pausedLeft: o.pausedLeft as number,
      totalSeconds: o.totalSeconds as number,
      studiedMs: o.studiedMs as number,
      segmentStartedAt: o.segmentStartedAt ?? null,
      breakMinutes: o.breakMinutes as number,
      micro: o.micro === true,
      savedAt: o.savedAt as number
    };
  } catch {
    return null;
  }
};

export interface RestoredTimer {
  phase: Exclude<TimerPhase, 'idle'>;
  mode: TimerMode;
  endsAt: number;
  pausedLeft: number;
  totalSeconds: number;
  studiedMs: number;
  segmentStartedAt: number | null;
  breakMinutes: number;
  micro: boolean;
}

/**
 * استرجاع اللقطة عند فتح اللوحة:
 * - جلسة مختلفة أو لقطة قديمة (أكتر من ١٢ ساعة) بتترمي.
 * - شريحة خلصت وانت قافل بترجع «done» ووقت مذاكرتها بيتحسب لحد موعد انتهائها بس.
 */
export const restoreTimer = (
  snapshot: TimerSnapshot | null,
  sessionId: string | null,
  now: number
): RestoredTimer | null => {
  if (!snapshot || !sessionId || snapshot.sessionId !== sessionId) return null;
  if (now - snapshot.savedAt > SNAPSHOT_MAX_AGE_MS) return null;
  // لقطة محفوظة في المستقبل (ساعة جهاز اتلخبطت) ما تترجعش
  if (snapshot.savedAt - now > 5 * 60 * 1000) return null;
  const base: RestoredTimer = {
    phase: snapshot.phase,
    mode: snapshot.mode,
    endsAt: snapshot.endsAt,
    pausedLeft: snapshot.pausedLeft,
    totalSeconds: snapshot.totalSeconds,
    studiedMs: snapshot.studiedMs,
    segmentStartedAt: snapshot.segmentStartedAt,
    breakMinutes: snapshot.breakMinutes,
    micro: snapshot.micro
  };
  if (snapshot.phase === 'running' && snapshot.endsAt <= now) {
    const segmentMs =
      snapshot.mode === 'focus' && snapshot.segmentStartedAt !== null
        ? Math.max(0, snapshot.endsAt - snapshot.segmentStartedAt)
        : 0;
    return { ...base, phase: 'done', pausedLeft: 0, studiedMs: snapshot.studiedMs + segmentMs, segmentStartedAt: null };
  }
  return base;
};
