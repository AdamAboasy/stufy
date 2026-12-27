/**
 * reCAPTCHA v3 على التسجيل والدخول.
 *
 * سياسة الفشل (مهمة):
 * - **التسجيل**: أي فشل = ممنوع. إنشاء الحساب هو العملية الغالية (حساب
 *   Firebase + مستند طالب + تجربة + إيميل إشعار للفريق)، فلازم البوابة
 *   تقفل بالكامل. من غير كده أي بوت بيعمل حسابات بلا حدود.
 * - **الدخول**: الرفض الصريح من Google = ممنوع، لكن **عطل البنية التحتية**
 *   (سكربت مش محمّل، شبكة مقفولة، أداة حجب) = نسمح. Firebase Auth عنده
 *   حماية تخمين خاصة بيه، وده أحسن من إن الطالب الحقيقي يتطرد من
 *   الموقع كله لما Google يكون محجوب عنده.
 *
 * من غير `VITE_RECAPTCHA_SITE_KEY` بيتخطّى كله (الوضع المحلي/قبل التظبّط).
 */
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

/** نتيجة الفحص: اتخطّى (مش متظبّط)، عدّى، اترفض، أو البنية التحتية واقعة. */
export type CaptchaCheck = 'skipped' | 'passed' | 'rejected' | 'unavailable' | 'misconfigured';

export interface CaptchaResult {
  ok: boolean;
  /** سبب الرفض — بيتحوّل لرسالة للمستخدم */
  error?: 'captcha-failed' | 'captcha-unavailable' | 'captcha-misconfigured';
  /** Checks نعومة: «unavailable» مع تسجيل بنجاح (الدخول بس) */
  soft?: boolean;
}

/**
 * القرار النهائي — منطق نقي عشان يتختبر من غير متصفح ولا شبكة.
 * `skipped`/`passed` بيعدّوا؛ `rejected` بيقفل دايماً؛ `unavailable` بيقفل
 * التسجيل وبيعدّي الدخول (حماية Firebase Auth بتكفّل بالدخول).
 */
export const captchaVerdict = (action: CaptchaAction, check: CaptchaCheck): CaptchaResult => {
  if (check === 'skipped' || check === 'passed') return { ok: true };
  if (check === 'rejected') return { ok: false, error: 'captcha-failed' };
  // السيرفر اتظبّط نص: التحقق مش شغّال أصلاً — رسالة صريحة بدل «جرب تاني».
  if (check === 'misconfigured') {
    if (action === 'register') return { ok: false, error: 'captcha-misconfigured' };
    return { ok: true, error: 'captcha-misconfigured', soft: true };
  }
  if (action === 'register') return { ok: false, error: 'captcha-unavailable' };
  return { ok: true, error: 'captcha-unavailable', soft: true };
};

export const captchaEnabled = !!SITE_KEY;

/** بيحمّل السكريبت بدري (لما الصفحة تفتح) عشان الضغطة الأولى ماتتأخرش */
export const preloadCaptcha = (): void => {
  load().catch(() => undefined);
};

/**
 * يشغّل reCAPTCHA v3 ويبعت التوكن للسيرفر للتحقق.
 * مافيش مسار بيتخطّى التحقق من غير سبب — كل فشل بيتحوّل لـ`check` صريح
 * والقرار في `captchaVerdict` فوق.
 */
export const verifyCaptcha = async (action: CaptchaAction): Promise<CaptchaResult> => {
  if (!SITE_KEY) return captchaVerdict(action, 'skipped');

  let token: string;
  try {
    await load();
    const g = window.grecaptcha;
    if (!g) return captchaVerdict(action, 'unavailable');
    token = await new Promise<string>((resolve, reject) => {
      g.ready(() => g.execute(SITE_KEY, { action }).then(resolve, reject));
    });
  } catch {
    return captchaVerdict(action, 'unavailable');
  }

  let response: Response;
  try {
    response = await fetch('/api/verify-captcha', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token, action })
    });
  } catch {
    return captchaVerdict(action, 'unavailable');
  }

  // أي رد غير 2xx = رفض صريح (403 = Google رفض التوكن، 5xx = السيرفر وقع).
  // الردود الأخرى (200) هي بس اللي بتعدّي.
  if (!response.ok) {
    if (response.status === 503) {
      // السيرفر رجّع «التحقق مش مظبوط» — ده خطأ إعداد مش رفض من Google.
      let misconfigured = false;
      try {
        const body = (await response.json()) as { error?: string };
        misconfigured = body?.error === 'captcha-not-configured';
      } catch {
        misconfigured = false;
      }
      return captchaVerdict(action, misconfigured ? 'misconfigured' : 'unavailable');
    }
    return captchaVerdict(action, response.status === 403 ? 'rejected' : 'unavailable');
  }
  return captchaVerdict(action, 'passed');
};

export const captchaFailedMessage = (isArabic: boolean): string =>
  isArabic ? '❌ فشل التحقق الأمني (reCAPTCHA). حدّث الصفحة وجرّب تاني.' : '❌ Security check (reCAPTCHA) failed. Refresh and try again.';

export const captchaUnavailableMessage = (isArabic: boolean): string =>
  isArabic
    ? '❌ تعذّر تشغيل التحقق الأمني (reCAPTCHA). اتأكد إن الاتصال بالإنترنت شغال وجرّب تاني.'
    : '❌ The security check (reCAPTCHA) could not start. Check your connection and try again.';

/** الرسالة المناسبة لسبب الرفض — واحدة لكل حالة */
export const captchaMisconfiguredMessage = (isArabic: boolean): string =>
  isArabic
    ? '❌ التحقق الأمني غير مظبوط على السيرفر. جرّب تاني بعد قليل.'
    : '❌ The security check is not configured on the server. Please try again shortly.';

export const captchaMessage = (result: CaptchaResult, isArabic: boolean): string => {
  if (result.error === 'captcha-unavailable') return captchaUnavailableMessage(isArabic);
  if (result.error === 'captcha-misconfigured') return captchaMisconfiguredMessage(isArabic);
  return captchaFailedMessage(isArabic);
};
