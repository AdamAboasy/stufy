import React, { useState } from 'react';
import { KeyRound, LogOut, Mail, CheckCircle2 } from 'lucide-react';
import { Logo } from '../brand/Logo';
import type { Student } from '../../types';
import { planRequestUrl } from '../../lib/plans';
import { monthLabel, priceFor } from '../../lib/pricing';

interface Props {
  student: Student;
  isArabic: boolean;
  /** بيرجّع success/error — لما ينجح التطبيق بيفتح الصفحة العادية */
  onActivate: (code: string) => Promise<{ success: boolean; error?: string }>;
  onLogout: () => void;
  /** الإيميل لفريق SSP اتبعت؟ (null = لسه بيتبعت/مش معروف) */
  emailSent?: boolean | null;
}

/** صفحة «مستني كود التفعيل» — بتفضل لحد ما الطالب يدخل كود صحيح */
export const PendingActivationPage: React.FC<Props> = ({ student, isArabic, onActivate, onLogout, emailSent = null }) => {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const plan = student.requestedPlan;
  const months = student.requestedMonths || 0;
  const price = plan ? priceFor(plan, months) : null;
  const name = isArabic ? student.fullNameAr || student.fullName : student.fullNameEn || student.fullName;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = code.trim().toUpperCase();
    if (!clean) {
      setError(isArabic ? 'اكتب كود التفعيل.' : 'Enter your activation code.');
      return;
    }
    setBusy(true);
    setError(null);
    const res = await onActivate(clean);
    setBusy(false);
    if (!res.success) setError(res.error || (isArabic ? 'الكود غير صالح.' : 'Invalid code.'));
  };

  return (
    <div className="min-h-screen bg-surface text-slate-800 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md panel rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-md space-y-5">
        <Logo variant="main" size="md" isArabic={isArabic} />

        <div className="space-y-1">
          <h1 className="text-lg font-black text-slate-900">
            {isArabic ? `أهلاً ${name}، حسابك اتعمل` : `Welcome ${name}, your account is ready`}
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            {isArabic
              ? 'فاضل خطوة واحدة: اكتب كود التفعيل اللي هيوصلك بعد التحويل، وهتفتحلك صفحتك فوراً.'
              : 'One step left: enter the activation code you get after payment and your page opens right away.'}
          </p>
        </div>

        {plan && (
          <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
            <div className="font-bold text-slate-900">{isArabic ? 'طلبك' : 'Your request'}</div>
            <div>
              {plan}, {monthLabel(months, isArabic)}
              {price ? (isArabic ? `، ${price} جنيه` : `، ${price} EGP`) : ''}
            </div>
            {emailSent === true && (
              <div className="flex items-center gap-1.5 text-emerald-700">
                <CheckCircle2 aria-hidden="true" className="w-3.5 h-3.5" />
                {isArabic ? 'وصلت بياناتك لفريق SSP.' : 'Your details reached the SSP team.'}
              </div>
            )}
          </div>
        )}

        <form onSubmit={submit} className="space-y-2.5">
          <label htmlFor="pending-code" className="block text-xs font-bold text-brand-blue-dark flex items-center gap-1.5">
            <KeyRound aria-hidden="true" className="w-3.5 h-3.5" />
            {isArabic ? 'كود التفعيل' : 'Activation code'}
          </label>
          <input
            id="pending-code"
            type="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            dir="ltr"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'pending-code-error' : undefined}
            value={code}
            onChange={e => setCode(e.target.value.toUpperCase())}
            placeholder="SSP-PRO-2026-XXXX"
            className="w-full px-4 py-2.5 rounded-xl bg-surface border border-brand-blue/40 focus:border-brand-blue-dark text-slate-900 font-mono text-xs uppercase tracking-wider"
          />
          {error && (
            <div id="pending-code-error" role="alert" className="p-3 rounded-xl bg-red-50 border border-red-300/60 text-red-800 text-xs">
              {error}
            </div>
          )}
          <button
            type="submit"
            disabled={busy}
            className="min-h-[44px] w-full px-3 py-2.5 rounded-xl font-bold text-xs text-white bg-brand-blue hover:bg-brand-blue-dark inline-flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {busy ? (
              <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : (
              <>
                <KeyRound aria-hidden="true" className="w-4 h-4" />
                {isArabic ? 'تفعيل وفتح صفحتي' : 'Activate & open my page'}
              </>
            )}
          </button>
        </form>

        <div className="grid grid-cols-1 gap-2">
          <div className="rounded-xl border border-slate-300 bg-slate-50 p-3 text-center space-y-1">
            <p className="text-[11px] text-slate-600">
              {isArabic ? 'الكود بيتبعت من الإدارة على الإيميل ده:' : 'The code comes from the admin at this address:'}
            </p>
            <a
              href={`mailto:smartstudyplanner641@gmail.com?subject=${encodeURIComponent(isArabic ? 'طلب كود تفعيل SSP' : 'SSP activation code request')}&body=${encodeURIComponent((isArabic ? 'الإيميل: ' : 'Email: ') + (student.email || ''))}`}
              className="inline-flex min-h-[44px] items-center text-xs font-black text-brand-blue-dark underline break-all select-all"
            >
              smartstudyplanner641@gmail.com
            </a>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="min-h-[44px] w-full px-3 py-2.5 rounded-xl font-bold text-xs text-slate-700 bg-slate-50 border border-slate-300 hover:bg-slate-100 inline-flex items-center justify-center gap-2"
          >
            <LogOut aria-hidden="true" className="w-4 h-4" />
            {isArabic ? 'تسجيل الخروج' : 'Sign out'}
          </button>
        </div>
      </div>
    </div>
  );
};
