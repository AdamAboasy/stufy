import React from 'react';
import { X, Check, Sparkles, MessageCircle, KeyRound } from 'lucide-react';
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
                      <a
                        href={planRequestUrl('subscribe', plan.id, who, isArabic)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2 py-2 rounded-xl bg-brand-whatsapp text-white text-[10px] font-bold text-center flex items-center justify-center gap-1"
                      >
                        <MessageCircle className="w-3 h-3" />
                        {isArabic ? 'اشترك الآن' : 'Subscribe now'}
                      </a>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-400 leading-relaxed">
            <p>
              {isArabic
                ? 'الاشتراك والتجربة بيتمّوا عن طريق واتساب: بتبعت طلبك ونرد عليك بكود تفعيل. كود التجربة مدته ٣ أيام من لحظة تفعيله.'
                : 'Subscription and trials go through WhatsApp: send your request and we reply with an activation code. A trial code lasts 3 days from activation.'}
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
