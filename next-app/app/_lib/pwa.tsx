'use client';

/**
 * PWA + زر التواصل: تسجيل الـservice worker، وتسجيل حدث فتح الشاشة للقياس،
 * وزر واتساب عائم — مرة واحدة عند تحميل التطبيق.
 */
import { useEffect } from 'react';
import { WhatsAppButton } from '../../../src/components/whatsapp/WhatsAppButton';
import { track } from '../../../src/lib/analytics';

export function AppShellExtras() {
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
    void track('entry_view');
  }, []);

  return <WhatsAppButton isArabic variant="floating" />;
}
