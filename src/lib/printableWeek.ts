/**
 * خطة الأسبوع القابلة للطباعة والمشاركة — منطق نقي (بيتختبر بـ node --test).
 * الأسبوع بيبدأ السبت (أسبوع المدرسة في مصر، نفس قاعدة tierGates.weekKey).
 * الطالب بيطبع الأسبوع ويعلّقه على الحيطة، أو يشاركه كنص.
 */
import type { StudySession } from '../types/index.ts';
import { kindStyles } from './sessionKind.ts';

/** أسماء الأيام بترتيب JS: 0=الأحد .. 6=السبت (نفس DAY_NAMES_AR في StudySetupWizard) */
export const DAY_NAMES_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export const DAY_NAMES_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

export const isIsoDate = (iso: unknown): iso is string => {
  if (typeof iso !== 'string' || !ISO_RE.test(iso)) return false;
  const ms = Date.parse(`${iso}T00:00:00Z`);
  // ٢٠٢٦-٠٢-٣١ شكله تاريخ بس مش تاريخ حقيقي (Date.parse بيحوّله ل٣ مارس)
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === iso;
};

const addDays = (iso: string, n: number): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** يوم الأسبوع 0=الأحد .. 6=السبت، من التاريخ نفسه من غير ما المنطقة الزمنية تلعب فيه */
export const weekdayOf = (iso: string): number => new Date(`${iso}T00:00:00Z`).getUTCDay();

/** سبت الأسبوع اللي التاريخ ده جواه */
export const weekStartOf = (iso: string): string => {
  if (!isIsoDate(iso)) return '';
  // السبت رقمه 6، فالإزاحة ليه 0 والأحد 1 ... والجمعة 6 (نفس tierGates.weekKey)
  return addDays(iso, -((weekdayOf(iso) + 1) % 7));
};

/** «٢٠ ديسمبر» بنفس تنسيق formatDateAr في planEngine (ar-EG) */
export const formatDayAr = (iso: string): string => {
  if (!isIsoDate(iso)) return iso || '';
  return new Date(`${iso}T00:00:00`).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' });
};

/** زي formatDayAr بس بالسنة: أسبوع بيعدّي حدود السنة ما يبقاش غامض */
export const formatDayArWithYear = (iso: string): string => {
  if (!isIsoDate(iso)) return iso || '';
  return new Date(`${iso}T00:00:00`).toLocaleDateString('ar-EG', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
};

/** «دقيقة/دقيقتين/٥ دقايق/٤٠ دقيقة» بصيغة عربية سليمة */
export const arabicMinutesLabel = (minutes: number): string => {
  const n = Number.isFinite(minutes) ? Math.max(0, Math.round(minutes)) : 0;
  if (n === 1) return 'دقيقة واحدة';
  if (n === 2) return 'دقيقتين';
  if (n >= 3 && n <= 10) return `${n} دقايق`;
  return `${n} دقيقة`;
};

// نص آمن للطباعة والمشاركة: سطر واحد بسقف، من غير حروف تحكم أو
// بايدي، فعنوان جلسة بايظ ما يزقّش سطر «خلصت» مزيف ولا يكبّر النص
const cleanText = (value: unknown, max: number): string =>
  typeof value === 'string'
    ? [...value.replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069\u2028\u2029\uFEFF]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()].slice(0, max).join('')
    : '';

const cleanMinutes = (value: unknown): number => {
  const n = Number(value);
  // جلسة أطول من يوم كامل بيانات بايظة، وInfinity كانت بتسمم الإجمالي كله
  return Number.isFinite(n) ? Math.min(24 * 60, Math.max(0, Math.round(n))) : 0;
};

export interface PrintableSession {
  id: string;
  subjectAr: string;
  titleAr: string;
  titleEn: string;
  kind: StudySession['kind'];
  minutes: number;
  done: boolean;
  /** فات معادها ولسه ما خلصتش */
  overdue: boolean;
}

