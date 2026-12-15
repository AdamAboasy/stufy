import React from 'react';
import { useModalEscape } from '../../lib/useModalEscape';
import { X, KeyRound } from 'lucide-react';
import { PlansSection } from './PlansSection';
import { daysLeft, effectivePlan, isExpired, isTrial } from '../../lib/plans';

interface PlansModalProps {
  isArabic: boolean;
  onClose: () => void;
  /** الطالب الحالي (لو متسجّل) — بيتحط اسمه وإيميله في رسالة الواتساب */
  student?: {
    fullName?: string;
    email?: string;
    studentId?: string;
    subscriptionPlan?: string;
    subscriptionExpiryDate?: string;
    activationHistory?: { isTrial?: boolean }[];
  } | null;
  /** سبب فتح النافذة (مثلاً تعدّى حد المواد) */
  reason?: string;
  onGoToActivation?: () => void;
}

export const PlansModal: React.FC<PlansModalProps> = ({ isArabic, onClose, student, reason, onGoToActivation }) => {
  useModalEscape(true, onClose);
  const current = student ? effectivePlan(student) : null;
  const left = student ? daysLeft(student) : null;
  const expired = student ? isExpired(student) : false;

  return (
    <div className="fixed inset-0 layer-sheet bg-slate-900/25 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true">
      {/* شيت بحد أقصى ٩٢٪ من طول الشاشة: رأس ثابت فيه زرار الإغلاق، والجسم هو اللي بيسكرول */}
      <div className="w-full sm:max-w-3xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-slate-50 border border-slate-200 shadow-md overflow-hidden">
        <div className="shrink-0 flex items-start justify-between gap-3 p-4 sm:p-6 border-b border-slate-200">
            <div>
              <h2 className="text-base font-black text-slate-900">{isArabic ? 'اختار باقتك' : 'Choose your plan'}</h2>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                {isArabic
                  ? 'كل باقة بتحدد أقصى عدد مواد في خطتك (تقدر تختار أقل). جرّب أي باقة ٣ أيام مجاناً أو اشترك على طول.'
                  : 'Each plan sets the maximum number of subjects (you can pick fewer). Try any plan free for 3 days or subscribe right away.'}
              </p>
            </div>
            <button onClick={onClose} aria-label={isArabic ? 'إغلاق' : 'Close'} className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 text-slate-600 shrink-0 flex items-center justify-center">
              <X aria-hidden="true" className="w-4 h-4" />
            </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">

          {reason && (
            <div className="p-3 rounded-2xl border border-amber-300/30 bg-amber-50/30 text-amber-800 text-xs leading-relaxed">{reason}</div>
          )}

          {student && (
            <div className="p-3 rounded-2xl border border-slate-200 bg-surface text-xs text-slate-600 leading-relaxed" role="status">
              {expired
                ? isArabic
                  ? 'اشتراكك أو تجربتك انتهت، فرجعت للباقة المجانية. اطلب اشتراك جديد عشان ترجع لمواد أكتر.'
                  : 'Your subscription or trial ended, so you are on the Free plan. Request a new one to get more subjects.'
                : left !== null
                ? isArabic
                  ? `باقتك الحالية: ${current}${isTrial(student) ? ' (تجربة مجانية)' : ''}، باقي ${left} يوم.`
                  : `Current plan: ${current}${isTrial(student) ? ' (free trial)' : ''}, ${left} days left.`
                : isArabic
                ? 'باقتك الحالية: المجانية.'
                : 'Current plan: Free.'}
            </div>
          )}

          <PlansSection
            isArabic={isArabic}
            current={current}
            who={{ name: student?.fullName, email: student?.email, studentId: student?.studentId }}
          />

          {onGoToActivation && (
            <button
              type="button"
              onClick={onGoToActivation}
              className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-slate-100 border border-slate-300 text-slate-900 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <KeyRound aria-hidden="true" className="w-4 h-4" />
              {isArabic ? 'عندي كود تفعيل' : 'I have a code'}
            </button>
          )}

        </div>
      </div>
    </div>
  );
};
