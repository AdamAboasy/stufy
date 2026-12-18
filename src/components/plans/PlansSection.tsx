import React, { useState } from 'react';
import { Check, Play, Mail } from 'lucide-react';
import type { SubscriptionPlan } from '../../types';
import {
  SELLABLE_PLANS,
  planDisplayName,
  TRIAL_DAYS,
  isUnlimited,
  limitLabel,
  planRequestUrl,
  type WhatsAppWho
} from '../../lib/plans';
import { DURATIONS, monthLabel, priceFor, savingsPercent } from '../../lib/pricing';

/**
 * الأسماء المعروضة أربع فئات: مجاني · شاطر · دحيح · بطل.
 * القيم المخزّنة خمسة (Free/Basic/Pro/Elite VIP/Elite) — `Pro` و`Elite VIP`
 * الاتنين بيتعرضوا «دحيح» ويفرقوا في الحد (٦ مواد / ٨ مواد).
 * المصدر الواحد للأسماء: `planDisplayName` في `lib/plans`.
 */
const TIER_LABEL = (id: string): string => planDisplayName(id, true);

/** مقاسات موحّدة للأزرار: ارتفاع 44px (مناسب للمس) وخط 12px */
const BTN = 'min-h-[44px] px-3 py-2.5 rounded-xl text-xs font-bold text-center inline-flex items-center justify-center gap-1.5 w-full transition-colors';
const CHIP = 'min-h-[44px] px-1 py-1.5 rounded-xl border text-center flex flex-col items-center justify-center leading-tight';

interface PlansSectionProps {
  isArabic: boolean;
  who?: WhatsAppWho;
  /** الباقة الحالية (لو الطالب متسجّل) */
  current?: SubscriptionPlan | null;
  /** وضع الاختيار (التسجيل): الطالب يحدد باقة ومدة بس — من غير شراء ولا واتساب */
  onSelect?: (plan: SubscriptionPlan, months: number) => void;
  selected?: { plan: string; months: number } | null;
}

