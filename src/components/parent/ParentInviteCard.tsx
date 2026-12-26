import React, { useEffect, useState } from 'react';
import { Check, Copy, RefreshCw, Share2, Users } from 'lucide-react';
import type { ParentInvite, Student } from '../../types';
import { inviteMessage, parentInviteLink, whatsappShareUrl } from '../../lib/parentAccount';
import { createParentInvite, watchInvite } from '../../lib/parentsService';

interface Props {
  student: Student;
  isArabic: boolean;
  /** بيحدّث ملف الطالب بعد ما كود جديد يتعمل */
  onUpdated?: (invite: NonNullable<Student['parentInvite']>) => void;
}

/**
 * كارت دعوة ولي الأمر في إعدادات الطالب.
 * مكانه هنا عشان الكود ما يضيعش: الطالب يرجعلها في أي وقت ينسخ الكود أو
 * يبعت رسالة تانية، أو يعمل كود جديد لو الإيميل اتكتب غلط.
 */
export const ParentInviteCard: React.FC<Props> = ({ student, isArabic, onUpdated }) => {
  const invite = student.parentInvite || null;
  const [live, setLive] = useState<ParentInvite | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!invite?.code) return;
    return watchInvite(invite.code, setLive);
  }, [invite?.code]);

  if (!invite?.code) return null;

  const status = live?.status || invite.status || 'pending';
  const parentName = isArabic ? invite.nameAr : invite.nameEn;
  const studentName = isArabic ? student.fullNameAr || student.fullName : student.fullNameEn || student.fullName;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(invite.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError(isArabic ? 'ما قدرناش ننسخ. علّم على الكود وانسخه بإيدك.' : 'Could not copy. Select the code and copy it manually.');
    }
  };

  const reissue = async () => {
    setBusy(true);
    setError(null);
    const result = await createParentInvite(student.id, {
      nameAr: invite.nameAr,
      nameEn: invite.nameEn,
      phone: invite.phone,
      email: invite.email
    });
    setBusy(false);
    if (!result.ok || !result.code) {
      setError(isArabic ? 'ما قدرناش نعمل كود جديد. جرّب تاني.' : 'Could not create a new code. Try again.');
      return;
    }
    onUpdated?.({
      code: result.code,
      email: invite.email,
      nameAr: invite.nameAr,
      nameEn: invite.nameEn,
      phone: invite.phone,
      status: 'pending',
      createdAt: new Date().toISOString()
    });
  };

  return (
    <div className="panel rounded-2xl border border-slate-200 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
          <Users aria-hidden="true" className="w-4 h-4 text-brand-blue" />
          {isArabic ? 'حساب ولي الأمر' : 'Parent account'}
        </h3>
        <span
          className={`text-[10px] font-bold rounded-full px-2 py-0.5 border ${
            status === 'redeemed'
              ? 'bg-emerald-50 text-emerald-700 border-emerald-300/60'
              : status === 'revoked'
              ? 'bg-rose-50 text-rose-700 border-rose-300/60'
              : 'bg-amber-50 text-amber-700 border-amber-300/60'
          }`}
        >
          {status === 'redeemed'
            ? isArabic ? 'اتفتح' : 'Active'
            : status === 'revoked'
            ? isArabic ? 'ملغي' : 'Cancelled'
            : isArabic ? 'مستني ولي الأمر' : 'Waiting for parent'}
        </span>
      </div>

      <div className="text-[11px] text-slate-600 leading-relaxed">
        {isArabic
          ? `الدعوة متسجلة على ${parentName} — ${invite.email}. ابعتله الكود ده على واتساب، وهو يفتح التطبيق ويختار «دخول ولي الأمر» ويكتب الكود ويحدد كلمة مروره بنفسه.`
          : `Invite for ${parentName} — ${invite.email}. Send them this code on WhatsApp; they open the app, choose "Parent sign-in", enter the code and set their own password.`}
      </div>

      <div className="flex items-center gap-2">
        <code className="flex-1 min-w-0 break-all rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] font-mono text-slate-800" dir="ltr">
          {invite.code}
        </code>
        <button
          type="button"
          onClick={copy}
          aria-label={isArabic ? 'انسخ الكود' : 'Copy code'}
          className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-300 bg-surface hover:bg-slate-100 flex items-center justify-center text-slate-600"
        >
          {copied ? <Check aria-hidden="true" className="w-4 h-4 text-emerald-600" /> : <Copy aria-hidden="true" className="w-4 h-4" />}
        </button>
        <a
          href={whatsappShareUrl(
            inviteMessage(invite.code, studentName, parentName, isArabic, parentInviteLink(invite.code))
          )}
          target="_blank"
          rel="noreferrer"
          aria-label={isArabic ? 'ابعت على واتساب' : 'Send on WhatsApp'}
          className="min-h-[44px] min-w-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white flex items-center justify-center"
        >
          <Share2 aria-hidden="true" className="w-4 h-4" />
        </a>
      </div>

      {error && <p role="alert" className="text-[11px] text-rose-700">{error}</p>}

      <button
        type="button"
        onClick={reissue}
        disabled={busy}
        className="inline-flex min-h-[44px] items-center gap-1.5 px-1 text-[11px] font-bold text-brand-blue-dark hover:underline disabled:opacity-60"
      >
        <RefreshCw aria-hidden="true" className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
        {isArabic ? 'عمل كود جديد (لو الإيميل غلط أو الكود ضاع)' : 'New code (wrong email or lost code)'}
      </button>
    </div>
  );
};
