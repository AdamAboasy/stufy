/**
 * مجموعة الأسئلة المسموحة لباقة محدودة — على السيرفر.
 * =====================================================
 * ليه الملف ده موجود؟
 *
 * حد الباقة (`PLAN_LIMITS.maxQuestionsPerLesson`) كان بيتطبق في الواجهة بس:
 * الطالب بيشوف أول ١٠ أسئلة، لكن الرد اللي جاي من `/api/question-answers` كان
 * فيه مفتاح إجابات الدرس كله (وكل دروس البنك). يعني أي طالب «مجاني» يقدر
 * يفتح الـNetwork ويقرا كل الإجابات.
 *
 * الحل: السيرفر بيحسب نفس المجموعة اللي الواجهة بتعرضها (أول N سؤال لكل درس
 * بترتيب البنك، عن طريق `capBankQuestions` — نفس الدالة اللي حزمة الأوفلاين
 * بتستخدمها) ويرجّع إجاباتها بس.
 *
 * منين السيرفر يجيب أسئلة البنك؟ من النسخة الساكنة اللي بيتخدمها نفس النشر
 * (`/data/questions/<file>.json`) — وهي أصلًا من غير إجابات، فمفيش أي حاجة
 * محمية بتتحرك. النتيجة بتتكاش في الذاكرة لكل نسخة (١٠ دقايق) عشان الطالب
 * اللي بيفتح أكتر من درس ما يعملش نفس الطلب عشر مرات.
 */
import { capBankQuestions } from '../../src/lib/questionPool.js';
import type { QuestionBank } from '../../src/lib/questions.js';

/** مدة الكاش في ذاكرة النسخة */
const TTL_MS = 10 * 60 * 1000;

/** أقصى عدد بنوك في الكاش — البنوك ٢٤٤، فالحد ده كفاية ومش بياكل ذاكرة */
const MAX_CACHED = 60;

const cache = new Map<string, { ids: Set<string>; at: number }>();

/** اسم ملف البنك الساكن. الباني بيكتبه من المفتاح: `a|prep-1|arabic|any` → `a_prep-1_arabic_any.json` */
export const bankFileName = (bookKey: string): string =>
  // كل حاجة مش من [حروف/أرقام/شرطة/نقطة/شرطة سفلية] بتتحوّل لـ«_»:
  // كده اسم الملف ما يقدرش يطلع من مجلد `data/questions/` أبدًا،
  // حتى لو المفتاح وصل من مصدر مش متوقّع. (المفتاح بيتأكد منه في
  // `isValidBookKey` قبل كده، بس ده خط دفاع تاني.)
  `${String(bookKey || '').replace(/[^A-Za-z0-9._-]/g, '_')}.json`;

/** إعدادات الكاش (للاختبارات) */
export const clearAnswerPoolCache = (): void => {
  cache.clear();
};

/**
 * عناوين النشر اللي السيرفر بيقرا منها نسخته الساكنة.
 * بالترتيب: عنوان الإنتاج، عنوان النشر، عنوان الموقع في الإعدادات.
 *
 * **من غير هدر الطلب (headers):** كان العنوان الثالث بيتبني من
 * `x-forwarded-host`/`host` — وهما ترويسات بيبعتها العميل. ده كان بيعمل
 * SSRF: السيرفر بيطلب عنوان بيعثه المهاجم (طلب خاارجي من السيرفر)،
 * والأخطر إن الرد بيرجّع مجموعة الأسئلة المسموحة — فمهاجم باقة محدودة
 * يقدر يوسّع المجموعة دي على كل أسئلة البنك ويكسر سقف الباقة.
 * دلوقتي العناوين من إعدادات السيرفر بس (مصدر موثوق) + رابط الإنتاج
 * الثابت. لو الإعدادات ناقصة، الطلب بيرجع 503 بدل ما نعمل طلب مش موثوق.
 */
export const deployBaseUrls = (): string[] => {
  const env = process.env;
  const out: string[] = [];
  const push = (value?: string) => {
    const host = String(value || '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
    if (host && !out.includes(`https://${host}`)) out.push(`https://${host}`);
  };
  push(env.VERCEL_PROJECT_PRODUCTION_URL);
  push(env.VERCEL_URL);
  push(env.SITE_URL);
  push('study-psi-ashen.vercel.app');
  return out;
};

/**
 * مجموعة معرّفات الأسئلة المسموحة لبنك واحد بحد `cap` سؤال لكل درس.
 * `null` = مقدرناش نجيب البنك (شبكة/ملف ناقص) — واللي بينادي يقرر.
 */
export const loadLessonPool = async (
  bookKey: string,
  cap: number,
  baseUrls: string[]
): Promise<Set<string> | null> => {
  const key = String(bookKey || '').trim();
  const limit = Number.isFinite(cap) ? Math.max(0, Math.floor(cap)) : Infinity;
  if (!key) return null;
  if (!Number.isFinite(limit)) return null; // باقة مفتوحة: مفيش قصّ أصلًا
  const cacheKey = `${key}|${limit}`;
  const now = Date.now();
  const hit = cache.get(cacheKey);
  if (hit && now - hit.at < TTL_MS) return hit.ids;

  const path = `/data/questions/${bankFileName(key)}`;
  for (const base of baseUrls) {
    try {
      const res = await fetch(`${base}${path}`);
      if (!res.ok) continue;
      const bank = (await res.json()) as QuestionBank;
      if (!bank || !Array.isArray(bank.questions)) continue;
      const ids = new Set(capBankQuestions(bank, limit).questions.map(question => question.id));
      if (cache.size >= MAX_CACHED) {
        for (const [oldKey, row] of cache) if (now - row.at >= TTL_MS) cache.delete(oldKey);
        if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value as string);
      }
      cache.set(cacheKey, { ids, at: now });
      return ids;
    } catch {
      // عنوان فشل: بنجرّب اللي بعده
    }
  }
  return null;
};
