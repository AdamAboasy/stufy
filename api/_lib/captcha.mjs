// reCAPTCHA v3 — التحقق من الخادم (بدون مكتبات خارجية)
export const MIN_SCORE = 0.5;

/** قرار نقي على رد Google: true لو الطلب يبدو بشري ومن نفس الـ action */
export const evaluateCaptcha = (res, { action, minScore = MIN_SCORE } = {}) => {
  if (!res || res.success !== true) return false;
  if (action && res.action !== action) return false;
  if (typeof res.score !== 'number') return false;
  return res.score >= minScore;
};

/**
 * @returns {Promise<{ok:boolean, skipped?:boolean, error?:string}>}
 * لو RECAPTCHA_SECRET_KEY مش متظبّط: بنعدّي (skipped) عشان الموقع ما يقفش.
 */
export const verifyCaptchaToken = async (token, action, env = process.env, fetchImpl = fetch) => {
  const secret = env.RECAPTCHA_SECRET_KEY;
  if (!secret) return { ok: true, skipped: true };
  if (!token || typeof token !== 'string' || token.length > 4096) return { ok: false, error: 'captcha-missing' };
  try {
    const body = new URLSearchParams({ secret, response: token });
    const r = await fetchImpl('https://www.google.com/recaptcha/api/siteverify', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body
    });
    const json = await r.json();
    return evaluateCaptcha(json, { action }) ? { ok: true } : { ok: false, error: 'captcha-failed' };
  } catch {
    return { ok: false, error: 'captcha-unreachable' };
  }
};
