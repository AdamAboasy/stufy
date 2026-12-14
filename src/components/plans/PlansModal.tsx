import React, { useState } from 'react';
import { X, Check, Sparkles, MessageCircle, KeyRound, Smartphone } from 'lucide-react';
import type { SubscriptionPlan } from '../../types';
import {
  PLAN_CATALOG,
  TRIAL_DAYS,
  daysLeft,
  effectivePlan,
  isExpired,
  isUnlimited,
  limitLabel,
  isTrial,
  planRequestUrl,
  type WhatsAppWho
} from '../../lib/plans';
import { DURATIONS, isEgyptianMobile, monthLabel, priceFor, savingsPercent } from '../../lib/pricing';
import { createPaymentOrder, paymentErrorMessage } from '../../lib/payments';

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
  /** المادة اللي كان بيحاول يضيفها وعدّى الحد (بتظهر كسبب فتح النافذة) */
  reason?: string;
  onGoToActivation?: () => void;
}

export const PlansModal: React.FC<PlansModalProps> = ({ isArabic, onClose, student, reason, onGoToActivation }) => {
  const who: WhatsAppWho = { name: student?.fullName, email: student?.email, studentId: student?.studentId };
  const current: SubscriptionPlan | null = student ? effectivePlan(student) : null;
  const left = student ? daysLeft(student) : null;
  const [buying, setBuying] = useState<SubscriptionPlan | null>(null);
  const [months, setMonths] = useState<number>(3);
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  const startPayment = async () => {
    if (!buying) return;
    if (!isEgyptianMobile(phone)) {
      setPayError(paymentErrorMessage('bad-phone', isArabic));
      return;
    }
    setBusy(true);
    setPayError(null);
    const r = await createPaymentOrder({ plan: buying, months, phone: phone.replace(/\s+/g, ''), name: student?.fullName, email: student?.email });
    if (r.ok) {
      window.location.assign(r.url);
      return;
    }
    setBusy(false);
    setPayError(paymentErrorMessage(r.error, isArabic));
  };
  const expired = student ? isExpired(student) : false;

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/90 backdrop-blur-sm overflow-y-auto" role="dialog" aria-modal="true">
      <div className="min-h-full flex items-end sm:items-center justify-center p-0 sm:p-4">
        <div className="w-full sm:max-w-3xl rounded-t-3xl sm:rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl p-4 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-white">{isArabic ? 'اختار باقتك' : 'Choose your plan'}</h2>
              <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                {isArabic
                  ? `كل باقة بتحدد أقصى عدد مواد في خطتك (تقدر تختار أقل). وتقدر تجرّب أي باقة ${TRIAL_DAYS} أيام مجاناً قبل ما تشترك، أو تشترك على طول.`
                  : `Each plan sets the maximum number of subjects in your plan (you can pick fewer). Try any plan free for ${TRIAL_DAYS} days first, or subscribe right away.`}
              </p>
            </div>
            <button onClick={onClose} aria-label={isArabic ? 'إغلاق' : 'Close'} className="p-2 rounded-xl bg-slate-800 text-slate-300 shrink-0">
              <X className="w-4 h-4" />
            </button>
          </div>

          {reason && (
            <div className="p-3 rounded-2xl border border-amber-500/30 bg-amber-950/30 text-amber-200 text-[11px] leading-relaxed">{reason}</div>
          )}

          {student && (
            <div className="p-3 rounded-2xl border border-slate-800 bg-slate-950 text-[11px] text-slate-300 leading-relaxed" role="status">
              {expired
                ? isArabic
                  ? 'اشتراكك أو تجربتك انتهت، فرجعت للباقة المجانية. اشترك أو اطلب كود جديد عشان ترجع لمواد أكتر.'
                  : 'Your subscription or trial ended, so you are on the Free plan. Subscribe or request a code to get more subjects.'
                : left !== null
                ? isArabic
                  ? `باقتك الحالية: ${current}${isTrial(student) ? ' (تجربة مجانية)' : ''} — باقي ${left} يوم.`
                  : `Current plan: ${current}${isTrial(student) ? ' (free trial)' : ''} — ${left} days left.`
                : isArabic
                ? 'باقتك الحالية: المجانية.'
                : 'Current plan: Free.'}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {PLAN_CATALOG.map(plan => {
              const isCurrent = current === plan.id;
              const free = plan.id === 'Free';
              return (
                <div
                  key={plan.id}
                  className={`p-4 rounded-2xl border space-y-3 ${plan.id === 'Elite' ? 'sm:col-span-2 ' : ''}${
                    isCurrent ? 'border-brand-blue/60 bg-brand-blue/10' : 'border-slate-800 bg-slate-950'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-black text-white">{isArabic ? plan.nameAr : plan.nameEn}</div>
                    {isCurrent && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-brand-blue/20 text-brand-blue-electric">
                        {isArabic ? 'باقتك' : 'Current'}
                      </span>
                    )}
                  </div>
                  <div className="text-2xl font-black text-white">
                    {limitLabel(plan.maxSubjects, isArabic)}
                    {!isUnlimited(plan.maxSubjects) && (
                      <span className="text-[11px] font-bold text-slate-400 mx-1">{isArabic ? 'مواد كحد أقصى' : 'subjects max'}</span>
                    )}
                  </div>
                  <ul className="text-[11px] text-slate-300 space-y-1">
                    <li className="flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-emerald-400" />{isArabic ? 'خطة من كتاب الوزارة بدروسه وصفحاته' : 'Plan built from the ministry book'}</li>
                    <li className="flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-emerald-400" />{isUnlimited(plan.maxSubjects) ? (isArabic ? 'كل مواد سنتك، حتى الاختيارية، من غير أي حد' : 'Every subject of your year, optional ones too, no limits') : (isArabic ? 'تقدر تختار أقل من الحد' : 'Pick fewer if you like')}</li>
                  </ul>
                  {free ? (
                    <p className="text-[10px] text-slate-500">{isArabic ? 'متاحة من غير اشتراك.' : 'Available without a subscription.'}</p>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <a
                        href={planRequestUrl('trial', plan.id, who, isArabic)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2 py-2 rounded-xl border border-slate-700 bg-slate-900 text-white text-[10px] font-bold text-center flex items-center justify-center gap-1"
                      >
                        <Sparkles className="w-3 h-3" />
                        {isArabic ? `جرّب ${TRIAL_DAYS} أيام مجاناً` : `${TRIAL_DAYS}-day free trial`}
                      </a>
                      <button
                        type="button"
                        onClick={() => { setBuying(plan.id); setPayError(null); }}
                        className="px-2 py-2 rounded-xl bg-brand-whatsapp text-white text-[10px] font-bold text-center flex items-center justify-center gap-1"
                      >
                        <Smartphone className="w-3 h-3" />
                        {isArabic ? 'اشترك بفودافون كاش' : 'Pay with Vodafone Cash'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {buying && (
            <div className="p-4 rounded-2xl border border-brand-whatsapp/40 bg-slate-950 space-y-3" role="region" aria-label={isArabic ? 'الدفع' : 'Payment'}>
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-black text-white">
                  {isArabic ? `اشتراك ${buying}` : `${buying} subscription`}
                </div>
                <button type="button" onClick={() => setBuying(null)} className="text-[10px] text-slate-400 underline">
                  {isArabic ? 'إلغاء' : 'Cancel'}
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {DURATIONS.map(m => {
                  const save = savingsPercent(buying, m);
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMonths(m)}
                      aria-pressed={months === m}
                      className={`p-2.5 rounded-xl border text-center ${months === m ? 'border-brand-whatsapp bg-brand-whatsapp/10' : 'border-slate-800 bg-slate-900'}`}
                    >
                      <div className="text-[11px] font-bold text-white">{monthLabel(m, isArabic)}</div>
                      <div className="text-sm font-black text-white">{priceFor(buying, m)} <span className="text-[10px] text-slate-400">{isArabic ? 'جنيه' : 'EGP'}</span></div>
                      {save > 0 && <div className="text-[10px] text-emerald-400">{isArabic ? `وفّر ${save}%` : `Save ${save}%`}</div>}
                    </button>
                  );
                })}
              </div>
              <label className="block text-[11px] text-slate-300">
                {isArabic ? 'رقم فودافون كاش اللي هتدفع منه' : 'Vodafone Cash number you pay from'}
                <input
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel"
                  dir="ltr"
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                  placeholder="01012345678"
                  className="mt-1 w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-sm font-mono"
                />
              </label>
              {payError && <div className="text-[11px] text-rose-300" role="alert">{payError}</div>}
              <button
                type="button"
                disabled={busy}
                onClick={startPayment}
                className="w-full py-3 rounded-xl bg-brand-whatsapp text-white text-xs font-black disabled:opacity-60"
              >
                {busy
                  ? isArabic ? 'بنحضّر الدفع…' : 'Preparing payment…'
                  : isArabic ? `ادفع ${priceFor(buying, months)} جنيه` : `Pay ${priceFor(buying, months)} EGP`}
              </button>
              <p className="text-[10px] text-slate-500 leading-relaxed">
                {isArabic
                  ? 'هتتحوّل لصفحة الدفع الآمنة. أول ما الدفع يتم، كود التفعيل بيظهر لك تلقائياً وتدخل بيه على طول.'
                  : 'You will be sent to the secure payment page. As soon as payment completes, your activation code appears automatically.'}
              </p>
              <a href={planRequestUrl('subscribe', buying, who, isArabic)} target="_blank" rel="noopener noreferrer" className="text-[10px] text-slate-400 underline">
                {isArabic ? 'أو اسأل على واتساب الأول' : 'Or ask on WhatsApp first'}
              </a>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-400 leading-relaxed">
            <p>
              {isArabic
                ? 'الاشتراك بيتم بفودافون كاش والكود بيظهر تلقائياً بعد الدفع. التجربة المجانية بتطلبها من واتساب وكودها مدته ٣ أيام من لحظة تفعيله.'
                : 'Subscribe with Vodafone Cash and your code appears automatically after payment. Free trials are requested on WhatsApp; a trial code lasts 3 days from activation.'}
            </p>
            {onGoToActivation && (
              <button
                type="button"
                onClick={onGoToActivation}
                className="px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white text-[11px] font-bold flex items-center gap-1.5 shrink-0"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {isArabic ? 'عندي كود تفعيل' : 'I have a code'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
