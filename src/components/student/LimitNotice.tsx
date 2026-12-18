import React from 'react';
import { Info } from 'lucide-react';

interface Props {
  /** نص الرسالة. فاضي = مفيش حاجة تتقال، ومفيش أي حاجة بتترسم */
  text?: string | null;
  isArabic: boolean;
  /**
   * فتح قائمة الباقات. لو مش موجود مفيش زرار خالص: مفيش زرار بيعمل حاجة
   * (R-26)، وجوّه الكويز نفسه بنكتفي بالسطر عشان ما نزعّجش الطالب وهو بذاكر.
   */
  onSeePlans?: () => void;
}

/**
 * سطر واحد بيقول للطالب إنه خبط في حد الباقة، وإن الباقة اللي بعدها بتفتح إيه.
 * مش مودال ومش تحذير أحمر: الطالب بيكمّل شغله، والسطر بيشرح بس.
 */
export const LimitNotice: React.FC<Props> = ({ text, isArabic, onSeePlans }) => {
  if (!text) return null;
  return (
    <div
      role="status"
      className="flex flex-wrap items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2"
    >
      <Info aria-hidden="true" className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700" />
      <p className="flex-1 min-w-[12rem] text-[11px] leading-relaxed text-amber-900">{text}</p>
      {onSeePlans && (
        <button
          type="button"
          onClick={onSeePlans}
          className="min-h-[44px] px-3 rounded-xl border border-amber-300 bg-white text-[11px] font-bold text-amber-900"
        >
          {isArabic ? 'شوف الباقات' : 'See plans'}
        </button>
      )}
    </div>
  );
};
