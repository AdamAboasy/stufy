// Vercel serverless: تحقق reCAPTCHA v3 قبل التسجيل/الدخول
import { verifyCaptchaToken } from './_lib/captcha.js';
import { isPost, apiGuard, type ApiRequest, type ApiResponse } from './_lib/http.js';

const ACTIONS = ['register', 'login'] as const;

async function handler(req: ApiRequest, res: ApiResponse): Promise<unknown> {
  if (!isPost(req)) return res.status(405).json({ ok: false, error: 'method' });
  const { token, action } = (req.body || {}) as { token?: unknown; action?: unknown };
  if (!ACTIONS.includes(action as (typeof ACTIONS)[number])) return res.status(400).json({ ok: false, error: 'invalid' });
  const result = await verifyCaptchaToken(token, action as string);
  // «مش مظبوط على السيرفر» مش رفض من Google — ده خطأ إعداد، فنرجّع 503
  // (المتصفح بيعامله كعطل تحقق: بيقفل التسجيل وبيعدّي الدخول).
  if (result.error === 'captcha-not-configured') return res.status(503).json(result);
  return res.status(result.ok ? 200 : 403).json(result);
}

// أي خطأ غير متوقع بيرجع { ok:false, error } بدل 500 فاضي (شوف apiGuard)
export default apiGuard(handler);
