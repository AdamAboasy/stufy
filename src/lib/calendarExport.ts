/**
 * تصدير الخطة لتقويم الموبايل (ملف .ics بصيغة RFC 5545)
 * =======================================================
 * الجلسات في الخطة ليها يوم بس (YYYY-MM-DD) ومفيهاش ساعة بداية، فالتصدير
 * ما بيخترعش ساعة من عنده. الطالب بيختار واحد من اتنين:
 * - «يوم كامل»: حدث DATE من غير ساعة، والتنبيه قبلها بمدة بيختارها
 *   (مثلًا الليلة اللي قبلها ٧ مساءً = قبل منتصف الليل بـ٥ ساعات).
 * - «بساعة بداية»: كل جلسات اليوم بتتتابع من الساعة اللي اختارها،
 *   كل جلسة بمدتها الحقيقية وبينها وبين اللي بعدها ١٠ دقايق راحة.
 *
 * قرار المنطقة الزمنية: الوقت المؤقّت «عائم» (floating، من غير Z ومن غير
 * TZID)، يعني الساعة اللي اختارها الطالب بتفضل هي هي بتوقيت موبايله حتى
 * لو سافر، لأن دي عادة مذاكرة يومية مش موعد ثابت عالميًا. حدث اليوم
 * الكامل DATE أصلًا مالوش منطقة زمنية. الـDTSTAMP بس هو اللي UTC زي ما
 * RFC 5545 بيطلب.
 *
 * حدود معلنة: النطاق أسبوع (٧ أيام) أو شهر (٣٠) أو كل اللي جاي لحد ٦٠ يوم،
 * وسقف الأحداث ٢٠٠ حدث في الملف الواحد (الامتحان داخل في السقف)، والزيادة
 * بتتعد في `truncatedSessions` عشان الواجهة تقولها بصراحة. الجلسات اللي
 * خلصت أو فات يومها ما بتتصدرش، ويوم الامتحان بيتحط دايمًا لو لسه جاي
 * مهما كان النطاق، لأنه عدّ تنازلي مش جلسة. مفيش درجات ولا نتائج في أي
 * حدث: الاسم والوصف من المادة والدرس ونوع الجلسة ومدتها ورابط مصدر
 * الطالب نفسه لو حاطه.
 *
 * Pure module: unit-tested with node --test.
 */
import type { StudySession } from '../types/index.ts';
import { cairoTodayIso, isIsoDate } from './examCountdown.ts';
import { arabicMinutesLabel } from './printableWeek.ts';
import { kindStyles } from './sessionKind.ts';
import { parseSessionSourceUrl } from './sessionSource.ts';

export type CalendarRange = 'week' | 'month' | 'all';
export type CalendarMode = 'all-day' | 'timed';

/** أيام كل نطاق، شاملة النهارده */
export const CALENDAR_RANGE_DAYS: Record<CalendarRange, number> = {
  week: 7,
  month: 30,
  all: 60
};
/** سقف الأحداث في الملف الواحد، ويوم الامتحان داخل فيه */
export const MAX_CALENDAR_EVENTS = 200;
/** راحة بين جلسات اليوم الواحد في وضع ساعة البداية */
export const SESSION_GAP_MINUTES = 10;
/** ساعة بداية افتراضية لو اللي جت بايظة */
export const DEFAULT_START_TIME = '16:00';

const DAY_MS = 86_400_000;

const addDays = (iso: string, n: number): string =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/* ------------------------------------------------------------------ */
/* نص RFC 5545: هروب وطيّ أسطر من غير ما نكسر حرف عربي                */
/* ------------------------------------------------------------------ */

/**
 * هروب قيمة TEXT: الشرطة المائلة والفاصلة المنقوطة والفاصلة والسطر
 * الجديد. حروف التحكم التانية بتتشال، لأنها ممكن تبوّظ الملف كله عند
 * تطبيق التقويم.
 */
