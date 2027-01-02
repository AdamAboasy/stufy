/**
 * تحميل خرائط الدروس وطرق مذاكرتها.
 * ================================
 * ملف لكل كتاب تحت `src/data/lessonMaps/books/<slug>.json`، والتحميل
 * بيفضل بالكتاب: فتح درس بينزّل خريطة كتابه بس، مش ٤٩٠٠ خريطة.
 *
 * الملفات دي مولّدة/مفحوصة بـ`npm run maps:build` (scripts/build-lesson-maps.ts)،
 * والسكربت بيفشل لو درس ناقص أو خريطة بقت فهرس أو مسار مذاكرة مش بيغطي الفروع.
 *
 * الفشل بيرجع `null` مش exception: الدرس من غير خريطة حالة عادية (كتب لسه
 * ما اتعملتش)، والشاشة ما بتعرضش حاجة في الحالة دي.
 */
import type { LessonMap, LessonMapBook } from '../../lib/lessonMap';

const loaders = import.meta.glob<LessonMapBook>('./books/*.json');

/** نفس تحويل مفاتيح الكتب اللي بنوك الأسئلة بتستخدمه: `g|sec-3|statistics|ar` */
export const lessonMapSlug = (bookKey: string): string =>
  String(bookKey || '').replace(/[^A-Za-z0-9-]+/g, '_').replace(/^_+|_+$/g, '');

const cache = new Map<string, Promise<LessonMapBook | null>>();

/** هل فيه خرائط للكتاب ده في النسخة اللي على الجهاز؟ (من غير تحميل) */
export const hasLessonMaps = (bookKey: string): boolean =>
  Object.prototype.hasOwnProperty.call(loaders, `./books/${lessonMapSlug(bookKey)}.json`);

/** كل الكتب اللي عندها خرائط، للاختبارات ولأدوات المدرسين */
export const lessonMapBooks = (): string[] =>
  Object.keys(loaders).map(path => path.replace(/^\.\/books\//, '').replace(/\.json$/, ''));

export const loadLessonMapBook = (bookKey: string): Promise<LessonMapBook | null> => {
  const slug = lessonMapSlug(bookKey);
  const cached = cache.get(slug);
  if (cached) return cached;
  const load = loaders[`./books/${slug}.json`];
  if (!load) return Promise.resolve(null);
  const pending = load()
    .then(book => (book && book.bookKey === bookKey ? book : null))
    .catch(() => {
      cache.delete(slug);
      return null;
    });
  cache.set(slug, pending);
  return pending;
};

/** خريطة درس واحد: `null` لو الكتاب مالوش خرائط أو الدرس مش موجود */
export const loadLessonMap = async (bookKey: string, lessonId: string): Promise<LessonMap | null> => {
  const book = await loadLessonMapBook(bookKey);
  return book?.lessons.find(lesson => lesson.lessonId === lessonId) ?? null;
};
