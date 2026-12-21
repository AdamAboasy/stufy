/**
 * مواقيت صلاة تقريبية محسوبة على الجهاز، من غير موقع ومن غير شبكة.
 *
 * الطريقة: زوايا الهيئة المصرية العامة للمساحة (فجر 19.5، عشاء 17.5)
 * وعصر بمعامل ظل 1، على إحداثيات تقريبية لعاصمة المحافظة اللي الطالب
 * بيختارها بنفسه. التوقيت الصيفي من منطقة Africa/Cairo عبر Intl.
 *
 * دي مواقيت تقريبية لتنظيم راحة المذاكرة بس، وممكن تفرق دقايق عن
 * المواقيت الرسمية حسب مكان الطالب جوّه المحافظة. مش مرجع شرعي
 * ولا بديل عن مواقيت المسجد أو الجهة الرسمية.
 */

export type PrayerName = 'fajr' | 'sunrise' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

/** الصلوات الخمس بس، الشروق علامة وقت مش صلاة فمش «الصلاة الجاية» */
export const PRAYER_ORDER: PrayerName[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
const NEXT_ORDER: PrayerName[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

export const PRAYER_LABELS: Record<PrayerName, { ar: string; en: string }> = {
  fajr: { ar: 'الفجر', en: 'Fajr' },
  sunrise: { ar: 'الشروق', en: 'Sunrise' },
  dhuhr: { ar: 'الظهر', en: 'Dhuhr' },
  asr: { ar: 'العصر', en: 'Asr' },
  maghrib: { ar: 'المغرب', en: 'Maghrib' },
  isha: { ar: 'العشاء', en: 'Isha' }
};

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface GovernoratePreset extends Coordinates {
  id: string;
  nameAr: string;
  nameEn: string;
}

/** إحداثيات تقريبية لعواصم المحافظات، مش موقع الطالب */
export const GOVERNORATES: GovernoratePreset[] = [
  { id: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', latitude: 30.0444, longitude: 31.2357 },
  { id: 'alexandria', nameAr: 'الإسكندرية', nameEn: 'Alexandria', latitude: 31.2001, longitude: 29.9187 },
  { id: 'giza', nameAr: 'الجيزة', nameEn: 'Giza', latitude: 30.0131, longitude: 31.2089 },
  { id: 'mansoura', nameAr: 'المنصورة', nameEn: 'Mansoura', latitude: 31.0409, longitude: 31.3785 },
  { id: 'tanta', nameAr: 'طنطا', nameEn: 'Tanta', latitude: 30.7865, longitude: 31.0004 },
  { id: 'assiut', nameAr: 'أسيوط', nameEn: 'Assiut', latitude: 27.1809, longitude: 31.1837 },
  { id: 'luxor', nameAr: 'الأقصر', nameEn: 'Luxor', latitude: 25.6872, longitude: 32.6396 },
  { id: 'aswan', nameAr: 'أسوان', nameEn: 'Aswan', latitude: 24.0889, longitude: 32.8998 },
  { id: 'port-said', nameAr: 'بورسعيد', nameEn: 'Port Said', latitude: 31.2653, longitude: 32.3019 },
  { id: 'ismailia', nameAr: 'الإسماعيلية', nameEn: 'Ismailia', latitude: 30.5965, longitude: 32.2715 }
];

export const DEFAULT_GOVERNORATE_ID = 'cairo';

export const governorateById = (id: unknown): GovernoratePreset =>
  GOVERNORATES.find(g => g.id === id) ?? GOVERNORATES[0];

/* ------------------------------------------------------------------ */
/*  إعداد الطالب: اختياري ومحلي على الجهاز بس                            */
/* ------------------------------------------------------------------ */

export interface PrayerSettings {
  enabled: boolean;
  governorateId: string;
}

export const DEFAULT_PRAYER_SETTINGS: PrayerSettings = {
  enabled: false,
  governorateId: DEFAULT_GOVERNORATE_ID
};

/** مفتاح لكل طالب لوحده، ومن غير id مفيش مفتاح مشترك يخلط طلبة */
export const prayerSettingsKey = (studentId: string | undefined | null): string | null => {
  const id = typeof studentId === 'string' ? studentId.trim() : '';
  return id ? `ssp_prayer_breaks_v1:${encodeURIComponent(id)}` : null;
};

/** أي بيانات بايظة ترجع للافتراضي: مقفول، والقاهرة */
export const parsePrayerSettings = (raw: string | null): PrayerSettings => {
  if (!raw) return { ...DEFAULT_PRAYER_SETTINGS };
  try {
    const o = JSON.parse(raw) as Partial<PrayerSettings>;
    return {
      enabled: o.enabled === true,
      governorateId: governorateById(o.governorateId).id
    };
  } catch {
    return { ...DEFAULT_PRAYER_SETTINGS };
  }
};

/* ------------------------------------------------------------------ */
/*  حساب الشمس                                                         */
/* ------------------------------------------------------------------ */

const DEG = Math.PI / 180;
const sinDeg = (d: number): number => Math.sin(d * DEG);
const cosDeg = (d: number): number => Math.cos(d * DEG);
const tanDeg = (d: number): number => Math.tan(d * DEG);
const asinDeg = (x: number): number => Math.asin(x) / DEG;
const acosDeg = (x: number): number => Math.acos(x) / DEG;
const atanDeg = (x: number): number => Math.atan(x) / DEG;
const atan2Deg = (y: number, x: number): number => Math.atan2(y, x) / DEG;

const fixAngle = (a: number): number => ((a % 360) + 360) % 360;
const fixHour = (h: number): number => ((h % 24) + 24) % 24;

const validCoordinates = (coords: Coordinates | null | undefined): coords is Coordinates =>
  !!coords &&
  Number.isFinite(coords.latitude) &&
  Number.isFinite(coords.longitude) &&
  coords.latitude >= -90 &&
  coords.latitude <= 90 &&
  coords.longitude >= -180 &&
  coords.longitude <= 180;

/** تاريخ ISO حقيقي بس: 2026-02-30 بايظ مش بيتحوّل لليوم اللي بعده */
const parseDateIso = (dateIso: string): { year: number; month: number; day: number } | null => {
  if (typeof dateIso !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) return null;
  return { year, month, day };
};

const addDaysIso = (dateIso: string, n: number): string | null => {
  const p = parseDateIso(dateIso);
  if (!p) return null;
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day + n));
  return d.toISOString().slice(0, 10);
};

/**
 * فرق Africa/Cairo عن UTC بالدقايق في اليوم ده، من Intl فالتوقيت
 * الصيفي بيتحسب بقواعد المنطقة نفسها. بنقيس عند ظهر UTC: انتقالات
 * مصر عند نص الليل، فكل مواقيت اليوم على نفس الفرق.
 */
export const cairoOffsetMinutes = (dateIso: string): number | null => {
  const p = parseDateIso(dateIso);
  if (!p) return null;
  try {
    const noonUtc = Date.UTC(p.year, p.month - 1, p.day, 12, 0, 0);
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Cairo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(new Date(noonUtc));
    const get = (type: string): number => Number(parts.find(part => part.type === type)?.value);
    const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
    if (!Number.isFinite(asUtc)) return null;
    return Math.round((asUtc - noonUtc) / 60_000);
  } catch {
    return null;
  }
};

/** تاريخ اليوم بتوقيت القاهرة لأي لحظة، مهما كانت منطقة جهاز الطالب */
export const cairoDateIso = (now: Date): string | null => {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Cairo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(now);
    const get = (type: string): string => parts.find(part => part.type === type)?.value ?? '';
    const iso = `${get('year')}-${get('month')}-${get('day')}`;
    return parseDateIso(iso) ? iso : null;
  } catch {
    return null;
  }
};

