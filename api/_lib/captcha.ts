// reCAPTCHA v3 — التحقق من الخادم (بدون مكتبات خارجية)

export const MIN_SCORE = 0.5;

export interface CaptchaResponse {
  success?: boolean;
  score?: number;
  action?: string;
  'error-codes'?: string[];
}

export interface CaptchaVerdict {
  ok: boolean;
  skipped?: boolean;
  error?: 'captcha-missing' | 'captcha-failed' | 'captcha-unreachable' | 'captcha-not-configured';
}

/** قرار نقي على رد Google: true لو الطلب يبدو بشري ومن نفس الـ action */
export const evaluateCaptcha = (
  res: CaptchaResponse | null | undefined,
  { action, minScore = MIN_SCORE }: { action?: string; minScore?: number } = {}
): boolean => {
  if (!res || res.success !== true) return false;
  if (action && res.action !== action) return false;
  if (typeof res.score !== 'number') return false;
  return res.score >= minScore;
};

/**
 * هل النشر ده إنتاجي؟ على Vercel بنعرف من `VERCEL_ENV`، وأي نشر تاني
 * (سيرفر خاص) من `NODE_ENV`.
 */
export const isProductionEnv = (env: NodeJS.ProcessEnv = process.env): boolean => {
  if (env.VERCEL_ENV) return env.VERCEL_ENV === 'production';
  return env.NODE_ENV === 'production';
};

/**
 * لو RECAPTCHA_SECRET_KEY مش متظبّط: بنعدّي (skipped) عشان الموقع ما يقفش.
 *
 * **في الإنتاج مش بنعدّي**: لو المفتاح العام (اللي المتصفح بيستخدمه) متظبّط
 * بس السري ناقص، ده خطأ إعداد — والنظام بيمشي من غير أي تحقق فعلي. الحالة
 * دي أخطر من إن CAPTCHA مش متظبّط أصلاً (لأن الأخيرة بتتخطى من المتصفح كمان).
 * فبنرجع «مش مظبوط» بدل «عدّى»، والتسجيل بيقفل لحد ما المفتاح يتظبّط.
 */
export const verifyCaptchaToken = async (
  token: unknown,
  action?: string,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch
): Promise<CaptchaVerdict> => {
  const secret = env.RECAPTCHA_SECRET_KEY;
  if (!secret) {
    const siteKeySet = !!(env.VITE_RECAPTCHA_SITE_KEY || env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY);
    if (isProductionEnv(env) && siteKeySet) {
      return { ok: false, error: 'captcha-not-configured' };
    }
    return { ok: true, skipped: true };
  }
  if (!token || typeof token !== 'string' || token.length > 4096) return { ok: false, error: 'captcha-missing' };
  try {
    const body = new URLSearchParams({ secret, response: token });
    const r = await fetchImpl('https://www.google.com/recaptcha/api/siteverify', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body
    });
    const json = (await r.json()) as CaptchaResponse;
    return evaluateCaptcha(json, { action }) ? { ok: true } : { ok: false, error: 'captcha-failed' };
  } catch {
    return { ok: false, error: 'captcha-unreachable' };
  }
};
