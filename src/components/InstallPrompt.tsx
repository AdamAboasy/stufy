import React, { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { isWizardOpen, onWizardChange } from '../lib/uiFlags';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** زر «ثبّت التطبيق» — بيظهر بس لما المتصفح يسمح بالتثبيت فعلاً */
export const InstallPrompt: React.FC<{ isArabic: boolean }> = ({ isArabic }) => {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [hidden, setHidden] = useState(false);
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

  if (!deferred || hidden || wizardOpen) return null;

  const install = async () => {
    await deferred.prompt();
    await deferred.userChoice.catch(() => undefined);
    setDeferred(null);
  };

  return (
    <>
      <div className="layer-banner mx-auto mb-3 w-[calc(100%-1.5rem)] max-w-md flex items-center gap-3 rounded-2xl border border-slate-300 bg-slate-50/95 px-4 py-3 shadow-sm lg:hidden">
        <Download aria-hidden="true" className="w-5 h-5 text-brand-blue-dark shrink-0" />
        <span className="text-xs font-semibold text-slate-700">
          {isArabic ? 'ثبّت التطبيق على جهازك' : 'Install the app on your device'}
        </span>
        <button
          onClick={install}
          className="min-h-[44px] rounded-xl bg-brand-blue px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-blue-dark"
        >
          {isArabic ? 'تثبيت' : 'Install'}
        </button>
        <button
          onClick={() => setHidden(true)}
          aria-label={isArabic ? 'إغلاق' : 'Dismiss'}
          className="min-h-[44px] min-w-[44px] rounded-lg p-1 text-slate-500 hover:text-slate-900 flex items-center justify-center"
        >
          <X aria-hidden="true" className="w-4 h-4" />
        </button>
      </div>
    </>
  );
};