export interface PrayerDay {
  date: string;
  /** لحظة كل وقت، والعرض بتوقيت Africa/Cairo */
  times: Record<PrayerName, Date>;
  /** دقايق من نص ليل القاهرة، للعرض والمقارنة */
  minutes: Record<PrayerName, number>;
}

/**
 * مواقيت يوم واحد. الشمس: ميلها ومعادلة الوقت من اليوم اليولياني،
 * وبعدين زاوية كل وقت تحت/فوق الأفق. فجر 19.5 وعشاء 17.5 (الهيئة
 * المصرية)، شروق ومغرب عند 0.833 تحت الأفق، وعصر ظل 1.
 */
export const prayerTimesForDate = (
  dateIso: string,
  coords: Coordinates
): PrayerDay | null => {
  const p = parseDateIso(dateIso);
  if (!p || !validCoordinates(coords)) return null;
  const offset = cairoOffsetMinutes(dateIso);
  if (offset === null) return null;

  const julian =
    Date.UTC(p.year, p.month - 1, p.day) / 86_400_000 + 2_440_587.5;
  const d = julian - 2_451_545;
  const g = fixAngle(357.529 + 0.98560028 * d);
  const q = fixAngle(280.459 + 0.98564736 * d);
  const eclipticLongitude = fixAngle(q + 1.915 * sinDeg(g) + 0.02 * sinDeg(2 * g));
  const obliquity = 23.439 - 0.00000036 * d;
  const rightAscension = fixHour(
    atan2Deg(cosDeg(obliquity) * sinDeg(eclipticLongitude), cosDeg(eclipticLongitude)) / 15
  );
  const declination = asinDeg(sinDeg(obliquity) * sinDeg(eclipticLongitude));
  const equationOfTime = q / 15 - rightAscension;
  const midday = fixHour(12 - equationOfTime);

  const lat = coords.latitude;
  /** ساعات من الظهر الشمسي لحد ما الشمس توصل زاوية معينة */
  const hourAngle = (angleBelowHorizon: number): number | null => {
    const cosH =
      (-sinDeg(angleBelowHorizon) - sinDeg(declination) * sinDeg(lat)) /
      (cosDeg(declination) * cosDeg(lat));
    if (!Number.isFinite(cosH) || cosH < -1 || cosH > 1) return null;
    return acosDeg(cosH) / 15;
  };

  const fajrAngle = hourAngle(19.5);
  const sunriseAngle = hourAngle(0.833);
  const ishaAngle = hourAngle(17.5);
  const asrAltitude = atanDeg(1 / (1 + tanDeg(Math.abs(lat - declination))));
  const asrAngle = hourAngle(-asrAltitude);
  if (fajrAngle === null || sunriseAngle === null || ishaAngle === null || asrAngle === null) {
    return null;
  }

  // من التوقيت الشمسي المحلي لساعة القاهرة: فرق المنطقة ناقص خط الطول
  const shift = offset / 60 - coords.longitude / 15;
  const wallHours: Record<PrayerName, number> = {
    fajr: midday - fajrAngle + shift,
    sunrise: midday - sunriseAngle + shift,
    dhuhr: midday + shift,
    asr: midday + asrAngle + shift,
    maghrib: midday + sunriseAngle + shift,
    isha: midday + ishaAngle + shift
  };

  const minutes = {} as Record<PrayerName, number>;
  const times = {} as Record<PrayerName, Date>;
  for (const name of PRAYER_ORDER) {
    const wall = Math.round(fixHour(wallHours[name]) * 60);
    minutes[name] = wall;
    times[name] = new Date(
      Date.UTC(p.year, p.month - 1, p.day) + (wall - offset) * 60_000
    );
  }
  // ترتيب اليوم شرط صحة: لو اتكسر (إحداثيات غريبة) مفيش عرض مضلل
  for (let i = 1; i < PRAYER_ORDER.length; i++) {
    if (minutes[PRAYER_ORDER[i]] <= minutes[PRAYER_ORDER[i - 1]]) return null;
  }
  return { date: dateIso, times, minutes };
};

