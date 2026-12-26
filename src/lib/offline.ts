/**
 * حالة الاتصال والمزامنة — منطق نقي بيتختبر، ومتجر صغير لحالة الكتابات المعلّقة.
 * ============================================================================
 * الصدق هو القاعدة هنا: التطبيق بيشتغل أوفلاين من كاش Firestore على الجهاز،
 * وأي إتمام بيتكتب في طابور محلي وبيتزامن لما النت يرجع. البانر بيقول ده
 * زي ما هو: «أوفلاين» و«لسه بتتزامن» و«اتزامنت» بس لما الطابور يفضى فعلاً.
 * مفيش ادعاء مزامنة من غير دليل (`hasPendingWrites` من Firestore نفسه).
 */

export type OfflineBannerKind = 'offline' | 'offline-pending' | 'syncing' | 'back-online';

export interface OfflineBannerState {
  kind: OfflineBannerKind;
  text: string;
}

/**
 * إيه اللي يتعرض دلوقتي؟
 * - أوفلاين: دايماً، عشان الطالب يعرف إن اللي شايفه نسخة الجهاز.
 * - أونلاين وفيه كتابات معلّقة: «بتتزامن» لحد ما تخلص.
 * - رجع النت والطابور فضي: تأكيد قصير مرة واحدة (المكوّن بيخفيه بعد ثواني).
 * - أونلاين عادي من الأول: صمت.
 */
export const offlineBanner = (params: {
  online: boolean;
  hasPendingWrites: boolean;
  wasOffline: boolean;
  isArabic: boolean;
}): OfflineBannerState | null => {
  const { online, hasPendingWrites, wasOffline, isArabic } = params;
  if (!online) {
    return hasPendingWrites
      ? {
          kind: 'offline-pending',
          text: isArabic
            ? 'إنت أوفلاين دلوقتي. اللي عملته محفوظ على جهازك ولسه ما اتزامنش، هيتزامن لوحده لما النت يرجع.'
            : 'You are offline. What you did is saved on your device and not synced yet; it will sync when the connection returns.'
        }
      : {
          kind: 'offline',
          text: isArabic
            ? 'إنت أوفلاين دلوقتي. خطة النهاردة اللي فتحتها قبل كده لسه قدامك، وأي إتمام هتعمله هيتحفظ على الجهاز ويتزامن لما النت يرجع.'
            : 'You are offline. The plan you opened before is still here, and anything you finish is saved on the device and syncs when the connection returns.'
        };
  }
  if (hasPendingWrites) {
    // كتابة عادية والنت ما قطعش أصلًا: ما نقولش «رجع النت»، هي لسه بتتزامن وبس
    return {
      kind: 'syncing',
      text: isArabic
        ? wasOffline
          ? 'رجع النت، وفيه تغييرات لسه بتتزامن. استنى ثواني قبل ما تقفل الصفحة.'
          : 'فيه تغييرات لسه بتتزامن. استنى ثواني قبل ما تقفل الصفحة.'
        : wasOffline
          ? 'Back online, and some changes are still syncing. Give it a few seconds before closing the page.'
          : 'Some changes are still syncing. Give it a few seconds before closing the page.'
    };
  }
  if (wasOffline) {
    return {
      kind: 'back-online',
      text: isArabic ? 'رجع النت، وكل حاجة اتزامنت.' : 'Back online, everything is synced.'
    };
  }
  return null;
};

/* ------------------------------------------------------------------ */
/*  توقيت شريط التثبيت                                                  */
/* ------------------------------------------------------------------ */

/** بعد ما الطالب يقفل شريط التثبيت، ما يرجعش قبل أسبوع */
export const INSTALL_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

export const shouldShowInstall = (params: {
  hasPrompt: boolean;
  /** سفاري على آيفون/آيباد: مفيش beforeinstallprompt، فبنعرض خطوات التثبيت */
  iosSafari?: boolean;
  standalone: boolean;
  wizardOpen: boolean;
  dismissedAt: number | null;
  now: number;
}): boolean => {
  const { hasPrompt, iosSafari = false, standalone, wizardOpen, dismissedAt, now } = params;
  if ((!hasPrompt && !iosSafari) || standalone || wizardOpen) return false;
  if (dismissedAt === null || !Number.isFinite(dismissedAt) || !Number.isFinite(now)) return true;
  const age = now - dismissedAt;
  // ساعة الجهاز اتحركت لورا: ما نحبسش الشريط للأبد بسبب تاريخ في المستقبل
  if (age < 0) return true;
  return age >= INSTALL_COOLDOWN_MS;
};

/* ------------------------------------------------------------------ */
/*  متجر الكتابات المعلّقة (من اشتراك مستند الطالب في studentsService)  */
/* ------------------------------------------------------------------ */

const PENDING_EVENT = 'ssp:pending-writes';
let pendingWrites = false;

export const setPendingWrites = (pending: boolean): void => {
  if (pendingWrites === pending) return;
  pendingWrites = pending;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PENDING_EVENT, { detail: { pending } }));
  }
};

export const hasPendingWritesNow = (): boolean => pendingWrites;

export const onPendingWritesChange = (cb: (pending: boolean) => void): (() => void) => {
  const handler = (e: Event) => cb(Boolean((e as CustomEvent<{ pending: boolean }>).detail?.pending));
  window.addEventListener(PENDING_EVENT, handler);
  return () => window.removeEventListener(PENDING_EVENT, handler);
};
