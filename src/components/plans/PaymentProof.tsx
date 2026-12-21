import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, ClipboardCopy, ImagePlus, Loader2, X } from 'lucide-react';
import { describePaymentError, requestLabel, type PaymentRequest } from '../../lib/paymentRequests';
import {
  compressImageFile,
  createPaymentRequest,
  subscribePaymentRequest
} from '../../lib/paymentRequestsStore';
import { monthLabel, priceFor } from '../../lib/pricing';
import { planDisplayName } from '../../lib/plans';
import type { SubscriptionPlan } from '../../types';

interface StudentLite {
  studentId: string;
  email: string;
  fullName?: string;
}

/** ملخص الباقة المختارة فوق الفورم */
const SummaryLine: React.FC<{ plan: SubscriptionPlan; months: number; isArabic: boolean }> = ({ plan, months, isArabic }) => {
  const price = priceFor(plan, months);
  return (
    <p className="text-xs font-black text-slate-900">
      {isArabic
        ? `${planDisplayName(plan, true)} · ${monthLabel(months, true)}${price !== null ? ` · ${price} جنيه` : ''}`
        : `${planDisplayName(plan, false)} · ${monthLabel(months, false)}${price !== null ? ` · ${price} EGP` : ''}`}
    </p>
  );
};

interface FormProps {
  isArabic: boolean;
  student: StudentLite;
  plan: SubscriptionPlan;
  months: number;
  /** أسطر المحافظ من البيئة: «الاسم: الرقم» لكل سطر */
  wallets: string[];
  onCreated: (id: string) => void;
  onCancel: () => void;
}

/**
 * شاشة «حوّل وارفع الإثبات»: أرقام المحافظ + المبلغ + صورة التحويل.
 * من غير واتساب ولا إيميل بره التطبيق (خطة الفجوة 3، خطوة 1).
 */