export interface NextPrayer {
  name: PrayerName;
  at: Date;
  date: string;
  /** بعد عشاء النهاردة: فجر بكرة */
  isTomorrow: boolean;
  minutesUntil: number;
}

/** الصلاة الجاية من لحظة معينة، وبتلف لفجر بكرة بعد العشاء */
export const nextPrayer = (now: Date, coords: Coordinates): NextPrayer | null => {
  const today = cairoDateIso(now);
  if (!today || !validCoordinates(coords)) return null;
  const day = prayerTimesForDate(today, coords);
  if (!day) return null;
  for (const name of NEXT_ORDER) {
    const at = day.times[name];
    if (at.getTime() > now.getTime()) {
      return {
        name,
        at,
        date: today,
        isTomorrow: false,
        minutesUntil: Math.ceil((at.getTime() - now.getTime()) / 60_000)
      };
    }
  }
  const tomorrow = addDaysIso(today, 1);
  if (!tomorrow) return null;
  const nextDay = prayerTimesForDate(tomorrow, coords);
  if (!nextDay) return null;
  const at = nextDay.times.fajr;
  return {
    name: 'fajr',
    at,
    date: tomorrow,
    isTomorrow: true,
    minutesUntil: Math.ceil((at.getTime() - now.getTime()) / 60_000)
  };
};

