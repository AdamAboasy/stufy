import React, { useEffect, useState } from 'react';
import { Copy, Mail, ShieldCheck, UserPlus, X } from 'lucide-react';
import { Button } from '../ui/button';
import { ContactField } from '../ui/ContactField';
import { contactError, emailIssue } from '../../lib/contact';
import {
  AdminInvite,
  buildInviteLink,
  createAdminInvite,
  listAdminInvites,
  revokeAdminInvite
} from '../../lib/invites';

interface AdminInvitesProps {
  isArabic: boolean;
  adminUid: string;
  adminName: string;
}

/** دعوة أدمن جديد للإدارة العليا: بنكتب إيميله، وبنطلع لينك دعوة نبعتله هو بنفسه */
export const AdminInvites: React.FC<AdminInvitesProps> = ({ isArabic, adminUid, adminName }) => {
  const [email, setEmail] = useState('');
  const [invites, setInvites] = useState<AdminInvite[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [lastLink, setLastLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const refresh = async () => setInvites(await listAdminInvites());

  useEffect(() => {
    void refresh();
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    // الإيميل لازم يبقى مظبوط قبل ما نعمل الدعوة (وإلا الدعوة بتروح لحد تاني)
    if (emailIssue(email)) {
      setMessage({
        kind: 'error',
        text: contactError(emailIssue(email), 'email', isArabic, email).text
      });
      return;
    }
    setBusy(true);
    setMessage(null);
    setCopied(false);
    const res = await createAdminInvite(email, adminUid, adminName);
    if (res.ok && res.token) {
      setLastLink(buildInviteLink(res.token));
      setEmail('');
      setMessage({
        kind: 'ok',
        text: isArabic
          ? 'الدعوة اتكتبت. ابعت اللينك اللي تحت للإيميل ده، وهو اللي هيدخله ويبقى أدمن.'
          : 'Invite created. Send the link below to that address; opening it makes them an admin.'
      });
      await refresh();
    } else {
      setMessage({
        kind: 'error',
        text:
          res.error === 'invalid-email'
            ? isArabic ? 'اكتب إيميل صح.' : 'Enter a valid email.'
            : isArabic ? 'الدعوة مااتكتبتش. جرّب تاني.' : 'The invite was not created. Try again.'
      });
    }
    setBusy(false);
  };

  const copy = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setMessage({
        kind: 'error',
        text: isArabic ? 'المتصفح منع النسخ. اختار اللينك وانسخه بإيدك.' : 'The browser blocked copying. Select the link and copy it yourself.'
      });
    }
  };

  const statusPill = (invite: AdminInvite) => {
    const map: Record<AdminInvite['status'], { ar: string; en: string; cls: string }> = {
      pending: { ar: 'مستنية', en: 'Pending', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
      redeemed: { ar: 'اتستخدمت', en: 'Used', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
      revoked: { ar: 'اتلغت', en: 'Revoked', cls: 'bg-slate-100 text-slate-600 border-slate-200' }
    };
    const item = map[invite.status];
    return (
      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${item.cls}`}>
        {isArabic ? item.ar : item.en}
      </span>
    );
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex items-center gap-2 mb-1">
          <UserPlus aria-hidden="true" className="w-4 h-4 text-brand-blue-dark" />
          <h2 className="text-sm font-black text-slate-900">
            {isArabic ? 'دعوة للإدارة العليا' : 'Invite a super admin'}
          </h2>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed mb-4">
          {isArabic
            ? 'اكتب إيميل الشخص، وابعتله اللينك اللي هيطلع. لما يفتحه ويعمل كلمة مروره، حسابه يبقى أدمن بصلاحيات الإدارة العليا.'
            : 'Enter the address, then send the link that appears. When they open it and set a password, their account becomes a super admin.'}
        </p>

        <form onSubmit={submit} className="flex flex-col sm:flex-row gap-2">
          <div className="flex-1">
            <ContactField
              kind="email"
              id="admin-invite-email"
              value={email}
              onChange={setEmail}
              isArabic={isArabic}
              required
              placeholder="name@example.com"
              inputClassName="min-h-[44px] bg-slate-50"
            />
          </div>
          <Button type="submit" disabled={busy || !email.trim()}>
            <Mail aria-hidden="true" className="w-4 h-4" />
            {isArabic ? 'اعمل دعوة' : 'Create invite'}
          </Button>
        </form>

        {message && (
          <p
            className={`mt-3 text-xs font-semibold ${
              message.kind === 'ok' ? 'text-emerald-700' : 'text-rose-700'
            }`}
            role="status"
          >
            {message.text}
          </p>
        )}

        {lastLink && (
          <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center gap-2 mb-2">
              <ShieldCheck aria-hidden="true" className="w-3.5 h-3.5 text-emerald-600" />
              <span className="text-[11px] font-bold text-slate-700">
                {isArabic ? 'لينك الدعوة' : 'Invite link'}
              </span>
            </div>
            <p dir="ltr" className="text-[11px] text-slate-700 break-all select-all">{lastLink}</p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void copy(lastLink)}
              className="mt-2"
            >
              <Copy aria-hidden="true" className="w-3.5 h-3.5" />
              {copied ? (isArabic ? 'اتنسخ' : 'Copied') : isArabic ? 'انسخ اللينك' : 'Copy link'}
            </Button>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <h3 className="text-xs font-black text-slate-900 mb-3">
          {isArabic ? 'الدعوات' : 'Invites'}
        </h3>
        {invites.length === 0 ? (
          <p className="text-xs text-slate-500">
            {isArabic ? 'مفيش دعوات لسه.' : 'No invites yet.'}
          </p>
        ) : (
          <ul className="space-y-2">
            {invites.map(invite => (
              <li key={invite.token} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                <span dir="ltr" className="text-xs font-semibold text-slate-800 break-all">{invite.email}</span>
                {statusPill(invite)}
                <span className="text-[10px] text-slate-500">
                  {isArabic ? 'لحد' : 'until'} {new Date(invite.expiresAt).toLocaleDateString(isArabic ? 'ar-EG' : 'en-GB')}
                </span>
                <span className="flex-1" />
                {invite.status === 'pending' && (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void copy(buildInviteLink(invite.token))}
                      className="text-[10px]"
                    >
                      <Copy aria-hidden="true" className="w-3 h-3" />
                      {isArabic ? 'اللينك' : 'Link'}
                    </Button>
                    <Button
                      variant="dangerQuiet"
                      size="sm"
                      onClick={async () => { await revokeAdminInvite(invite.token); await refresh(); }}
                      className="text-[10px]"
                    >
                      <X aria-hidden="true" className="w-3 h-3" />
                      {isArabic ? 'إلغاء' : 'Revoke'}
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