export interface PrintableDay {
  date: string;
  weekday: number;
  dayNameAr: string;
  dayNameEn: string;
  dateLabelAr: string;
  isToday: boolean;
  /** يوم راحة معلن من الطالب ومفيش عليه جلسات */
  isRest: boolean;
  sessions: PrintableSession[];
  totalMinutes: number;
  doneCount: number;
}

export interface PrintableWeek {
  /** سبت الأسبوع وجمعته (YYYY-MM-DD)، وفاضيين لو مفيش تاريخ صالح أصلاً */
  start: string;
  end: string;
  days: PrintableDay[];
  totalSessions: number;
  doneSessions: number;
  overdueSessions: number;
  totalMinutes: number;
  /** مفيش ولا جلسة في الأسبوع ده كله */
  isEmpty: boolean;
}

const EMPTY_WEEK: PrintableWeek = {
  start: '', end: '', days: [], totalSessions: 0, doneSessions: 0,
  overdueSessions: 0, totalMinutes: 0, isEmpty: true
};

/**
 * بيختار الأسبوع اللي يطبع: أسبوع النهارده لو فيه جلسات، وإلا أسبوع أقرب
 * جلسة جاية (خطة لسه هتبدأ)، وإلا أسبوع آخر جلسة (خطة خلصت)، وإلا
 * أسبوع النهارده فاضي زي ما هو.
 */
export const buildPrintableWeek = (
  sessions: StudySession[],
  today: string,
  opts: { daysOff?: number[]; defaultSubjectAr?: string } = {}
): PrintableWeek => {
  // تكرار الـid (بيانات بايظة) ما يطبعش الجلسة مرتين ولا يعمل key مكرر
  const seenIds = new Set<string>();
  const valid = (Array.isArray(sessions) ? sessions : []).filter(s => {
    if (!s || !isIsoDate(s.date)) return false;
    if (typeof s.id === 'string' && s.id) {
      if (seenIds.has(s.id)) return false;
      seenIds.add(s.id);
    }
    return true;
  });
  const anchorToday = isIsoDate(today) ? today : '';
  let start = anchorToday ? weekStartOf(anchorToday) : '';
  const inWeek = (weekStart: string) =>
    valid.some(s => s.date >= weekStart && s.date <= addDays(weekStart, 6));

  if (!start || !inWeek(start)) {
    const upcoming = anchorToday
      ? valid.filter(s => s.date > anchorToday).sort((a, b) => a.date.localeCompare(b.date))[0]
      : undefined;
    const last = [...valid].sort((a, b) => b.date.localeCompare(a.date))[0];
    const pick = upcoming || last;
    if (pick) start = weekStartOf(pick.date);
    else if (!start) return { ...EMPTY_WEEK, days: [] };
  }

  const daysOff = new Set((Array.isArray(opts?.daysOff) ? opts.daysOff : []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6));
  const days: PrintableDay[] = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(start, i);
    const weekday = weekdayOf(date);
    const daySessions = valid
      .filter(s => s.date === date)
      .map<PrintableSession>(s => ({
        id: s.id,
        subjectAr: cleanText(s.subjectNameAr, 80) || cleanText(opts?.defaultSubjectAr, 80),
        titleAr: cleanText(s.titleAr, 200) || cleanText(s.title, 200),
        titleEn: cleanText(s.title, 200) || cleanText(s.titleAr, 200),
        kind: s.kind,
        minutes: cleanMinutes(s.durationMinutes),
        done: Boolean(s.isCompleted),
        overdue: Boolean(anchorToday) && date < anchorToday && !s.isCompleted
      }));
    days.push({
      date,
      weekday,
      dayNameAr: DAY_NAMES_AR[weekday],
      dayNameEn: DAY_NAMES_EN[weekday],
      dateLabelAr: formatDayAr(date),
      isToday: date === anchorToday,
      isRest: daySessions.length === 0 && daysOff.has(weekday),
      sessions: daySessions,
      totalMinutes: daySessions.reduce((sum, s) => sum + s.minutes, 0),
      doneCount: daySessions.filter(s => s.done).length
    });
  }

  const all = days.flatMap(d => d.sessions);
  return {
    start,
    end: addDays(start, 6),
    days,
    totalSessions: all.length,
    doneSessions: all.filter(s => s.done).length,
    overdueSessions: all.filter(s => s.overdue).length,
    totalMinutes: all.reduce((sum, s) => sum + s.minutes, 0),
    isEmpty: all.length === 0
  };
};

