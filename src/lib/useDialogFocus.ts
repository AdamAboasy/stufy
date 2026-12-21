import { useEffect, useRef } from 'react';

/**
 * تركيز النوافذ المنبثقة: أول ما النافذة تفتح التركيز يدخلها، وTab
 * يلف جواها بس (مش يهرب للصفحة اللي وراها)، ولما تقفل التركيز يرجع
 * للزرار اللي فتحها. من غير ده قارئ الشاشة والكيبورد بيضيعوا ورا
 * النافذة وهي مفتوحة.
 *
 * النوافذ المتداخلة (باقات جوه معالج الإعداد، تكبير شكل جوه اختبار):
 * آخر نافذة اتفتحت هي اللي بتمسك Tab، واللي تحتها بتستنى.
 */

/** الخطوة الجاية في لفّة Tab جوه النافذة: -1 يعني مفيش عناصر قابلة للتركيز */
export function nextFocusIndex(current: number, count: number, shiftKey: boolean): number {
  if (count <= 0) return -1;
  if (current < 0) return shiftKey ? count - 1 : 0;
  return (current + (shiftKey ? -1 : 1) + count) % count;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), ' +
  'select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** مكدّس النوافذ المفتوحة: اللي فوق بس هي اللي بتحبس Tab */
const openDialogs: symbol[] = [];

export function useDialogFocus<T extends HTMLElement>(active: boolean = true) {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    if (!active) return;
    const container = ref.current;
    if (!container) return;
    const id = Symbol('dialog');
    openDialogs.push(id);
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const focusables = (): HTMLElement[] =>
      Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        el => el.getClientRects().length > 0
      );

    // التركيز يدخل النافذة: العنصر المعلّم، وإلا أول عنصر، وإلا النافذة نفسها
    const initial =
      container.querySelector<HTMLElement>('[data-autofocus]') ?? focusables()[0] ?? container;
    initial.focus({ preventScroll: true });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      if (openDialogs[openDialogs.length - 1] !== id) return;
      const items = focusables();
      const current = items.indexOf(document.activeElement as HTMLElement);
      const next = nextFocusIndex(current, items.length, e.shiftKey);
      e.preventDefault();
      if (next === -1) container.focus({ preventScroll: true });
      else items[next]?.focus({ preventScroll: true });
    };
    document.addEventListener('keydown', onKeyDown, true);

    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      const at = openDialogs.indexOf(id);
      if (at >= 0) openDialogs.splice(at, 1);
      // التركيز يرجع للي فتح النافذة، بشرط إنه لسه موجود في الصفحة
      // والتركيز ما اتنقلش لحاجة تانية مقصودة بعد القفل
      const activeNow = document.activeElement;
      if (
        previouslyFocused &&
        document.contains(previouslyFocused) &&
        (activeNow === document.body || container.contains(activeNow))
      ) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [active]);

  return ref;
}
