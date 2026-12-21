import React from 'react';

interface LazyCardFallbackProps {
  isArabic: boolean;
  /** اسم الكارت بالعربي، بيظهر في جملة «بنجهّز …» */
  labelAr: string;
  labelEn: string;
  /**
   * true لكارت بيظهر دايما: بنحجز مكانه بنفس شكل الكروت عشان
   * الصفحة ما تنطش لما الكارت يوصل. false لكارت ممكن ما يظهرش
   * أصلا (مفيش اقتراح مثلا): إعلان لقارئ الشاشة بس، من غير مكان
   * محجوز يظهر ويختفي على الفاضي.
   */
  reserve?: boolean;
}

/**
 * بديل تحميل الكروت الكسولة (React.lazy) في شاشات الطالب.
 * نفس توكنات الكروت الحالية، ونص عربي مصري زي باقي بدائل التحميل.
 */
export const LazyCardFallback: React.FC<LazyCardFallbackProps> = ({
  isArabic,
  labelAr,
  labelEn,
  reserve = true
}) => {
  const text = isArabic ? `بنجهّز ${labelAr}…` : `Loading ${labelEn}…`;
  if (!reserve) {
    return (
      <p role="status" className="sr-only">
        {text}
      </p>
    );
  }
  return (
    <section
      role="status"
      aria-busy="true"
      className="panel flex min-h-[7.5rem] items-center rounded-3xl border border-slate-200 p-4 sm:p-5"
    >
      <p className="flex items-center gap-2 text-xs text-slate-500">
        <span
          className="inline-block h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-slate-300 border-t-brand-blue"
          aria-hidden="true"
        />
        {text}
      </p>
    </section>
  );
};

interface LazyCardBoundaryProps {
  isArabic: boolean;
  labelAr: string;
  labelEn: string;
  children: React.ReactNode;
}

/**
 * حد خطأ لكل كارت كسول لوحده: لو ملف الكارت ما اتحمّلش (نسخة كاش
 * قديمة بعد نشر جديد مثلًا) الكارت بيقول كده في مكانه وباقي الشاشة
 * بتفضل شغالة، بدل ما حد الخطأ الجذري يوقع التطبيق كله.
 */
export class LazyCardBoundary extends React.Component<
  LazyCardBoundaryProps,
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error('Lazy card failed to load:', error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const { isArabic, labelAr, labelEn } = this.props;
    return (
      <section
        role="alert"
        className="panel rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-2"
      >
        <p className="text-xs text-slate-600 leading-relaxed">
          {isArabic
            ? `${labelAr} ما اتحمّلش دلوقتي، وباقي الشاشة شغالة عادي. حدّث الصفحة عشان يرجع.`
            : `${labelEn} did not load just now, and the rest of the screen still works. Reload the page to bring it back.`}
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="min-h-[44px] rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-700 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40"
        >
          {isArabic ? 'تحديث الصفحة' : 'Reload page'}
        </button>
      </section>
    );
  }
}
