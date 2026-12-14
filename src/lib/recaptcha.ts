/** reCAPTCHA v3 على التسجيل والدخول. من غير VITE_RECAPTCHA_SITE_KEY بيتخطّى (الموقع يفضل شغال). */
const SITE_KEY = (import.meta.env?.VITE_RECAPTCHA_SITE_KEY as string | undefined) || '';

type Grecaptcha = { ready: (cb: () => void) => void; execute: (key: string, o: { action: string }) => Promise<string> };
declare global {
  interface Window {
    grecaptcha?: Grecaptcha;
  }
}

let loader: Promise<void> | null = null;
const load = (): Promise<void> => {
  if (!SITE_KEY) return Promise.resolve();
  if (loader) return loader;
  loader = new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `https://www.google.com/recaptcha/api.js?render=${encodeURIComponent(SITE_KEY)}`;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('recaptcha-load'));
    document.head.appendChild(s);
  });
  return loader;
};

export type CaptchaAction = 'register' | 'login';

export const captchaEnabled = !!SITE_KEY;

/** بيحمّل السكريبت بدري (لما الصفحة تفتح) عشان الضغطة الأولى ماتتأخرش */
export const preloadCaptcha = (): void => {
  load().catch(() => undefined);
};

/**
 * @returns ok=false بس لو Google/الخادم رفضوا الطلب فعلاً.
 * لو الخدمة مش متظبّطة أو مش متاحة (شبكة/نشر محلي) بنعدّي — الحماية الحقيقية للبيانات من App Check + قواعد Firestore.
 */
export const verifyCaptcha = async (action: CaptchaAction): Promise<{ ok: boolean; error?: string }> => {
  if (!SITE_KEY) return { ok: true };
  try {
    await load();
    const g = window.grecaptcha;
    if (!g) return { ok: true };
    const token = await new Promise<string>((resolve, reject) => {
      g.ready(() => g.execute(SITE_KEY, { action }).then(resolve, reject));
    });
    const r = await fetch('/api/verify-captcha', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token, action })
    });
    if (r.status === 403) return { ok: false, error: 'captcha-failed' };
    return { ok: true };
  } catch {
    return { ok: true };
  }
};

export const captchaFailedMessage = (isArabic: boolean): string =>
  isArabic ? '❌ فشل التحقق الأمني (reCAPTCHA). حدّث الصفحة وجرّب تاني.' : '❌ Security check (reCAPTCHA) failed. Refresh and try again.';
