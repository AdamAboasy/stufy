/**
 * مصدر الدرس اللي الطالب بيذاكر منه فعلاً: رابط يوتيوب أو منصة مدرس
 * بيلزقه على جلسة النهاردة، ومكان ما خلّصها (سنتر/حصة/يوتيوب/منصة).
 * SSP هنا طبقة التزام فوق أي مصدر، مش مصدر محتوى بنفسه: الرابط بيتحفظ
 * على الجلسة جوه `generatedPlan` في مستند الطالب نفسه، فمفيش مجموعة
 * جديدة ولا قاعدة Firestore جديدة (نفس منطق `quizResults` و`usage`).
 *
 * Pure module — unit-tested with node --test.
 */
import type { GeneratedPlan, SessionDoneSource, StudySession } from '../types/index.ts';

export const MAX_SOURCE_URL_LENGTH = 2048;

export type SessionSourceKind = 'youtube' | 'web';

export type ParseSessionSourceResult =
  | { ok: true; url: string; kind: SessionSourceKind; host: string }
  | { ok: false; reason: 'empty' | 'invalid' | 'scheme' | 'too-long' };

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
  'www.youtu.be'
]);

const VIDEO_ID = /^[A-Za-z0-9_-]{6,20}$/;

/** معرّف فيديو يوتيوب من أي شكل رابط معروف، أو null لو الرابط مش فيديو بعينه */
const youtubeVideoId = (url: URL): string | null => {
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split('/').filter(Boolean);
  if (host === 'youtu.be' || host === 'www.youtu.be') {
    return parts[0] && VIDEO_ID.test(parts[0]) ? parts[0] : null;
  }
  if (parts[0] === 'watch') {
    const v = url.searchParams.get('v');
    return v && VIDEO_ID.test(v) ? v : null;
  }
  if (['shorts', 'live', 'embed', 'v'].includes(parts[0] || '')) {
    return parts[1] && VIDEO_ID.test(parts[1]) ? parts[1] : null;
  }
  return null;
};

/**
 * تنضيف رابط مصدر لزقه الطالب:
 * - http/https بس؛ أي scheme تاني (javascript/data/file...) بيترفض.
 * - رابط من غير scheme (youtube.com/watch...) بيبقى https، عشان الطالب
 *   بينسخ من شريط العنوان أو من رسالة واتساب زي ما هو.
 * - روابط يوتيوب بتتوحّد على شكل watch?v= مع الحفاظ على وقت البداية
 *   والقائمة لو موجودين. رابط يوتيوب مش فيديو (قناة/قائمة) بيتحفظ زي ما هو.
 * - رابط فيه اسم مستخدم/كلمة مرور بيترفض: ده شكل روابط التصيّد، ومفيش
 *   منصة دروس شرعية محتاجاه.
 * - مضيف من غير نقطة (localhost مثلاً) بيترفض: المصدر لازم يكون على النت.
 */
export const parseSessionSourceUrl = (raw: string): ParseSessionSourceResult => {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return { ok: false, reason: 'empty' };
  if (trimmed.length > MAX_SOURCE_URL_LENGTH) return { ok: false, reason: 'too-long' };
  if (/\s/.test(trimmed)) return { ok: false, reason: 'invalid' };

  const schemeMatch = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  let candidate = trimmed;
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    // example.com:8080/lesson ده مضيف ومنفذ من غير scheme، مش scheme غريب
    const looksLikeHostPort = /^[^/:]+\.[^/:]+:\d+(\/|$)/.test(trimmed);
    if (scheme !== 'http' && scheme !== 'https' && !looksLikeHostPort) {
      return { ok: false, reason: 'scheme' };
    }
    if (looksLikeHostPort) candidate = `https://${trimmed}`;
  } else if (trimmed.startsWith('//')) {
    candidate = `https:${trimmed}`;
  } else {
    candidate = `https://${trimmed}`;
  }

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { ok: false, reason: 'scheme' };
  if (url.username || url.password) return { ok: false, reason: 'invalid' };
  const host = url.hostname.toLowerCase();
  if (!host.includes('.') || host.startsWith('.') || host.endsWith('.')) {
    return { ok: false, reason: 'invalid' };
  }
  // عناوين الشبكة المحلية/الداخلية مش مصدر درس على النت (127.0.0.1 وأخواتها،
  // بما فيها صيغة IPv6 المدمجة ::ffff:127.0.0.1)
  const ipv4 = host.replace(/^\[::ffff:/, '').replace(/\]$/, '').match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 127 || a === 10 || a === 0 || (a === 192 && b === 168) ||
        (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254)) {
      return { ok: false, reason: 'invalid' };
    }
  }

  if (YOUTUBE_HOSTS.has(host)) {
    const videoId = youtubeVideoId(url);
    if (videoId) {
      const normalized = new URL('https://www.youtube.com/watch');
      normalized.searchParams.set('v', videoId);
      const list = url.searchParams.get('list');
      if (list) normalized.searchParams.set('list', list);
      const start = url.searchParams.get('t') || url.searchParams.get('start');
      if (start) normalized.searchParams.set('t', start);
      return { ok: true, url: normalized.href, kind: 'youtube', host: 'www.youtube.com' };
    }
    // قناة أو قائمة تشغيل: بتتحفظ https زي ما هي من غير توحيد قسري
    url.protocol = 'https:';
    return { ok: true, url: url.href, kind: 'youtube', host };
  }

  return { ok: true, url: url.href, kind: 'web', host };
};