/**
 * نص مشاركة الأسبوع (واتساب / مشاركة النظام): سطر لكل يوم،
 * ✓ للي خلص و☐ للي لسه، والمتأجلة مكتوبة صراحة من غير تأنيب.
 */
export const weeklyShareText = (
  week: PrintableWeek,
  opts: { studentName?: string; stageLabel?: string; isArabic: boolean }
): string => {
  const ar = Boolean(opts?.isArabic);
  const safeWeek: PrintableWeek =
    week && Array.isArray(week.days) ? week : { ...EMPTY_WEEK, days: [] };
  const who = [cleanText(opts?.studentName, 80), cleanText(opts?.stageLabel, 80)].filter(Boolean).join(' · ');
  const crossesYear =
    safeWeek.start && safeWeek.end && safeWeek.start.slice(0, 4) !== safeWeek.end.slice(0, 4);
  const range = safeWeek.start
    ? ar
      ? crossesYear
        ? `من ${formatDayArWithYear(safeWeek.start)} لـ${formatDayArWithYear(safeWeek.end)}`
        : `من ${formatDayAr(safeWeek.start)} لـ${formatDayAr(safeWeek.end)}`
      : `${safeWeek.start} to ${safeWeek.end}`
    : '';
  const lines: string[] = [
    ar ? `خطة الأسبوع${range ? ` (${range})` : ''}` : `Weekly plan${range ? ` (${range})` : ''}`
  ];
  if (who) lines.push(who);
  if (safeWeek.isEmpty) {
    lines.push(ar ? 'الأسبوع ده مفيهوش جلسات مذاكرة.' : 'No study sessions this week.');
    return lines.join('\n');
  }
  for (const day of safeWeek.days) {
    const head = ar
      ? `${day.dayNameAr} ${day.dateLabelAr}${day.isToday ? ' (النهارده)' : ''}`
      : `${day.dayNameEn} ${day.date}${day.isToday ? ' (today)' : ''}`;
    lines.push('', head);
    if (day.sessions.length === 0) {
      lines.push(ar ? (day.isRest ? 'يوم راحة' : 'مفيش جلسات') : day.isRest ? 'Rest day' : 'No sessions');
      continue;
    }
    for (const s of day.sessions) {
      const kind = kindStyles(s.kind);
      const title = ar ? s.titleAr : s.titleEn;
      const subject = ar && s.subjectAr ? `${s.subjectAr}: ` : '';
      const mark = s.done ? '✓' : '☐';
      const late = s.overdue ? (ar ? ' · متأجلة' : ' · postponed') : '';
      lines.push(
        `${mark} ${subject}${title} (${ar ? kind.labelAr : kind.labelEn} · ${ar ? arabicMinutesLabel(s.minutes) : `${s.minutes} min`})${late}`
      );
    }
  }
  lines.push(
    '',
    ar
      ? `خلص ${safeWeek.doneSessions} من ${safeWeek.totalSessions} جلسة · ${arabicMinutesLabel(safeWeek.totalMinutes)} في الأسبوع`
      : `${safeWeek.doneSessions} of ${safeWeek.totalSessions} sessions done · ${safeWeek.totalMinutes} min this week`
  );
  return lines.join('\n');
};