/* ------------------------------------------------------------------ */
/*  اقتراح راحة حوالين الصلاة، من غير ما يقطع التركيز أبدًا             */
/* ------------------------------------------------------------------ */

export type BreakSuggestionKind =
  | 'prayer-soon'
  | 'shorten-focus'
  | 'break-aligns'
  | 'no-conflict';

export interface BreakSuggestion {
  kind: BreakSuggestionKind;
  prayer: NextPrayer;
  /** تركيز مقترح بالدقايق لو الصلاة جوّه شريحة التركيز المخططة */
  suggestedFocusMinutes: number | null;
  /** راحة مقترحة بالدقايق لو الصلاة قريبة من نهاية الراحة المخططة */
  suggestedBreakMinutes: number | null;
}

/**
 * بيقارن الصلاة الجاية بشريحة تركيز وراحة مخططين وبيقترح تعديل
 * اختياري بس. مفيش إيقاف تلقائي ومفيش تنبيه بيقطع الجلسة.
 */
export const breakSuggestion = (
  now: Date,
  coords: Coordinates,
  focusMinutes: number,
  breakMinutes: number
): BreakSuggestion | null => {
  const prayer = nextPrayer(now, coords);
  if (!prayer) return null;
  const focus = Number(focusMinutes);
  const rest = Number(breakMinutes);
  if (!Number.isFinite(focus) || focus <= 0 || !Number.isFinite(rest) || rest < 0) return null;

  const until = prayer.minutesUntil;
  if (until <= 10) {
    return { kind: 'prayer-soon', prayer, suggestedFocusMinutes: null, suggestedBreakMinutes: null };
  }
  if (until < focus) {
    return {
      kind: 'shorten-focus',
      prayer,
      suggestedFocusMinutes: Math.max(5, until - 5),
      suggestedBreakMinutes: null
    };
  }
  if (until <= focus + rest + 10) {
    return {
      kind: 'break-aligns',
      prayer,
      suggestedFocusMinutes: null,
      suggestedBreakMinutes: Math.max(rest, until - focus)
    };
  }
  return { kind: 'no-conflict', prayer, suggestedFocusMinutes: null, suggestedBreakMinutes: null };
};

/** عرض الوقت بتوقيت القاهرة: ٥:١٤ ص بالعربي أو 5:14 AM بالإنجليزي */
export const formatPrayerTime = (at: Date, isArabic: boolean): string => {
  if (!(at instanceof Date) || !Number.isFinite(at.getTime())) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Cairo',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(at);
    const hour = Number(parts.find(part => part.type === 'hour')?.value);
    const minute = parts.find(part => part.type === 'minute')?.value ?? '00';
    if (!Number.isFinite(hour)) return '';
    const hour12 = hour % 12 === 0 ? 12 : hour % 12;
    const suffix = isArabic ? (hour < 12 ? 'ص' : 'م') : hour < 12 ? 'AM' : 'PM';
    const text = `${hour12}:${minute} ${suffix}`;
    return isArabic
      ? text.replace(/\d/g, digit => '٠١٢٣٤٥٦٧٨٩'[Number(digit)])
      : text;
  } catch {
    return '';
  }
};
