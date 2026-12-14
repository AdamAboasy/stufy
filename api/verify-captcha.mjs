// Vercel serverless: تحقق reCAPTCHA v3 قبل التسجيل/الدخول
import { verifyCaptchaToken } from './_lib/captcha.mjs';

const ACTIONS = ['register', 'login'];

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'method' });
  const { token, action } = req.body || {};
  if (!ACTIONS.includes(action)) return res.status(400).json({ ok: false, error: 'invalid' });
  const result = await verifyCaptchaToken(token, action);
  return res.status(result.ok ? 200 : 403).json(result);
}
