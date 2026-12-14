import { useEffect } from 'react';

/**
 * R-32 (antislop): أي نافذة/قائمة منبثقة تتفتح تكون قابلة للإغلاق بمفتاح Escape.
 * يستدعى داخل المكوّن وهو مفتوح فقط، فيُسجَّل المستمع طول عمر النافذة.
 */
export function useModalEscape(active: boolean, close: () => void): void {
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [active, close]);
}
