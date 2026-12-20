import React, { useMemo, useState } from 'react';
import {
  BadgeCheck,
  Ban,
  CheckCircle2,
  ClipboardCopy,
  Clock3,
  Image as ImageIcon,
  Mail,
  XCircle
} from 'lucide-react';
import { requestLabel, type PaymentRequest } from '../../lib/paymentRequests';

interface PaymentRequestsProps {
  isArabic: boolean;
  requests: PaymentRequest[];
  /** موافقة = توليد الكود + إيميل الطالب + تسجيل القرار (بيرجع true لو نجح) */
  onApprove: (request: PaymentRequest) => Promise<boolean>;
  onReject: (request: PaymentRequest, note: string) => Promise<boolean>;
}

type FilterKey = 'pending' | 'approved' | 'rejected' | 'all';

/**
 * تاب «طلبات الاشتراك»: الطالب حوّل ورفع صورة الإثبات، والأدمن بيوافق هنا
 * فيتولد الكود ويتبعت على إيميل الطالب — الفجوة 3 من خطة التنفيذ.
 */
export const PaymentRequests: React.FC<PaymentRequestsProps> = ({ isArabic, requests, onApprove, onReject }) => {
  const [filter, setFilter] = useState<FilterKey>('pending');
  const [openShot, setOpenShot] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const counts = useMemo(
    () => ({
      pending: requests.filter(r => r.status === 'pending').length,
      approved: requests.filter(r => r.status === 'approved').length,
      rejected: requests.filter(r => r.status === 'rejected').length,
      all: requests.length
    }),
    [requests]
  );

  const shown = filter === 'all' ? requests : requests.filter(r => r.status === filter);

  const statusChip = (status: PaymentRequest['status']) =>
    status === 'approved'
      ? { cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: <BadgeCheck aria-hidden="true" className="w-3.5 h-3.5" />, text: isArabic ? 'مقبول' : 'Approved' }
      : status === 'rejected'
      ? { cls: 'bg-red-50 text-red-700 border-red-200', icon: <XCircle aria-hidden="true" className="w-3.5 h-3.5" />, text: isArabic ? 'مرفوض' : 'Rejected' }
      : { cls: 'bg-amber-50 text-amber-800 border-amber-200', icon: <Clock3 aria-hidden="true" className="w-3.5 h-3.5" />, text: isArabic ? 'قيد المراجعة' : 'Pending' };

  const approve = async (req: PaymentRequest) => {
    setBusyId(req.id);
    try {
      await onApprove(req);
    } finally {
      setBusyId(null);
    }
  };

  const confirmReject = async (req: PaymentRequest) => {
    const note = rejectNote.trim();
    if (note.length < 3) return;
    setBusyId(req.id);
    try {
      const ok = await onReject(req, note);
      if (ok) {
        setRejectingId(null);
        setRejectNote('');
      }
    } finally {
      setBusyId(null);
    }
  };

  const copyCode = async (req: PaymentRequest) => {
    if (!req.code) return;
    try {
      await navigator.clipboard.writeText(req.code);
      setCopiedId(req.id);
      setTimeout(() => setCopiedId(c => (c === req.id ? null : c)), 1500);
    } catch {
      /* clipboard محظور — الكود ظاهر أصلاً */
    }
  };

  const TABS: { key: FilterKey; label: string }[] = [
    { key: 'pending', label: isArabic ? 'قيد المراجعة' : 'Pending' },
    { key: 'approved', label: isArabic ? 'مقبولة' : 'Approved' },
    { key: 'rejected', label: isArabic ? 'مرفوضة' : 'Rejected' },
    { key: 'all', label: isArabic ? 'الكل' : 'All' }
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-4" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="text-xl font-black text-slate-900">{isArabic ? 'طلبات الاشتراك' : 'Subscription requests'}</h2>
        <span className="text-xs text-slate-500">
          {isArabic ? 'موافقة = كود جديد + إيميل للطالب في نفس اللحظة' : 'Approve = new code + email to the student right away'}
        </span>
      </div>

      {/* فلاتر الحالة */}
      <div className="flex gap-2 flex-wrap">
        {TABS.map(t => {
          const active = filter === t.key;
          const n = counts[t.key];
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setFilter(t.key)}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
                active ? 'bg-brand-blue text-white border-brand-blue' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {t.label}
              {n > 0 && (
                <span className={`ms-1.5 inline-flex items-center justify-center min-w-[20px] h-5 px-1 rounded-full text-[10px] font-black ${active ? 'bg-white/25 text-white' : 'bg-slate-100 text-slate-600'}`}>
                  {n}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {shown.length === 0 && (
        <div className="p-8 rounded-2xl border border-slate-200 bg-white text-center text-sm text-slate-500">
          {isArabic ? 'مفيش طلبات في الحالة دي.' : 'No requests in this status.'}
        </div>
      )}

      <div className="space-y-3">
        {shown.map(req => {
          const chip = statusChip(req.status);
          const isRejecting = rejectingId === req.id;
          return (
            <article key={req.id} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              {/* رأس الكارت: الرقم + الحالة + التاريخ */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 text-xs font-black text-slate-900 bg-slate-100 border border-slate-200 rounded-full px-2.5 py-1 font-mono">
                  #{requestLabel(req.id)}
                </span>
                <div className="flex items-center gap-2">
                  <span className={`inline-flex items-center gap-1 text-[11px] font-bold border rounded-full px-2.5 py-1 ${chip.cls}`}>
                    {chip.icon}
                    {chip.text}
                  </span>
                  <time className="text-[11px] text-slate-500" dateTime={req.createdAt}>
                    {new Date(req.createdAt).toLocaleString(isArabic ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' })}
                  </time>
                </div>
              </div>

              {/* بيانات الطلب */}
              <div className="grid sm:grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                <p className="text-slate-900 font-bold">
                  {req.studentName}
                  <span className="text-slate-500 font-normal"> · {req.studentId}</span>
                </p>
                <p className="text-slate-700 font-bold sm:text-end">
                  {req.plan} · {req.months} {isArabic ? 'شهر' : 'mo'} · {req.priceEgp} {isArabic ? 'ج.م' : 'EGP'}
                </p>
                <p className="text-slate-600 inline-flex items-center gap-1 sm:col-span-2">
                  <Mail aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate" dir="ltr">{req.email}</span>
                </p>
              </div>

              {/* ملاحظة الطالب */}
              {req.note && <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-2.5 leading-relaxed">{req.note}</p>}

              {/* صورة الإثبات */}
              {req.screenshot && (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setOpenShot(openShot === req.id ? null : req.id)}
                    className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-bold text-brand-blue-dark hover:underline"
                  >
                    <ImageIcon aria-hidden="true" className="w-4 h-4" />
                    {openShot === req.id
                      ? isArabic ? 'إخفاء صورة الإثبات' : 'Hide proof image'
                      : isArabic ? 'شوف صورة الإثبات' : 'View proof image'}
                  </button>
                  {openShot === req.id && (
                    <img
                      src={req.screenshot}
                      alt={isArabic ? 'صورة إثبات التحويل' : 'Transfer proof'}
                      className="max-h-80 rounded-xl border border-slate-200 bg-slate-50"
                    />
                  )}
                </div>
              )}

              {/* قرار سابق */}
              {req.status !== 'pending' && (
                <div className="text-xs space-y-1 border-t border-slate-100 pt-2.5">
                  <p className="text-slate-500">
                    {isArabic ? 'قرار' : 'Decided by'} <span className="font-bold text-slate-700">{req.decidedBy}</span>
                    {req.decidedAt && (
                      <span> · {new Date(req.decidedAt).toLocaleString(isArabic ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                    )}
                  </p>
                  {req.decisionNote && <p className="text-slate-600">{req.decisionNote}</p>}
                  {req.status === 'approved' && req.code && (
                    <div className="flex items-center gap-2 flex-wrap pt-1">
                      <span className="font-mono font-black text-slate-900 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1" dir="ltr">
                        {req.code}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyCode(req)}
                        className="min-h-[36px] inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 hover:text-slate-900"
                      >
                        <ClipboardCopy aria-hidden="true" className="w-3.5 h-3.5" />
                        {copiedId === req.id ? (isArabic ? 'اتنسخ' : 'Copied') : isArabic ? 'نسخ' : 'Copy'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* إجراءات Pending */}
              {req.status === 'pending' && !isRejecting && (
                <div className="flex gap-2 flex-wrap pt-1">
                  <button
                    type="button"
                    onClick={() => approve(req)}
                    disabled={busyId === req.id}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <CheckCircle2 aria-hidden="true" className="w-4 h-4" />
                    {busyId === req.id
                      ? isArabic ? 'جاري الموافقة…' : 'Approving…'
                      : isArabic ? 'موافقة وإرسال الكود' : 'Approve & send code'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRejectingId(req.id);
                      setRejectNote('');
                    }}
                    disabled={busyId === req.id}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white border border-red-300 text-red-700 text-xs font-black inline-flex items-center gap-1.5 hover:bg-red-50 disabled:opacity-50"
                  >
                    <Ban aria-hidden="true" className="w-4 h-4" />
                    {isArabic ? 'رفض' : 'Reject'}
                  </button>
                </div>
              )}

              {/* نموذج الرفض */}
              {req.status === 'pending' && isRejecting && (
                <div className="space-y-2 border-t border-slate-100 pt-2.5">
                  <label className="text-xs font-bold text-slate-700 block">
                    {isArabic ? 'سبب الرفض (بيظهر للطالب)' : 'Reason (shown to the student)'}
                  </label>
                  <textarea
                    value={rejectNote}
                    onChange={e => setRejectNote(e.target.value)}
                    rows={2}
                    maxLength={300}
                    className="w-full text-sm rounded-xl border border-slate-300 bg-slate-50 p-3"
                    placeholder={isArabic ? 'مثال: صورة الإثبات مش واضحة' : 'e.g. proof image unreadable'}
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => confirmReject(req)}
                      disabled={rejectNote.trim().length < 3 || busyId === req.id}
                      className="min-h-[44px] px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black disabled:opacity-50"
                    >
                      {busyId === req.id ? (isArabic ? 'جاري…' : 'Working…') : isArabic ? 'تأكيد الرفض' : 'Confirm rejection'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRejectingId(null)}
                      className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold"
                    >
                      {isArabic ? 'إلغاء' : 'Cancel'}
                    </button>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
};
