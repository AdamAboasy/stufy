/**
 * ملاحظاتي: ملاحظة الطالب نفسه على كل درس، بكلامه هو.
 * ==========================================================
 * ملاحظة واحدة لكل درس، بتتكتب من جلسة النهاردة وبتتقرأ وبتتدوّر
 * عليها من شاشة المنهج. التخزين `student.lessonNotes` غايب خالص لحد
 * أول ملاحظة (نفس نمط دفتر الأخطاء)، ومسح آخر ملاحظة بيكتب مصفوفة
 * فاضية عشان الحفظ بـmerge يمسحها فعلًا من المستند.
 *
 * الهوية: `StudySession.lessonId` (هوية درس المنهج) لما موجودة،
 * وإلا مفتاح من المادة والباب المطبّعين للجلسات القديمة ومراجعة
 * الباب والتجريبي. id الجلسة نفسه موضعي وبيتغير مع إعادة بناء
 * الخطة، فمش هوية. العنوان والمادة والباب نسخة محفوظة وقت الكتابة
 * عشان الملاحظة تفضل مقروءة لو الدرس خرج من الخطة.
 *
 * السقوف معلنة ومش صامتة: ٢٠٠ ملاحظة و٢٠٠٠ حرف للملاحظة. الجديد
 * عند السقف بيترفض برسالة، ومفيش ملاحظة قديمة بتتمسح من ورا
 * الطالب عشان دي كتابته هو. النص البايظ اللي جاي من المستند بيتنضّف
 * ويتقص، والسجل اللي مالوش هوية أو نص بيترمي.
 *
 * مفيش درجات ولا نتائج هنا، والمدرس وولي الأمر مش طرف: الملاحظات
 * مش بتظهر في أي شاشة غير شاشات الطالب نفسه، وبتدخل تصدير بياناته
 * هو بس. منطق نقي من غير React ولا Firebase، عشان يتختبر لوحده.
 */
import type { LessonNote, StudySession } from '../types/index.ts';

/** سقف الملاحظات: مستند الطالب بيتبعت كامل مع كل تعديل */
export const MAX_LESSON_NOTES = 200;
/** سقف حروف الملاحظة الواحدة */
export const MAX_LESSON_NOTE_CHARS = 2000;

const MAX_KEY_CHARS = 240;
const MAX_TITLE_CHARS = 200;
const MAX_SUBJECT_CHARS = 80;
const MAX_CHAPTER_CHARS = 120;

/**
 * نفس تطبيع بحث الدروس بالحرف (lessonSearch وteacherReviewQueue):
 * همزات وتاء مربوطة وألف مقصورة وتشكيل وتطويل وأرقام عربية.
 * مكتوب هنا بدل الاستيراد عشان شاشة النهاردة ما تسحبش ملف طابور
 * المدرس وبنك الأسئلة في حزمتها؛ الاختبار بيقارن الصيغتين.
 */
export const normalizeNoteSearchText = (value: string): string =>
  String(value ?? '')
    .toLowerCase()
    .replace(/[ً-ٰٟۖ-ۭ]/g, '')
    .replace(/ـ/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');

// القص بعدد الحروف لا وحدات UTF-16، عشان السقف ما يكسرش حرف مركّب
const cleanText = (value: unknown, max: number): string =>
  typeof value === 'string' ? [...value.trim()].slice(0, max).join('') : '';

const cleanIso = (value: unknown): string =>
  typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : '';

/** هوية الدرس ونسخة عنوانه ومادته وبابه وقت كتابة الملاحظة */
export interface LessonNoteIdentity {
  lessonKey: string;
  title: string;
  subject?: string;
  chapter?: string;
}

/**
 * هوية ملاحظة جلسة بعينها، أو null لو الجلسة بايظة ومفيهاش أي
 * عنوان أو هوية نربط بيها (ساعتها مفيش زرار ملاحظة أصلًا).
 */
export const lessonNoteIdentity = (
  session: Pick<StudySession, 'lessonId' | 'subjectId' | 'subjectNameAr' | 'chapterTitleAr' | 'titleAr' | 'title'> | null | undefined
): LessonNoteIdentity | null => {
  if (!session || typeof session !== 'object') return null;
  const titleAr = cleanText(session.titleAr, MAX_TITLE_CHARS + 40);
  const titleEn = cleanText(session.title, MAX_TITLE_CHARS + 40);
  // لاحقة الصفحات «(ص ١٠–١٢)» مرجع طبعة، مش جزء من اسم الدرس
  const stripPages = (t: string): string =>
    [...t.replace(/\s*\((?:ص|p\.)[^)]*\)\s*$/i, '').trim()].slice(0, MAX_TITLE_CHARS).join('');
  const title = stripPages(titleAr) || stripPages(titleEn);
  const subject = cleanText(session.subjectNameAr, MAX_SUBJECT_CHARS);
  const chapter = cleanText(session.chapterTitleAr, MAX_CHAPTER_CHARS);

  const curriculumKey = cleanText(session.lessonId, MAX_KEY_CHARS);
  let lessonKey = curriculumKey;
  if (!lessonKey) {
    const subjectPart = cleanText(session.subjectId, 60) || normalizeNoteSearchText(subject);
    const lessonPart = normalizeNoteSearchText(chapter || title);
    if (!lessonPart) return null;
    lessonKey = `t|${subjectPart}|${lessonPart}`.slice(0, MAX_KEY_CHARS);
  }
  if (!title && !chapter) return null;
  return {
    lessonKey,
    title: title || chapter,
    ...(subject ? { subject } : {}),
    ...(chapter ? { chapter } : {})
  };
};

