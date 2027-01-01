import React, { useEffect, useState } from 'react';
import { useModalEscape } from '../../lib/useModalEscape';
import { useDialogFocus } from '../../lib/useDialogFocus';
import { ClipboardCheck, X, KeyRound } from 'lucide-react';
import { PlansSection } from './PlansSection';
import { PaymentProofForm, PaymentTracking } from './PaymentProof';
import type { PaymentRequest } from '../../lib/paymentRequests';
import { subscribePaymentRequest } from '../../lib/paymentRequestsStore';
import { TRIAL_DAYS, daysLeft, effectivePlan, isExpired, isTrial, PAYMENT_WALLETS } from '../../lib/plans';
import type { SubscriptionPlan } from '../../types';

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
  /** كود جاهز يتحط في شاشة التفعيل (من شاشة متابعة الطلب) */
  onGoToActivation?: (code?: string) => void;
}

/** مفتاح آخر طلب دفع في الجهاز — عشان نكمّل المتابعة بعد ما النافذة اتفتحت تاني */
const LAST_REQUEST_KEY = 'ssp_payment_request';

type Step =
  | { k: 'plans' }
  | { k: 'proof'; plan: SubscriptionPlan; months: number }
  | { k: 'tracking'; id: string };

export const PlansModal: React.FC<PlansModalProps> = ({ isArabic, onClose, student, reason, onGoToActivation }) => {
  useModalEscape(true, onClose);
  const dialogRef = useDialogFocus<HTMLDivElement>(true);
  const current = student ? effectivePlan(student) : null;
  const left = student ? daysLeft(student) : null;
  const expired = student ? isExpired(student) : false;

  const [step, setStep] = useState<Step>({ k: 'plans' });
  const [resume, setResume] = useState<PaymentRequest | null>(null);

  // آخر طلب دفع على الجهاز: شريط حالة فوق الباقات + كمّل المتابعة
  useEffect(() => {
    const stored = localStorage.getItem(LAST_REQUEST_KEY);
    if (!stored) return;
    return subscribePaymentRequest(
      stored,
      data => {
        if (data === null) localStorage.removeItem(LAST_REQUEST_KEY);
        else setResume(data);
      },
      () => localStorage.removeItem(LAST_REQUEST_KEY)
    );
  }, []);

  const canProof =
    PAYMENT_WALLETS.length > 0 && !!student?.studentId && !!student?.email;

  const goToProof = (plan: SubscriptionPlan, months: number) => setStep({ k: 'proof', plan, months });

  const onCreated = (id: string) => {
    localStorage.setItem(LAST_REQUEST_KEY, id);
    setResume(null);
    setStep({ k: 'tracking', id });
  };

  const statusTone = (status: PaymentRequest['status']) =>
    status === 'approved'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
      : status === 'rejected'
      ? 'border-red-200 bg-red-50 text-red-700'
      : 'border-amber-200 bg-amber-50 text-amber-800';

  return (
    <div className="fixed inset-0 layer-sheet bg-slate-900/25 flex items-end sm:items-center justify-center">
      {/* شيت بحد أقصى ٩٢٪ من طول الشاشة: رأس ثابت فيه زرار الإغلاق، والجسم هو اللي بيسكرول */}
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="plans-modal-title"
        className="w-full sm:max-w-3xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-slate-50 border border-slate-200 shadow-md overflow-hidden"
      >
        <div className="shrink-0 flex items-start justify-between gap-3 p-4 sm:p-6 border-b border-slate-200">
            <div>
              <h2 id="plans-modal-title" className="text-base font-black text-slate-900">
                {step.k === 'proof'
                  ? isArabic ? 'إثبات التحويل' : 'Payment proof'
                  : step.k === 'tracking'
                  ? isArabic ? 'متابعة الطلب' : 'Request status'
                  : isArabic ? 'اختار باقتك' : 'Choose your plan'}
              </h2>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                {step.k === 'plans' && (
                  isArabic
                    ? `كل باقة بتحدد أقصى عدد مواد في خطتك (تقدر تختار أقل). جرّب أي باقة ${TRIAL_DAYS} يوم مجاناً أو اشترك على طول.`
                    : `Each plan sets the maximum number of subjects (you can pick fewer). Try any plan free for ${TRIAL_DAYS} days or subscribe right away.`
                )}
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

          {step.k === 'plans' && resume && (
            <button
              type="button"
              onClick={() => setStep({ k: 'tracking', id: resume.id })}
              className={`w-full text-right p-3 rounded-2xl border ${statusTone(resume.status)} flex items-center justify-between gap-2`}
            >
              <span className="text-xs font-black leading-relaxed">
                {resume.status === 'approved'
                  ? isArabic ? `طلبك#${resume.id.slice(0, 6).toUpperCase()} اتوافق عليه — الكود جاهز` : `Request #${resume.id.slice(0, 6).toUpperCase()} approved — code ready`
                  : resume.status === 'rejected'
                  ? isArabic ? `طلبك#${resume.id.slice(0, 6).toUpperCase()} اترفض — افتحه للتفاصيل` : `Request #${resume.id.slice(0, 6).toUpperCase()} rejected — open for details`
                  : isArabic ? `طلبك#${resume.id.slice(0, 6).toUpperCase()} قيد المراجعة` : `Request #${resume.id.slice(0, 6).toUpperCase()} under review`}
              </span>
              <ClipboardCheck aria-hidden="true" className="w-4 h-4 shrink-0" />
            </button>
          )}

          {step.k === 'plans' && student && (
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

          {step.k === 'plans' && (
            <PlansSection
              isArabic={isArabic}
              current={current}
              who={{ name: student?.fullName, email: student?.email, studentId: student?.studentId }}
              {...(canProof && student?.studentId && student?.email
                ? { onRequestSubscribe: goToProof }
                : {})}
            />
          )}

          {step.k === 'proof' && student?.studentId && student?.email && (
            <PaymentProofForm
              isArabic={isArabic}
              student={{ studentId: student.studentId, email: student.email, fullName: student.fullName }}
              plan={step.plan}
              months={step.months}
              wallets={PAYMENT_WALLETS}
              onCreated={onCreated}
              onCancel={() => setStep({ k: 'plans' })}
            />
          )}

          {step.k === 'tracking' && (
            <PaymentTracking
              isArabic={isArabic}
              requestId={step.id}
              onGoToActivation={code => {
                onClose();
                onGoToActivation?.(code);
              }}
              onNewRequest={() => setStep({ k: 'plans' })}
              onBack={() => setStep({ k: 'plans' })}
            />
          )}

          {step.k === 'plans' && onGoToActivation && (
            <button
              type="button"
              onClick={() => onGoToActivation()}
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