export const PaymentProofForm: React.FC<FormProps> = ({ isArabic, student, plan, months, wallets, onCreated, onCancel }) => {
  const [wallet, setWallet] = useState('');
  const [shot, setShot] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const price = priceFor(plan, months);
  const walletLabel = (line: string) => line.split(':')[0].trim() || line;

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setShot(null);
    try {
      const dataUrl = await compressImageFile(file);
      setShot(dataUrl);
    } catch {
      setError(isArabic ? 'مش قادرين نقرأ الصورة — جرّب صورة تانية.' : 'Could not read that image — try another one.');
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !shot) return;
    setBusy(true);
    setError(null);
    const res = await createPaymentRequest({
      studentId: student.studentId,
      studentName: student.fullName || '',
      email: student.email,
      plan,
      months,
      priceEgp: price ?? 0,
      wallet: walletLabel(wallet),
      screenshot: shot,
      note: note.trim() || undefined
    });
    setBusy(false);
    if (!res.ok) {
      setError(describePaymentError(res.error, isArabic));
      return;
    }
    onCreated(res.id);
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-sm font-black text-slate-900">{isArabic ? 'حوّل وارفع الإثبات' : 'Pay and upload proof'}</h3>
          <SummaryLine plan={plan} months={months} isArabic={isArabic} />
        </div>
        <button type="button" onClick={onCancel} aria-label={isArabic ? 'إغلاق' : 'Close'} className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
          <X aria-hidden="true" className="w-4 h-4" />
        </button>
      </div>

      {/* أرقام المحافظ */}
      <div className="p-3 rounded-2xl border border-slate-200 bg-slate-50 space-y-1.5">
        <p className="text-xs font-bold text-slate-700">{isArabic ? 'حوّل على:' : 'Transfer to:'}</p>
        {wallets.map(line => (
          <p key={line} dir="ltr" className="text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-lg px-2 py-1.5 text-right break-all">
            {line}
          </p>
        ))}
        <p className="text-[11px] text-slate-500 leading-relaxed">
          {isArabic ? `المبلغ: ${price ?? '—'} جنيه — بالظبط زي ما هو فوق.` : `Amount: ${price ?? '—'} EGP — exactly as above.`}
        </p>
      </div>

      <div className="space-y-1">
        <label htmlFor="pp-wallet" className="block text-xs font-semibold text-slate-600">
          {isArabic ? 'حوّلت على محفظة' : 'Wallet you sent to'}
        </label>
        <select
          id="pp-wallet"
          required
          value={wallet}
          onChange={e => setWallet(e.target.value)}
          className="w-full min-h-[44px] px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900"
        >
          <option value="">{isArabic ? 'اختار…' : 'Pick…'}</option>
          {wallets.map(line => (
            <option key={line} value={line}>{walletLabel(line)}</option>
          ))}
        </select>
      </div>

      <div className="space-y-1">
        <span className="block text-xs font-semibold text-slate-600">{isArabic ? 'صورة إثبات التحويل' : 'Transfer proof'}</span>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          aria-label={isArabic ? 'صورة إثبات التحويل' : 'Transfer proof image'}
          tabIndex={-1}
          className="sr-only"
          onChange={e => void pickFile(e.target.files?.[0])}
        />
        {shot ? (
          <div className="space-y-2">
            <img src={shot} alt={isArabic ? 'إثبات التحويل' : 'Transfer proof'} className="w-full max-h-56 object-contain rounded-xl border border-slate-200 bg-white" />
            <button type="button" onClick={() => { setShot(null); if (fileRef.current) fileRef.current.value = ''; }} className="min-h-[44px] px-2 text-xs font-bold text-brand-blue-dark">
              {isArabic ? 'غيّر الصورة' : 'Change image'}
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => fileRef.current?.click()} className="w-full min-h-[96px] rounded-xl border border-dashed border-slate-300 bg-slate-50 text-slate-600 text-xs font-bold flex flex-col items-center justify-center gap-1.5">
            <ImagePlus aria-hidden="true" className="w-5 h-5" />
            {isArabic ? 'صوّر أو اختار صورة التحويل' : 'Take or pick the transfer image'}
          </button>
        )}
      </div>

      <div className="space-y-1">
        <label htmlFor="pp-note" className="block text-xs font-semibold text-slate-600">
          {isArabic ? 'ملاحظة (اختياري)' : 'Note (optional)'}
        </label>
        <input
          id="pp-note"
          type="text"
          maxLength={200}
          value={note}
          onChange={e => setNote(e.target.value)}
          placeholder={isArabic ? 'رقم عملية التحويل أو أي تفاصيل' : 'Transfer reference or any details'}
          className="w-full min-h-[44px] px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-500"
        />
      </div>

      {error && (
        <p role="alert" className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{error}</p>
      )}

      <p className="text-[11px] text-slate-500 leading-relaxed">
        {isArabic
          ? 'بعد الرفع طلبك بيوصل للأدمن على طول، والكود بيوصلك على إيميلك بعد الموافقة — عادةً أقل من ساعة في وقت العمل.'
          : 'Once uploaded, your request reaches the admin right away, and the code arrives by email after approval — usually under an hour during working hours.'}
      </p>

      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className="min-h-[44px] px-4 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold">
          {isArabic ? 'رجوع' : 'Back'}
        </button>
        <button
          type="submit"
          disabled={busy || !shot || !wallet}
          className="min-h-[44px] flex-1 rounded-xl bg-brand-blue text-white text-xs font-bold disabled:opacity-60 flex items-center justify-center gap-1.5"
        >
          {busy && <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />}
          {busy ? (isArabic ? 'جارٍ الرفع…' : 'Uploading…') : (isArabic ? 'ارفع الإثبات' : 'Upload proof')}
        </button>
      </div>
    </form>
  );
};

interface TrackingProps {
  isArabic: boolean;
  requestId: string;
  /** فتح شاشة التفعيل بالكود جاهز */
  onGoToActivation?: (code?: string) => void;
  /** يبدأ طلب جديد بعد الرفض */
  onNewRequest?: () => void;
  onBack?: () => void;
}

/**
 * متابعة الطلب لحظياً: «طلبك وصل» ← «قيد المراجعة» ← موافق (بالكود) أو مرفوض.
 * بيقضي على رسالة «أنا حوّلت ومفيش رد» (خطة الفجوة 3، خطوة 3).
 */
