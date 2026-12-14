import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Copy, Loader2, AlertTriangle } from 'lucide-react';
import { fetchPaymentStatus, type PaymentStatus } from '../../lib/payments';
import { SUPPORT_WHATSAPP } from '../../lib/plans';

interface Props {
  refId: string;
  secret: string;
  isArabic: boolean;
}

const POLL_MS = 3000;
const GIVE_UP_MS = 3 * 60 * 1000;

/** صفحة الرجوع من بوابة الدفع: بتستنى تأكيد الدفع وتعرض كود التفعيل أوتوماتيك */
export const PaymentStatusPage: React.FC<Props> = ({ refId, secret, isArabic }) => {
  const [status, setStatus] = useState<PaymentStatus | null>(null);
  const [missing, setMissing] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [copied, setCopied] = useState(false);
  const started = useRef(Date.now());

  useEffect(() => {
    let stop = false;
    let timer: number | undefined;
    const tick = async () => {
      const s = await fetchPaymentStatus(refId, secret);
      if (stop) return;
      if (!s) {
        setMissing(true);
      } else {
        setMissing(false);
        setStatus(s);
        if (s.status === 'paid') return;
      }
      if (Date.now() - started.current > GIVE_UP_MS) {
        setTimedOut(true);
        return;
      }
      timer = window.setTimeout(tick, POLL_MS);
    };
    tick();
    return () => {
      stop = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [refId, secret]);

  const copy = async () => {
    if (!status?.code) return;
    try {
      await navigator.clipboard.writeText(status.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* المستخدم يقدر ينسخ يدوي */
    }
  };

  const goHome = () => {
    window.location.assign('/');
  };

  const wa = `https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent(
    isArabic ? `دفعت ومحتاج مساعدة في الكود. رقم الطلب: ${refId}` : `I paid and need help with my code. Order: ${refId}`
  )}`;

  return (
    <div dir={isArabic ? 'rtl' : 'ltr'} className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900 p-6 space-y-4 text-center" role="status" aria-live="polite">
        {status?.status === 'paid' && status.code ? (
          <>
            <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
            <h1 className="text-lg font-black">{isArabic ? 'تم الدفع بنجاح' : 'Payment successful'}</h1>
            <p className="text-xs text-slate-400">
              {isArabic ? `باقة ${status.plan} — ${status.months} شهر` : `${status.plan} plan — ${status.months} month(s)`}
            </p>
            <div className="p-4 rounded-2xl bg-slate-950 border border-emerald-500/30">
              <div className="text-[11px] text-slate-400 mb-1">{isArabic ? 'كود التفعيل بتاعك' : 'Your activation code'}</div>
              <div className="font-mono font-black text-base tracking-wider break-all select-all" dir="ltr">{status.code}</div>
            </div>
            <button type="button" onClick={copy} className="w-full py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-xs font-bold flex items-center justify-center gap-1.5">
              <Copy className="w-3.5 h-3.5" />
              {copied ? (isArabic ? 'اتنسخ' : 'Copied') : isArabic ? 'انسخ الكود' : 'Copy code'}
            </button>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              {isArabic
                ? 'احفظ الكود. لو معاك حساب: افتح التطبيق وادخل في «تفعيل كود تجديد». لو لسه جديد: سجّل حساب واكتب الكود.'
                : 'Keep this code. Existing account: open the app and use “Redeem renewal code”. New here: create an account and enter it.'}
            </p>
            <button type="button" onClick={goHome} className="w-full py-3 rounded-xl bg-brand-blue text-white text-xs font-black">
              {isArabic ? 'كمّل للتطبيق' : 'Continue to the app'}
            </button>
          </>
        ) : timedOut || (missing && !status) ? (
          <>
            <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto" />
            <h1 className="text-base font-black">{isArabic ? 'لسه مستنيين تأكيد الدفع' : 'Still waiting for payment confirmation'}</h1>
            <p className="text-xs text-slate-400 leading-relaxed">
              {isArabic
                ? 'لو خصمت الفلوس، الكود هيوصل خلال دقايق. افتح الصفحة دي تاني، أو كلّمنا على واتساب ومعاك رقم الطلب.'
                : 'If you were charged, your code will arrive within minutes. Reopen this page, or message us on WhatsApp with your order number.'}
            </p>
            <div className="text-[10px] font-mono text-slate-500 break-all" dir="ltr">{refId}</div>
            <a href={wa} target="_blank" rel="noopener noreferrer" className="block w-full py-3 rounded-xl bg-brand-whatsapp text-white text-xs font-black">
              {isArabic ? 'كلّمنا على واتساب' : 'WhatsApp us'}
            </a>
            <button type="button" onClick={() => window.location.reload()} className="w-full py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-xs font-bold">
              {isArabic ? 'حدّث' : 'Refresh'}
            </button>
          </>
        ) : (
          <>
            <Loader2 className="w-10 h-10 text-brand-blue-electric mx-auto animate-spin" />
            <h1 className="text-base font-black">{isArabic ? 'بنأكّد الدفع…' : 'Confirming your payment…'}</h1>
            <p className="text-xs text-slate-400">{isArabic ? 'ثواني وكودك يظهر هنا. متقفلش الصفحة.' : 'Your code will appear here in a moment. Keep this page open.'}</p>
          </>
        )}
      </div>
    </div>
  );
};
