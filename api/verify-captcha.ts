// Vercel serverless: تحقق reCAPTCHA v3 قبل التسجيل/الدخول
import { verifyCaptchaToken } from './_lib/captcha.js';
import { isPost, type ApiRequest, type ApiResponse } from './_lib/http.js';

const ACTIONS = ['register', 'login'] as const;

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<unknown> {
  if (!isPost(req)) return res.status(405).json({ ok: false, error: 'method' });
  const { token, action } = (req.body || {}) as { token?: unknown; action?: unknown };
  if (!ACTIONS.includes(action as (typeof ACTIONS)[number])) return res.status(400).json({ ok: false, error: 'invalid' });
  const result = await verifyCaptchaToken(token, action as string);
  return res.status(result.ok ? 200 : 403).json(result);
}
