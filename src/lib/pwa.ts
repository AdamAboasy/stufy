/**
 * تسجيل الـ service worker (في الإنتاج فقط).
 *
 * رقم النسخة بييجي من البناء نفسه (postbuild بيكتبه في sw.js)، فلما ينزل بناء جديد
 * الـ worker القديم بيسيب مكانه، والتطبيق بيقول للطالب «فيه نسخة جديدة» بدل ما
 * يفضل شغال على نسخة قديمة من غير ما يعرف.
 */
export const UPDATE_EVENT = 'ssp:update-ready';

export const registerServiceWorker = (): void => {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then(registration => {
        if (registration.waiting && navigator.serviceWorker.controller) {
          window.dispatchEvent(new CustomEvent(UPDATE_EVENT));
        }
        registration.addEventListener('updatefound', () => {
          const incoming = registration.installing;
          if (!incoming) return;
          incoming.addEventListener('statechange', () => {
            if (incoming.state === 'installed' && navigator.serviceWorker.controller) {
              window.dispatchEvent(new CustomEvent(UPDATE_EVENT));
            }
          });
        });
      })
      .catch(error => {
        console.warn('[pwa] service worker registration failed', error);
      });
  });
};

/** يفعّل النسخة الجديدة اللي مستنية، وبعدها يعيد التحميل مرة واحدة */
export const applyUpdate = async (): Promise<void> => {
  if (!('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration('/');
  registration?.waiting?.postMessage({ type: 'SKIP_WAITING' });
  window.location.reload();
};
