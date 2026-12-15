/**
 * أعلام صغيرة للواجهة بين مكوّنات مش بينها props.
 *
 * أول واحد: شريط «ثبّت التطبيق» بيتخفي طول ما الطالب جوّه معالج التسجيل،
 * عشان ما يغطّيش زرار «استكمال» على الموبايل.
 */
const WIZARD_EVENT = 'ssp:wizard';

export const setWizardOpen = (open: boolean) => {
  window.dispatchEvent(new CustomEvent(WIZARD_EVENT, { detail: { open } }));
};

export const onWizardChange = (cb: (open: boolean) => void) => {
  const handler = (e: Event) => cb(Boolean((e as CustomEvent<{ open: boolean }>).detail?.open));
  window.addEventListener(WIZARD_EVENT, handler);
  return () => window.removeEventListener(WIZARD_EVENT, handler);
};