/** الباقات مباشرة: الطالب يختار الباقة والمدة ويبعت طلبه على واتساب */
export const PlansSection: React.FC<PlansSectionProps> = ({ isArabic, who = {}, current = null, onSelect, selected = null }) => {
  const [months, setMonths] = useState<Record<string, number>>({});
  // في وضع التسجيل: الطالب بيختار الفئة الأول، وبعدها تظهر باقاتها لوحدها
  const [tier, setTier] = useState<string>(selected?.plan && selected.plan !== 'Free' ? selected.plan : 'Basic');
  const monthsFor = (id: string) => months[id] ?? 3;

  return (
    <div className="space-y-3">
      {onSelect && (
        <div className="space-y-2">
          <p className="text-xs font-bold text-slate-700">{isArabic ? '١. اختار الفئة' : '1. Pick a tier'}</p>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5" role="group" aria-label={isArabic ? 'الفئة' : 'Tier'}>
            {SELLABLE_PLANS.map(p => {
              const on = tier === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setTier(p.id)}
                  className={`min-h-[44px] px-2 py-2 rounded-xl border text-xs font-bold ${on ? 'border-brand-blue bg-brand-blue text-white' : 'border-slate-200 bg-slate-50 text-slate-700'}`}
                >
                  {isArabic ? TIER_LABEL(p.id) : p.nameEn}
                </button>
              );
            })}
          </div>
          <p className="text-xs font-bold text-slate-700 pt-1">{isArabic ? '٢. اختار المدة' : '2. Pick a length'}</p>
        </div>
      )}
      <div className="grid grid-cols-1 gap-3">
        {SELLABLE_PLANS.filter(p => !onSelect || p.id === tier).map(plan => {
          const free = plan.id === 'Free';
          const isCurrent = current === plan.id;
          const isChosen = !!onSelect && selected?.plan === plan.id;
          const m = monthsFor(plan.id);
          const price = priceFor(plan.id, m);
          return (
            <div
              key={plan.id}
              className={`p-4 rounded-2xl border space-y-3 ${
                isCurrent || isChosen ? 'border-brand-blue/60 bg-brand-blue/10' : 'border-slate-200 bg-surface'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-black text-slate-900">{isArabic ? plan.nameAr : plan.nameEn}</div>
                {isCurrent && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-brand-blue/20 text-brand-blue-dark">
                    {isArabic ? 'باقتك' : 'Current'}
                  </span>
                )}
              </div>

              <div className="text-lg font-black text-slate-900">
                {limitLabel(plan.maxSubjects, isArabic)}
                {!isUnlimited(plan.maxSubjects) && (
                  <span className="text-xs font-bold text-slate-500 mx-1">{isArabic ? 'مواد كحد أقصى' : 'subjects max'}</span>
                )}
              </div>

              <ul className="text-xs text-slate-600 space-y-1">
                <li className="flex items-center gap-1.5">
                  <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  {isArabic ? 'خطة من كتاب الوزارة بدروسه وصفحاته' : 'Plan built from the ministry book'}
                </li>
                <li className="flex items-center gap-1.5">
                  <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  {isUnlimited(plan.maxSubjects)
                    ? isArabic ? 'كل مواد سنتك، حتى الاختيارية، من غير حد' : 'Every subject, optional ones too, no limit'
                    : isArabic ? 'تقدر تختار أقل من الحد' : 'Pick fewer if you like'}
                </li>
              </ul>

              {free ? (
                onSelect ? (
                  // الباقة المجانية بتتختار زيهم: من غيرها خطوة الباقة بتفضل فاضية والتسجيل بيقف
                  <button
                    type="button"
                    aria-pressed={isChosen}
                    onClick={() => onSelect(plan.id, 0)}
                    className={`${BTN} ${isChosen ? 'bg-brand-blue-dark text-white' : 'bg-brand-blue text-white hover:bg-brand-blue-dark'}`}
                  >
                    {isChosen && <Check aria-hidden="true" className="w-4 h-4" />}
                    {isChosen
                      ? isArabic ? 'تم اختيار المجانية' : 'Free selected'
                      : isArabic ? 'اختار المجانية (من غير اشتراك)' : 'Choose Free (no subscription)'}
                  </button>
                ) : (
                  <p className="text-xs text-slate-500">{isArabic ? 'متاحة من غير اشتراك.' : 'Available without a subscription.'}</p>
                )
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={isArabic ? 'مدة الاشتراك' : 'Subscription length'}>
                    {DURATIONS.map(d => {
                      const save = savingsPercent(plan.id, d);
                      const on = m === d;
                      return (
                        <button
                          key={d}
                          type="button"
                          aria-pressed={on}
                          onClick={() => {
                            setMonths(prev => ({ ...prev, [plan.id]: d }));
                            if (isChosen) onSelect?.(plan.id, d);
                          }}
                          className={`${CHIP} ${on ? 'border-brand-whatsapp bg-brand-whatsapp/15' : 'border-slate-200 bg-slate-50'}`}
                        >
                          <span className="text-xs font-bold text-slate-700 leading-tight">{monthLabel(d, isArabic)}</span>
                          <span className="text-xs font-black text-slate-900">{priceFor(plan.id, d)}</span>
                          {save > 0 && <span className="text-[10px] text-emerald-700">-{save}%</span>}
                        </button>
                      );
                    })}
                  </div>

                  {onSelect ? (
                    <button
                      type="button"
                      aria-pressed={isChosen}
                      onClick={() => onSelect(plan.id, m)}
                      className={`${BTN} ${isChosen ? 'bg-brand-blue-dark text-white' : 'bg-brand-blue text-white hover:bg-brand-blue-dark'}`}
                    >
                      {isChosen && <Check aria-hidden="true" className="w-4 h-4" />}
                      {isChosen
                        ? isArabic ? `تم اختيار ${isArabic ? plan.nameAr : plan.nameEn} (${price} جنيه)` : `${plan.nameEn} selected (${price} EGP)`
                        : isArabic ? `اختار ${plan.nameAr} (${price} جنيه)` : `Choose ${plan.nameEn} (${price} EGP)`}
                    </button>
                  ) : (
                    <>
                  <a
                    href={planRequestUrl('subscribe', plan.id, who, isArabic, {
                      months: m,
                      price: price ?? undefined,
                      monthsLabel: monthLabel(m, isArabic)
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${BTN} bg-brand-blue text-white hover:bg-brand-blue-dark`}
                  >
                    <Mail aria-hidden="true" className="w-4 h-4" />
                    {isArabic ? `اطلب الاشتراك (${price} جنيه)` : `Request (${price} EGP)`}
                  </a>
                  <a
                    href={planRequestUrl('trial', plan.id, who, isArabic)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${BTN} bg-brand-blue text-white hover:bg-brand-blue-dark`}
                  >
                    <Play aria-hidden="true" className="w-4 h-4" />
                    {isArabic ? `جرّب ${TRIAL_DAYS} أيام مجاناً` : `${TRIAL_DAYS}-day free trial`}
                  </a>
                    </>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
      {!onSelect && (
      <p className="text-xs text-slate-500 leading-relaxed">
        {isArabic
          ? 'اختار الباقة والمدة واضغط «اطلب الاشتراك»: هتفتح لك رسالة إيميل جاهزة بالباقة والسعر. بعد التحويل بنبعتلك كود التفعيل. كود التجربة مدته ٣ أيام من لحظة تفعيله.'
          : 'Pick a plan and a length, then tap “Request”: a ready email message opens with the plan and price. After you pay we send your activation code. A trial code lasts 3 days from activation.'}
      </p>
      )}
    </div>
  );
};