export const escapeIcsText = (value: unknown): string =>
  String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u2028\u2029\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');

const utf8Bytes = (codePoint: number): number =>
  codePoint < 0x80 ? 1 : codePoint < 0x800 ? 2 : codePoint < 0x10000 ? 3 : 4;

/**
 * طيّ سطر منطقي على ٧٥ بايت كحد أقصى للسطر الفيزيائي (RFC 5545 §3.1):
 * التكملة بتبدأ بمسافة واحدة، والحرف العربي (بايتين) ما بيتقسمش بين
 * سطرين. بيرجع الأسطر الفيزيائية من غير CRLF.
 */
export const foldIcsLine = (line: string): string[] => {
  const physical: string[] = [];
  let current = '';
  let bytes = 0;
  let budget = 75;
  for (const ch of String(line ?? '')) {
    const size = utf8Bytes(ch.codePointAt(0) ?? 0);
    if (bytes + size > budget && current) {
      physical.push(current);
      current = ' ';
      bytes = 1;
      budget = 75;
    }
    current += ch;
    bytes += size;
  }
  physical.push(current);
  return physical;
};

/* ------------------------------------------------------------------ */
/* تواريخ وأوقات بصيغة ICS                                              */
/* ------------------------------------------------------------------ */

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** 2026-12-21 تبقى 20261221 (قيمة DATE) */
const icsDate = (iso: string): string => iso.replace(/-/g, '');

/** لحظة UTC بصيغة DTSTAMP: 20261221T090000Z */
const icsStampUtc = (d: Date): string =>
  `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}` +
  `T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`;

/** دقايق من منتصف الليل ممكن تعدي اليوم: بنرجع التاريخ والساعة العائمة */
const icsFloating = (iso: string, minutesFromMidnight: number): string => {
  const dayOffset = Math.floor(minutesFromMidnight / 1440);
  const within = minutesFromMidnight - dayOffset * 1440;
  return `${icsDate(addDays(iso, dayOffset))}T${pad2(Math.floor(within / 60))}${pad2(within % 60)}00`;
};

/** «16:30» تبقى ٩٩٠ دقيقة، والبايظ null */
export const parseStartTime = (value: unknown): number | null => {
  if (typeof value !== 'string') return null;
  const m = value.trim().match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** مدة تنبيه قبل الحدث بصيغة TRIGGER، وnull لو مفيش تنبيه */
const icsTrigger = (minutesBefore: unknown): string | null => {
  if (minutesBefore === null || minutesBefore === undefined) return null;
  const n = Number(minutesBefore);
  if (!Number.isFinite(n) || n < 0) return null;
  const minutes = Math.min(7 * 1440, Math.round(n));
  if (minutes === 0) return 'PT0S';
  if (minutes % 1440 === 0) return `-P${minutes / 1440}D`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours && rest) return `-PT${hours}H${rest}M`;
  return hours ? `-PT${hours}H` : `-PT${rest}M`;
};

/**
 * هوية حدث ثابتة: نفس الجلسة في نفس الخطة بتطلع بنفس UID كل مرة، حتى لو
 * يومها اتغيّر، فتطبيق تقويم بيفهم UID يقدر يحدّث بدل ما يكرر. الهاش
 * FNV-1a مزدوج على بايتات UTF-8، والناتج ASCII نضيف مهما كان الـid.
 */
const stableUid = (seed: string): string => {
  const bytes = new TextEncoder().encode(seed);
  const hash = (init: number): string => {
    let h = init >>> 0;
    for (const b of bytes) {
      h ^= b;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
  };
  return `ssp-${hash(0x811c9dc5)}${hash(0x01000193)}@smart-study-planner`;
};

/** مدة جلسة نضيفة: البايظة أو الصفر بتبقى نص ساعة معلنة في الوصف */
const cleanDuration = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.min(12 * 60, Math.max(5, Math.round(n))) : 30;
};