export const PaymentTracking: React.FC<TrackingProps> = ({ isArabic, requestId, onGoToActivation, onNewRequest, onBack }) => {
  const [request, setRequest] = useState<PaymentRequest | null>(null);
  const [missing, setMissing] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setMissing(false);
    return subscribePaymentRequest(
      requestId,
      data => {
        if (data === null) setMissing(true);
        else setRequest(data);
      },
      () => setMissing(true)
    );
  }, [requestId]);

  if (missing) {
    return (
      <div className="space-y-3 text-center py-4">
        <p className="text-xs font-bold text-slate-600">{isArabic ? 'مفيش طلب بالرقم ده.' : 'No request with that number.'}</p>
        {onBack && (
          <button type="button" onClick={onBack} className="min-h-[44px] px-4 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold">
            {isArabic ? 'رجوع' : 'Back'}
          </button>
        )}
      </div>
    );
  }

  if (!request) {
    return <p role="status" className="text-xs text-slate-500 py-4">{isArabic ? 'بنحمّل طلبك…' : 'Loading your request…'}</p>;
  }

  const status = request.status;

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h3 className="text-sm font-black text-slate-900">{isArabic ? 'متابعة طلبك' : 'Your request'}</h3>
        <p className="text-xs text-slate-500" dir="ltr">#{requestLabel(requestId).slice(1)}</p>
      </div>

      <div className="p-3 rounded-2xl border border-slate-200 bg-slate-50 space-y-1 text-xs text-slate-600">
        <SummaryLine plan={request.plan} months={request.months} isArabic={isArabic} />
        <p>{isArabic ? `المحفظة: ${request.wallet}` : `Wallet: ${request.wallet}`}</p>
        <p>{isArabic ? `الإيميل: ${request.email}` : `Email: ${request.email}`}</p>
        {request.note && <p>{isArabic ? `ملاحظة: ${request.note}` : `Note: ${request.note}`}</p>}
      </div>

      {status === 'pending' && (
        <div className="p-3 rounded-2xl border border-amber-200 bg-amber-50 space-y-1">
          <p className="text-xs font-black text-amber-800">{isArabic ? '✓ طلبك وصل — قيد المراجعة' : '✓ Received — under review'}</p>
          <p className="text-[11px] text-amber-700 leading-relaxed">
            {isArabic
              ? 'الكود بيوصلك على إيميلك فور الموافقة، وبيظهر هنا كمان على طول.'
              : 'The code reaches your email right after approval, and it appears here instantly too.'}
          </p>
        </div>
      )}

      {status === 'approved' && (
        <div className="p-3 rounded-2xl border border-emerald-200 bg-emerald-50 space-y-2">
          <p className="text-xs font-black text-emerald-700">{isArabic ? '✓ تمت الموافقة — كودك جاهز' : '✓ Approved — your code is ready'}</p>
          <p dir="ltr" className="font-mono text-lg font-black text-slate-900 bg-white border border-emerald-200 rounded-xl px-3 py-2 text-center tracking-wider">
            {request.code}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(request.code || '').then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }).catch(() => undefined);
              }}
              className="min-h-[44px] px-3 rounded-xl bg-white border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              {copied ? <CheckCircle2 aria-hidden="true" className="w-4 h-4" /> : <ClipboardCopy aria-hidden="true" className="w-4 h-4" />}
              {copied ? (isArabic ? 'اتنسخ' : 'Copied') : (isArabic ? 'انسخ' : 'Copy')}
            </button>
            <button
              type="button"
              onClick={() => onGoToActivation?.(request.code)}
              className="min-h-[44px] flex-1 rounded-xl bg-brand-blue text-white text-xs font-bold flex items-center justify-center gap-1.5"
            >
              {isArabic ? 'اكتب الكود وفعّل' : 'Enter code & activate'}
              <ArrowRight aria-hidden="true" className="w-4 h-4 rtl:rotate-180" />
            </button>
          </div>
          <p className="text-[11px] text-emerald-700">{isArabic ? 'وصلك كمان على إيميلك.' : 'Also sent to your email.'}</p>
        </div>
      )}

      {status === 'rejected' && (
        <div className="p-3 rounded-2xl border border-red-200 bg-red-50 space-y-2">
          <p className="text-xs font-black text-red-700">{isArabic ? 'الطلب اترفض' : 'Request rejected'}</p>
          {request.decisionNote && <p className="text-[11px] text-red-700">{request.decisionNote}</p>}
          <button type="button" onClick={onNewRequest} className="min-h-[44px] w-full rounded-xl bg-brand-blue text-white text-xs font-bold">
            {isArabic ? 'ابعت طلب جديد' : 'Send a new request'}
          </button>
        </div>
      )}

      {onBack && status === 'pending' && (
        <button type="button" onClick={onBack} className="min-h-[44px] px-4 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold">
          {isArabic ? 'رجوع' : 'Back'}
        </button>
      )}
    </div>
  );
};