/** اسم المصدر اللي بيظهر على زرار الفتح: يوتيوب بالاسم، وغيره بالمضيف */
export const sessionSourceLabel = (sourceUrl: string, isArabic: boolean): string => {
  const parsed = parseSessionSourceUrl(sourceUrl);
  if (!parsed.ok) return isArabic ? 'مصدر الدرس' : 'Lesson source';
  if (parsed.kind === 'youtube') return isArabic ? 'درس يوتيوب' : 'YouTube lesson';
  return parsed.host.replace(/^www\./, '');
};

/* ------------------------------------------------------------------ */
/* مكان الإنجاز                                                         */
/* ------------------------------------------------------------------ */

export const DONE_AT_SOURCES: { id: SessionDoneSource; ar: string; en: string }[] = [
  { id: 'centre', ar: 'في السنتر', en: 'At the centre' },
  { id: 'lesson', ar: 'حصة', en: 'A lesson' },
  { id: 'youtube', ar: 'يوتيوب', en: 'YouTube' },
  { id: 'platform', ar: 'منصة مدرس', en: "Teacher's platform" }
];

export const isDoneAtSource = (value: unknown): value is SessionDoneSource =>
  DONE_AT_SOURCES.some(s => s.id === value);

export const doneAtSourceLabel = (
  source: SessionDoneSource | undefined,
  isArabic: boolean
): string | null => {
  const found = DONE_AT_SOURCES.find(s => s.id === source);
  return found ? (isArabic ? found.ar : found.en) : null;
};

/* ------------------------------------------------------------------ */
/* تعديل الجلسة جوه الخطة (من غير undefined — Firestore بيرفضها)       */
/* ------------------------------------------------------------------ */

const mapSession = (
  plan: GeneratedPlan,
  sessionId: string,
  change: (session: StudySession) => StudySession
): GeneratedPlan => {
  if (!plan.sessions.some(s => s.id === sessionId)) return plan;
  return { ...plan, sessions: plan.sessions.map(s => (s.id === sessionId ? change(s) : s)) };
};

/** يربط/يغيّر رابط مصدر الجلسة، أو يشيله خالص لو `url` بـ null */
export const withSessionSourceUrl = (
  plan: GeneratedPlan,
  sessionId: string,
  url: string | null
): GeneratedPlan =>
  mapSession(plan, sessionId, session => {
    if (!url) {
      const { sourceUrl: _removed, ...rest } = session;
      return rest;
    }
    return { ...session, sourceUrl: url };
  });

/** يسجّل مكان إنجاز الجلسة، أو يشيله خالص لو `source` بـ null */
export const withSessionDoneSource = (
  plan: GeneratedPlan,
  sessionId: string,
  source: SessionDoneSource | null
): GeneratedPlan =>
  mapSession(plan, sessionId, session => {
    if (!source) {
      const { doneAtSource: _removed, ...rest } = session;
      return rest;
    }
    return { ...session, doneAtSource: source };
  });