// سقف لكل نص داخل الحدث: عنوان بايظ ضخم ما يكبّرش الملف بلا حد
const cleanText = (value: unknown, max = 200): string =>
  typeof value === 'string' ? [...value.trim()].slice(0, max).join('') : '';

/* ------------------------------------------------------------------ */
/* بناء الملف                                                           */
/* ------------------------------------------------------------------ */

export interface CalendarExportOptions {
  /** النهارده YYYY-MM-DD؛ لو بايظ بنحسبه بتوقيت القاهرة */
  today?: string;
  range?: CalendarRange;
  mode?: CalendarMode;
  /** ساعة بداية وضع «بساعة» بصيغة HH:MM بتوقيت موبايل الطالب */
  startTime?: string;
  /** تنبيه قبل كل جلسة بالدقايق، وnull يعني من غير تنبيه */
  reminderMinutesBefore?: number | null;
  /** يوم الامتحان YYYY-MM-DD، بيتحط دايمًا لو لسه جاي */
  examDate?: string | null;
  /** اسم الامتحان لو معروف، وإلا اسم المادة */
  examLabelAr?: string;
  examLabelEn?: string;
  /** هوية الخطة، داخلة في UID عشان خطتين ما يتصادموش في تقويم واحد */
  planId?: string;
  /** مادة الخطة لما الجلسة نفسها مفيهاش اسم مادة */
  defaultSubjectAr?: string;
  isArabic?: boolean;
  /** لحظة التصدير للـDTSTAMP، وبتتاخد دلوقتي لو ما اتبعتتش */
  now?: Date | number | string;
}

export interface CalendarExportResult {
  /** محتوى الملف كله، أسطر CRLF وآخره CRLF */
  ics: string;
  sessionCount: number;
  /** جلسات + امتحان، وهو اللي بيقارن بالسقف */
  eventCount: number;
  examIncluded: boolean;
  rangeStart: string;
  rangeEnd: string;
  mode: CalendarMode;
  /** ساعة البداية اللي اتستخدمت فعلًا بعد التنضيف */
  startTime: string;
  /** جلسات مؤهلة في النطاق ما دخلتش عشان سقف الـ٢٠٠ */
  truncatedSessions: number;
  /** جلسات خلصت أو فات يومها فما اتصدرتش */
  skippedPastOrDone: number;
  /** جلسات تاريخها بايظ أو id مكرر */
  skippedInvalid: number;
  isEmpty: boolean;
}

