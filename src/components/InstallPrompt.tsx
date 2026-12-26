import React, { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { isWizardOpen, onWizardChange } from '../lib/uiFlags';
import { shouldShowInstall } from '../lib/offline';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'ssp.install.dismissedAt';

const readDismissedAt = (): number | null => {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
};

const isStandalone = (): boolean => {
  // Next بيعمل prerender للمكوّن ده على السيرفر (next-app بيستورد من ../src)،
  // ومفيش window هناك. القيمة على السيرفر false، والمتصفح بيقراها عادي.
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
};

/**
 * آيفون/آيباد: مفيش `beforeinstallprompt` في سفاري، فالتثبيت بيتم من زرار
 * المشاركة ← «إضافة إلى الشاشة الرئيسية». بنشرحها خطوتين بدل ما الزرار ما يظهرش
 * خالص. الآيباد الجديد بيعرّف نفسه Macintosh، والفريق بيميّزه بلمس متعدد.
 */
const isIosDevice = (): boolean => {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return /Macintosh/i.test(ua) && (navigator.maxTouchPoints ?? 0) > 1;
};

/**
 * زر «ثبّت التطبيق» — بيظهر بس لما المتصفح يسمح بالتثبيت فعلاً،
 * ومش بيرجع يزنّ على الطالب لو قفله: أسبوع كامل قبل ما يظهر تاني.
 */
export const InstallPrompt: React.FC<{ isArabic: boolean }> = ({ isArabic: initialArabic }) => {
  // اللغة بتتبدل من App على <html> بعد التحميل، فبنراقبها بدل ما نثبّت لغة أول فتح
  const [isArabic, setIsArabic] = useState(initialArabic);
  useEffect(() => {
    const observer = new MutationObserver(() =>
      setIsArabic(document.documentElement.lang !== 'en')
    );
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    return () => observer.disconnect();
  }, []);
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  // آيفون: مفيش حدث تثبيت، فالزرار بيفتح خطوتين مكتوبين
  const [ios, setIos] = useState(false);
  const [iosSteps, setIosSteps] = useState(false);
  useEffect(() => setIos(isIosDevice()), []);
  const [dismissedAt, setDismissedAt] = useState<number | null>(readDismissedAt);
  // شريط التثبيت بيقعد في آخر الشاشة، وزرار «استكمال» في المعالج بيقع تحته بالظبط
  const [wizardOpen, setWizardOpen] = useState(isWizardOpen());

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setDeferred(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    const stop = onWizardChange(setWizardOpen);
    // المعالج بيركّب قبلي وبيعلّم قبل ما الـlistener يتسجّل، فبنقرا الحالة الحالية هنا
    setWizardOpen(isWizardOpen());
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
      stop();
    };
  }, []);

  const visible = shouldShowInstall({
    hasPrompt: !!deferred,
    iosSafari: ios,
    standalone: isStandalone(),
    wizardOpen,
    dismissedAt,
    now: Date.now()
  });
  if (!visible) return null;

  const install = async () => {
    if (!deferred) return;
    // prompt() بيرمي لو الحدث اتستخدم قبل كده: ما نسيبش الزرار ميت
    await deferred.prompt().catch(() => undefined);
    const choice = await deferred.userChoice.catch(() => null);
    if (choice?.outcome === 'dismissed') dismiss();
    setDeferred(null);
  };

  const dismiss = () => {
    const at = Date.now();
    setDismissedAt(at);
    try {
      localStorage.setItem(DISMISS_KEY, String(at));
    } catch {
      /* التخزين مقفول: القفل بيقعد طول ما الصفحة مفتوحة على الأقل */
    }
  };

  return (
    <div className="layer-banner mx-auto mb-20 md:mb-3 w-[calc(100%-1.5rem)] max-w-md flex items-center gap-3 rounded-2xl border border-slate-300 bg-slate-50/95 px-4 py-3 shadow-sm lg:hidden">
      <Download aria-hidden="true" className="w-5 h-5 text-brand-blue-dark shrink-0" />
      <span className="text-xs font-semibold text-slate-700 leading-relaxed">
        {iosSteps
          ? isArabic
            ? 'دوس زرار المشاركة (المربع اللي فوقه سهم) تحت في سفاري، وبعدين «إضافة إلى الشاشة الرئيسية».'
            : 'Tap the Share button (square with an arrow) at the bottom of Safari, then “Add to Home Screen”.'
          : isArabic
            ? 'ثبّت SSP على موبايلك، وخطة النهاردة تفتح بسرعة حتى لو النت ضعيف.'
            : 'Install SSP on your phone so today’s plan opens fast, even on a weak connection.'}
      </span>
      <button
        onClick={deferred ? install : () => setIosSteps(step => !step)}
        className="min-h-[44px] shrink-0 rounded-xl bg-brand-blue px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-blue-dark"
      >
        {isArabic ? 'ثبّت التطبيق' : 'Install app'}
      </button>
      <button
        onClick={dismiss}
        aria-label={isArabic ? 'إغلاق' : 'Dismiss'}
        className="min-h-[44px] min-w-[44px] shrink-0 rounded-lg p-1 text-slate-500 hover:text-slate-900 flex items-center justify-center"
      >
        <X aria-hidden="true" className="w-4 h-4" />
      </button>
    </div>
  );
};
