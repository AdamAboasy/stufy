import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, LogOut, MailCheck } from 'lucide-react';
import { Logo } from '../brand/Logo';
import { refreshOwnVerification, resendOwnVerification } from '../../lib/authService';

interface Props {
  email: string;
  isArabic: boolean;
  /** الإيميل اتأكد فعلاً — نفتح لوحة ولي الأمر */
  onVerified: () => void;
  onLogout: () => void;
}

/**
 * خطوة تأكيد إيميل ولي الأمر.
 * ==========================
 * الحساب بيتعمل بكود الدعوة، بس الوصول لملف الطالب متوقف على إن الإيميل
 * متأكد منه Firebase — عشان «معايا الكود» لوحده ما يبقاش كفاية لو حد تاني
 * وصله. القواعد بتقرا `email_verified` من التوكن، فبعد التأكيد لازم توكن جديد.
 */
export const ParentVerifyEmailPage: React.FC<Props> = ({ email, isArabic, onVerified, onLogout }) => {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resend = async () => {
    setBusy(true);
    setError(null);
    const result = await resendOwnVerification();
    setBusy(false);
    if (!result.ok) {
      setError(
        result.error === 'auth/too-many-requests'
          ? isArabic ? 'محاولات كثيرة. استنى شوية وجرّب تاني.' : 'Too many attempts. Wait a bit and try again.'
          : isArabic ? 'ما قدرناش نبعت الرسالة. جرّب تاني.' : 'Could not send the email. Try again.'
      );
      return;
    }
    setSent(true);
  };

  const check = async () => {
    setBusy(true);
    setError(null);
    const ok = await refreshOwnVerification();
    setBusy(false);
    if (ok) {
      onVerified();
      return;
    }
    setError(
      isArabic
        ? 'لسه الإيميل ما اتأكدش. افتح الرسالة واضغط الرابط، وبعدها اضغط «تحققت».'
        : 'The email is not verified yet. Open the message and tap the link, then press "I verified".'
    );
  };

  return (
    <div className="min-h-screen bg-surface text-slate-800 flex flex-col justify-between p-4 sm:p-6">
      <header className="max-w-xl mx-auto w-full flex items-center justify-between py-3 border-b border-slate-200/80">
        <Logo variant="main" size="md" isArabic={isArabic} />
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex min-h-[44px] items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-50 hover:bg-slate-200 text-slate-600 border border-slate-300/60"
        >
          <LogOut aria-hidden="true" className="w-3.5 h-3.5" />
          <span>{isArabic ? 'خروج' : 'Sign out'}</span>
        </button>
      </header>

      <main className="max-w-xl mx-auto w-full my-6">
        <div className="panel rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-md space-y-4 text-center">
          <MailCheck aria-hidden="true" className="w-12 h-12 text-brand-blue mx-auto" />
          <h1 className="text-lg font-black text-slate-900">
            {isArabic ? 'أكد بريدك الأول' : 'Confirm your email first'}
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            {isArabic
              ? 'بعتنا رسالة تأكيد على بريدك. افتحها واضغط الرابط، وبعدها ارجع هنا واضغط «تحققت». ده اللي بيضمن إن حد تاني مش بيشوف بيانات ابنك.'
              : "We sent a confirmation email. Open it, tap the link, come back and press \"I verified\". This is what keeps anyone else from seeing your child's data."}
          </p>
          <p className="text-[11px] text-slate-500 font-mono break-all" dir="ltr">{email}</p>

          <div className="p-3 rounded-2xl bg-amber-50/70 border border-amber-300/50 text-[11px] text-amber-900 leading-relaxed text-start">
            {isArabic
              ? 'مش لاقي الرسالة؟ بص في مجلد الـ Spam/Promotions، أو اضغط «ابعت تاني».'
              : 'No email? Check the spam/promotions folder, or press "Send again".'}
          </div>

          {sent && (
            <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-300/50 text-[11px] text-emerald-800 flex items-center justify-center gap-2">
              <CheckCircle2 aria-hidden="true" className="w-4 h-4" />
              {isArabic ? 'بعتنالك رسالة تانية.' : 'We sent it again.'}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-2xl bg-red-50/70 border border-red-300/50 text-red-800 text-xs flex items-start gap-2 text-start">
              <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{error}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={check}
              disabled={busy}
              className="min-h-[44px] flex-1 rounded-xl bg-brand-blue hover:bg-brand-blue-dark text-white text-xs font-bold disabled:opacity-60"
            >
              {isArabic ? 'تحققت' : 'I verified'}
            </button>
            <button
              type="button"
              onClick={resend}
              disabled={busy}
              className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-surface hover:bg-slate-100 text-slate-700 text-xs font-bold disabled:opacity-60"
            >
              {isArabic ? 'ابعت تاني' : 'Send again'}
            </button>
          </div>
        </div>
      </main>

      <footer className="max-w-xl mx-auto w-full text-center text-[10px] text-slate-500 py-3">
        {isArabic ? 'SSP — متابعة ولي الأمر' : 'SSP — Parent follow-up'}
      </footer>
    </div>
  );
};