export const buildCalendarExport = (
  sessions: StudySession[] | null | undefined,
  opts: CalendarExportOptions = {}
): CalendarExportResult => {
  if (!opts || typeof opts !== 'object') opts = {};
  const ar = opts.isArabic !== false;
  const today = isIsoDate(opts.today) ? opts.today : cairoTodayIso();
  const range: CalendarRange =
    opts.range === 'week' || opts.range === 'month' || opts.range === 'all'
      ? opts.range
      : 'month';
  const rangeEnd = today ? addDays(today, CALENDAR_RANGE_DAYS[range] - 1) : '';
  const mode: CalendarMode = opts.mode === 'timed' ? 'timed' : 'all-day';
  const startMinutes = parseStartTime(opts.startTime) ?? parseStartTime(DEFAULT_START_TIME)!;
  const startTime = `${pad2(Math.floor(startMinutes / 60))}:${pad2(startMinutes % 60)}`;
  const trigger = icsTrigger(opts.reminderMinutesBefore);
  const planSeed = cleanText(opts.planId) || 'plan';

  const nowDate = opts.now instanceof Date ? opts.now : new Date(opts.now ?? Date.now());
  const stamp = icsStampUtc(Number.isNaN(nowDate.getTime()) ? new Date() : nowDate);

  let skippedPastOrDone = 0;
  let skippedInvalid = 0;
  const seenIds = new Set<string>();
  const eligible: { session: StudySession; index: number }[] = [];
  (Array.isArray(sessions) ? sessions : []).forEach((session, index) => {
    if (!session || !isIsoDate(session.date)) {
      skippedInvalid++;
      return;
    }
    const id = cleanText(session.id);
    if (id) {
      if (seenIds.has(id)) {
        skippedInvalid++;
        return;
      }
      seenIds.add(id);
    }
    if (session.isCompleted || !today || session.date < today) {
      skippedPastOrDone++;
      return;
    }
    if (session.date > rangeEnd) return; // بره النطاق المختار، مش غلطة
    eligible.push({ session, index });
  });
  // ترتيب اليوم، وجوّه اليوم ترتيب الخطة نفسه زي ما هو
  eligible.sort(
    (a, b) => a.session.date.localeCompare(b.session.date) || a.index - b.index
  );

  const examDate = isIsoDate(opts.examDate) ? opts.examDate : '';
  const examIncluded = Boolean(examDate && today && examDate >= today);
  const sessionCap = MAX_CALENDAR_EVENTS - (examIncluded ? 1 : 0);
  const taken = eligible.slice(0, sessionCap);
  const truncatedSessions = eligible.length - taken.length;

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Smart Study Planner//SSP Calendar Export//AR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(ar ? 'خطة المذاكرة SSP' : 'SSP study plan')}`
  ];

  const pushEvent = (eventLines: string[]) => {
    for (const line of eventLines) lines.push(...foldIcsLine(line));
  };

  const alarm = (summary: string, eventTrigger: string | null): string[] =>
    eventTrigger
      ? [
          'BEGIN:VALARM',
          'ACTION:DISPLAY',
          `DESCRIPTION:${escapeIcsText(summary)}`,
          `TRIGGER:${eventTrigger}`,
          'END:VALARM'
        ]
      : [];

  // مؤشر ساعة كل يوم في وضع «بساعة»: الجلسات بتتتابع من ساعة البداية
  const dayCursor = new Map<string, number>();

  for (const { session, index } of taken) {
    const duration = cleanDuration(session.durationMinutes);
    const subjectAr = cleanText(session.subjectNameAr, 80) || cleanText(opts.defaultSubjectAr, 80);
    const titleAr =
      cleanText(session.titleAr) || cleanText(session.title) ||
      cleanText(session.chapterTitleAr) || 'جلسة مذاكرة';
    const titleEn =
      cleanText(session.title) || cleanText(session.titleAr) ||
      cleanText(session.chapterTitle) || 'Study session';
    const summary = ar
      ? subjectAr && !titleAr.startsWith(subjectAr)
        ? `${subjectAr}: ${titleAr}`
        : titleAr
      : titleEn;
    const kind = kindStyles(session.kind);

    const description: string[] = [
      ar
        ? `نوع الجلسة: ${kind.labelAr}`
        : `Session type: ${kind.labelEn}`,
      ar
        ? `المدة: ${arabicMinutesLabel(duration)}`
        : `Duration: ${duration} min`
    ];
    const pageFrom = Number(session.pageFrom);
    const pageTo = Number(session.pageTo);
    if (Number.isInteger(pageFrom) && pageFrom > 0 && Number.isInteger(pageTo) && pageTo >= pageFrom) {
      description.push(
        ar ? `الصفحات: من ${pageFrom} لـ${pageTo}` : `Pages: ${pageFrom} to ${pageTo}`
      );
    }
    // رابط مصدر الطالب نفسه بس، وبعد نفس تحقق sessionSource: رابط
    // javascript أو محلي ما بيدخلش الملف أصلًا
    const source = session.sourceUrl ? parseSessionSourceUrl(session.sourceUrl) : null;
    if (source?.ok) {
      description.push(ar ? `مصدر الدرس: ${source.url}` : `Lesson source: ${source.url}`);
    }
    description.push(
      ar
        ? 'من خطة مذاكرتك في مخطط الدراسة الذكي SSP'
        : 'From your study plan in Smart Study Planner SSP'
    );

    const idSeed = cleanText(session.id) || `${session.date}|${titleAr}|${index}`;
    const event: string[] = [
      'BEGIN:VEVENT',
      `UID:${stableUid(`${planSeed}|session|${idSeed}`)}`,
      `DTSTAMP:${stamp}`
    ];
    if (mode === 'timed') {
      const start = dayCursor.get(session.date) ?? startMinutes;
      const end = start + duration;
      dayCursor.set(session.date, end + SESSION_GAP_MINUTES);
      event.push(
        `DTSTART:${icsFloating(session.date, start)}`,
        `DTEND:${icsFloating(session.date, end)}`,
        'TRANSP:OPAQUE'
      );
    } else {
      event.push(
        `DTSTART;VALUE=DATE:${icsDate(session.date)}`,
        `DTEND;VALUE=DATE:${icsDate(addDays(session.date, 1))}`,
        'TRANSP:TRANSPARENT'
      );
    }
    event.push(
      `SUMMARY:${escapeIcsText(summary)}`,
      `DESCRIPTION:${escapeIcsText(description.join('\n'))}`
    );
    if (source?.ok) event.push(`URL:${source.url}`);
    event.push('STATUS:CONFIRMED', 'SEQUENCE:0', ...alarm(summary, trigger), 'END:VEVENT');
    pushEvent(event);
  }

  if (examIncluded) {
    const label = ar
      ? cleanText(opts.examLabelAr) || cleanText(opts.defaultSubjectAr, 80)
      : cleanText(opts.examLabelEn);
    const summary = ar
      ? label
        ? `يوم الامتحان: ${label}`
        : 'يوم الامتحان'
      : label
        ? `Exam day: ${label}`
        : 'Exam day';
    const daysLeft = Math.round(
      (Date.parse(`${examDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS
    );
    const description = ar
      ? [
          daysLeft === 0
            ? 'الامتحان النهارده. بالتوفيق.'
            : `وقت ما نزّلت الملف كان فاضل على الامتحان ${daysLeft} يوم.`,
          'من خطتك في مخطط الدراسة الذكي SSP'
        ].join('\n')
      : [
          daysLeft === 0
            ? 'The exam is today. Good luck.'
            : `When you downloaded this file, the exam was ${daysLeft} days away.`,
          'From your plan in Smart Study Planner SSP'
        ].join('\n');
    // تنبيه الامتحان قبلها بيوم لو الطالب مفعّل التنبيهات أصلًا،
    // ولو مختار من غير تنبيه بنحترم اختياره
    const examTrigger = trigger ? '-P1D' : null;
    pushEvent([
      'BEGIN:VEVENT',
      `UID:${stableUid(`${planSeed}|exam`)}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${icsDate(examDate)}`,
      `DTEND;VALUE=DATE:${icsDate(addDays(examDate, 1))}`,
      'TRANSP:TRANSPARENT',
      `SUMMARY:${escapeIcsText(summary)}`,
      `DESCRIPTION:${escapeIcsText(description)}`,
      'STATUS:CONFIRMED',
      'SEQUENCE:0',
      ...alarm(summary, examTrigger),
      'END:VEVENT'
    ]);
  }

  lines.push('END:VCALENDAR');

  return {
    ics: `${lines.join('\r\n')}\r\n`,
    sessionCount: taken.length,
    eventCount: taken.length + (examIncluded ? 1 : 0),
    examIncluded,
    rangeStart: today,
    rangeEnd,
    mode,
    startTime,
    truncatedSessions,
    skippedPastOrDone,
    skippedInvalid,
    isEmpty: taken.length === 0 && !examIncluded
  };
};

/** اسم ملف التنزيل، بالتاريخ عشان نسخ كذا مرة ما تتلخبطش */
export const calendarFileName = (today: string): string =>
  `ssp-study-plan-${isIsoDate(today) ? today : 'calendar'}.ics`;