const toNote = (raw: unknown): LessonNote | null => {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const lessonKey = cleanText(r.lessonKey, MAX_KEY_CHARS);
  const text = typeof r.text === 'string' ? [...r.text.trim()].slice(0, MAX_LESSON_NOTE_CHARS).join('') : '';
  if (!lessonKey || !text) return null;
  const subject = cleanText(r.subject, MAX_SUBJECT_CHARS);
  const chapter = cleanText(r.chapter, MAX_CHAPTER_CHARS);
  return {
    lessonKey,
    title: cleanText(r.title, MAX_TITLE_CHARS),
    ...(subject ? { subject } : {}),
    ...(chapter ? { chapter } : {}),
    text,
    updatedAt: cleanIso(r.updatedAt)
  };
};

/**
 * بينضّف اللي جاي من المستند: البايظ بيترمي، والتكرار لنفس الدرس
 * بيندمج على الأحدث، والترتيب الأحدث الأول، والسقف بيطبّق على
 * الأقدم. الناتج دايمًا صالح للحفظ، ومفيهوش undefined أبدًا.
 */
export const sanitizeLessonNotes = (raw: unknown): LessonNote[] => {
  const byKey = new Map<string, LessonNote>();
  for (const item of Array.isArray(raw) ? raw : []) {
    const note = toNote(item);
    if (!note) continue;
    const existing = byKey.get(note.lessonKey);
    if (!existing || note.updatedAt >= existing.updatedAt) byKey.set(note.lessonKey, note);
  }
  return [...byKey.values()]
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))
    .slice(0, MAX_LESSON_NOTES);
};

/** ملاحظة درس بعينه من القائمة المحفوظة، أو null لو لسه ما كتبش */
export const noteForLesson = (raw: unknown, lessonKey: string): LessonNote | null =>
  sanitizeLessonNotes(raw).find(note => note.lessonKey === lessonKey) ?? null;

export type UpsertLessonNoteResult =
  | { ok: true; notes: LessonNote[]; note: LessonNote }
  | { ok: false; reason: 'empty' | 'too-long' | 'full' | 'bad-identity' };

/**
 * كتابة أو تعديل ملاحظة درس. التعديل بيجدّد نسخة العنوان والمادة
 * والباب من الجلسة الحالية وبيطلّع الملاحظة أول القائمة. الجديد
 * عند سقف الـ٢٠٠ بيترفض، ومفيش قديم بيتمسح صامتًا.
 */
export const upsertLessonNote = (
  raw: unknown,
  identity: LessonNoteIdentity | null | undefined,
  text: string,
  nowIso: string
): UpsertLessonNoteResult => {
  const lessonKey = cleanText(identity?.lessonKey, MAX_KEY_CHARS);
  if (!identity || !lessonKey) return { ok: false, reason: 'bad-identity' };
  const clean = typeof text === 'string' ? text.trim() : '';
  if (!clean) return { ok: false, reason: 'empty' };
  if (clean.length > MAX_LESSON_NOTE_CHARS) return { ok: false, reason: 'too-long' };

  const notes = sanitizeLessonNotes(raw);
  const exists = notes.some(note => note.lessonKey === lessonKey);
  if (!exists && notes.length >= MAX_LESSON_NOTES) return { ok: false, reason: 'full' };

  const subject = cleanText(identity.subject, MAX_SUBJECT_CHARS);
  const chapter = cleanText(identity.chapter, MAX_CHAPTER_CHARS);
  const note: LessonNote = {
    lessonKey,
    title: cleanText(identity.title, MAX_TITLE_CHARS),
    ...(subject ? { subject } : {}),
    ...(chapter ? { chapter } : {}),
    text: clean,
    updatedAt: cleanIso(nowIso) || new Date().toISOString()
  };
  return {
    ok: true,
    note,
    notes: [note, ...notes.filter(n => n.lessonKey !== lessonKey)].slice(0, MAX_LESSON_NOTES)
  };
};

/**
 * مسح ملاحظة درس. بيرجع القائمة الجديدة (ممكن تبقى فاضية، وساعتها
 * المصفوفة الفاضية هي اللي بتتكتب عشان المسح يوصل للمستند).
 */
export const deleteLessonNote = (raw: unknown, lessonKey: string): LessonNote[] =>
  sanitizeLessonNotes(raw).filter(note => note.lessonKey !== lessonKey);

/**
 * بحث في ملاحظات الطالب: كل كلمات البحث لازم تظهر في العنوان أو
 * المادة أو الباب أو نص الملاحظة، بعد تطبيع عربي، فـ«الاجابه»
 * تلاقي «الإجابة». الفاضي بيرجع الكل الأحدث الأول، والمطابقة في
 * العنوان أو المادة بتتقدّم على المطابقة في النص بس.
 */
export const searchLessonNotes = (raw: unknown, query: string): LessonNote[] => {
  const notes = sanitizeLessonNotes(raw);
  const tokens = normalizeNoteSearchText(typeof query === 'string' ? query : '')
    .split(' ')
    .filter(Boolean);
  if (tokens.length === 0) return notes;
  const scored: { note: LessonNote; headHits: number; order: number }[] = [];
  notes.forEach((note, order) => {
    const head = normalizeNoteSearchText(`${note.title} ${note.subject ?? ''} ${note.chapter ?? ''}`);
    const body = normalizeNoteSearchText(note.text);
    if (!tokens.every(token => head.includes(token) || body.includes(token))) return;
    scored.push({ note, headHits: tokens.filter(token => head.includes(token)).length, order });
  });
  return scored
    .sort((a, b) => b.headHits - a.headHits || a.order - b.order)
    .map(entry => entry.note);
};
