import React, { useEffect, useRef, useState } from 'react';
import { CloudOff, RefreshCw, Check } from 'lucide-react';
import {
  hasPendingWritesNow,
  offlineBanner,
  onPendingWritesChange,
  type OfflineBannerKind
} from '../lib/offline';

/**
 * شريط حالة الاتصال: بيظهر لما النت يقطع أو فيه كتابات لسه بتتزامن،
 * وبيأكّد الرجوع مرة واحدة وبعدين يختفي. مكانه آخر الشاشة زي شريط
 * التثبيت، وبيشتغل على كل الشاشات (طالب وولي أمر ودخول) من main.tsx.
 */
export const OfflineBanner: React.FC = () => {
  const [online, setOnline] = useState(() => navigator.onLine);
  const [pending, setPending] = useState(hasPendingWritesNow());
  const [isArabic, setIsArabic] = useState(() => document.documentElement.lang !== 'en');
  const [confirmVisible, setConfirmVisible] = useState(false);
  const wasOfflineRef = useRef(!navigator.onLine);

  useEffect(() => {
    const goOffline = () => {
      wasOfflineRef.current = true;
      setConfirmVisible(false);
      setOnline(false);
    };
    const goOnline = () => setOnline(true);
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    const stopPending = onPendingWritesChange(setPending);
    // اللغة بتتبدل من App على <html>، فبنراقبها بدل ما نخمّن
    const langObserver = new MutationObserver(() =>
      setIsArabic(document.documentElement.lang !== 'en')
    );
    langObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
      stopPending();
      langObserver.disconnect();
    };
  }, []);

  const banner = offlineBanner({
    online,
    hasPendingWrites: pending,
    wasOffline: wasOfflineRef.current,
    isArabic
  });

  // تأكيد «رجع النت» بيقعد ثواني وبعدين يمشي، وبننسى إننا كنا أوفلاين
  useEffect(() => {
    if (banner?.kind !== 'back-online') return;
    setConfirmVisible(true);
    const timer = window.setTimeout(() => {
      setConfirmVisible(false);
      wasOfflineRef.current = false;
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [banner?.kind]);

  if (!banner) return null;
  if (banner.kind === 'back-online' && !confirmVisible) return null;

  const icon = (kind: OfflineBannerKind) =>
    kind === 'back-online' ? (
      <Check aria-hidden="true" className="w-4 h-4 shrink-0" />
    ) : kind === 'syncing' ? (
      <RefreshCw aria-hidden="true" className="w-4 h-4 shrink-0" />
    ) : (
      <CloudOff aria-hidden="true" className="w-4 h-4 shrink-0" />
    );

  const tone =
    banner.kind === 'back-online'
      ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
      : 'border-amber-300 bg-amber-50 text-amber-900';

  return (
    <div
      role="status"
      className={`mx-auto mb-3 flex w-[calc(100%-1.5rem)] max-w-md items-center gap-2.5 rounded-2xl border px-4 py-3 text-xs font-semibold leading-relaxed shadow-sm ${tone}`}
    >
      {icon(banner.kind)}
      <span>{banner.text}</span>
    </div>
  );
};
