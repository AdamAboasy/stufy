'use client';

import { useEffect, useRef, useState } from 'react';
import { InstallPrompt } from '../../../src/components/InstallPrompt';
import { WhatsAppButton } from '../../../src/components/whatsapp/WhatsAppButton';
import { track } from '../../../src/lib/analytics';

export function AppShellExtras() {
  const [update, setUpdate] = useState<ServiceWorker | null>(null);
  const reloadWhenActive = useRef(false);

  useEffect(() => {
    void track('entry_view');
    if (!('serviceWorker' in navigator)) return;
    let current = true;
    const disposers: (() => void)[] = [];
    const sw = navigator.serviceWorker;
    const onChange = () => {
      if (!reloadWhenActive.current) return;
      reloadWhenActive.current = false;
      window.location.reload();
    };
    sw.addEventListener('controllerchange', onChange);
    disposers.push(() => sw.removeEventListener('controllerchange', onChange));

    void sw.register('/sw.js', { updateViaCache: 'none' }).then(registration => {
      if (!current) return;
      if (registration.waiting && sw.controller) setUpdate(registration.waiting);
      const onFound = () => {
        const incoming = registration.installing;
        if (!incoming) return;
        const onState = () => {
          if (incoming.state === 'installed' && sw.controller) setUpdate(incoming);
        };
        incoming.addEventListener('statechange', onState);
        disposers.push(() => incoming.removeEventListener('statechange', onState));
      };
      registration.addEventListener('updatefound', onFound);
      disposers.push(() => registration.removeEventListener('updatefound', onFound));
      onFound();
    }).catch(() => undefined);

    return () => {
      current = false;
      disposers.forEach(dispose => dispose());
    };
  }, []);

  return <>
    <InstallPrompt isArabic />
    {update && <div role="status" className="mx-auto my-3 flex max-w-md items-center justify-between gap-3 rounded-xl border border-line bg-surface-raised p-3 text-xs">
      فيه تحديث جديد للتطبيق.
      <button type="button" className="min-h-[44px] rounded-xl bg-brand-blue px-3 font-bold text-white" onClick={() => {
        reloadWhenActive.current = true;
        update.postMessage({ type: 'SKIP_WAITING' });
        setUpdate(null);
      }}>حدّث دلوقتي</button>
    </div>}
    <WhatsAppButton isArabic variant="floating" />
  </>;
}
