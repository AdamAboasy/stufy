import React, { useState } from 'react';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { ShieldCheck } from 'lucide-react';
import { auth } from '../../lib/firebase';
import { Logo } from '../brand/Logo';
import { getAdminInvite, redeemAdminInvite } from '../../lib/invites';
import { ContactField } from '../ui/ContactField';
import { contactError, emailIssue } from '../../lib/contact';

interface AdminInviteAcceptProps {
  token: string;
  isArabic: boolean;
  onAccepted: () => void;
}

const errCode = (error: unknown): string =>
  (error as { code?: string } | null)?.code || '';

/** شاشة قبول دعوة الإدارة العليا: المدعو بيعمل كلمة مروره، وحسابه بيبقى أدمن */
export const AdminInviteAccept: React.FC<AdminInviteAcceptProps> = ({ token, isArabic, onAccepted }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fail = (ar: string, en: string) => setError(isArabic ? ar : en);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const clean = email.trim().toLowerCase();
    if (emailIssue(clean)) {
      return fail(
        contactError(emailIssue(clean), 'email', isArabic, clean).text,
        contactError(emailIssue(clean), 'email', false, clean).text
      );
    }
    if (password.length < 6) return fail('كلمة المرور لازم ٦ حروف على الأقل.', 'The password needs at least 6 characters.');
    if (password !== confirm) return fail('كلمة المرور مش زي تأكيدها.', 'The two passwords do not match.');

    setBusy(true);
    try {
      try {
        await createUserWithEmailAndPassword(auth, clean, password);
      } catch (error) {
        if (errCode(error) !== 'auth/email-already-in-use') throw error;
        // عنده حساب بالفعل — بنسجّل دخوله بدل ما نعمل حساب تاني
        await signInWithEmailAndPassword(auth, clean, password);
      }

      const invite = await getAdminInvite(token);
      if (!invite || invite.status !== 'pending' || invite.email !== clean) {
        await signOut(auth);
        return fail(
          'الدعوة دي مش على الإيميل ده، أو اتستخدمت قبل كده. اطلب دعوة جديدة من الإدارة.',
          'This invite is not for that address, or it was already used. Ask for a new invite.'
        );
      }
      if (new Date(invite.expiresAt).getTime() < Date.now()) {
        await signOut(auth);
        return fail('الدعوة انتهت. اطلب دعوة جديدة من الإدارة.', 'This invite has expired. Ask for a new one.');
      }

      const redeemed = await redeemAdminInvite(token);
      if (!redeemed.ok) {
        await signOut(auth);
        return fail('ماقدرناش نفعّل الدعوة. جرّب تاني أو اطلب دعوة جديدة.', 'The invite could not be activated. Try again or ask for a new invite.');
      }
      onAccepted();
    } catch (error) {
      const code = errCode(error);
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
        fail('فيه حساب بالإيميل ده بكلمة مرور تانية. اكتب كلمة المرور الصح.', 'An account already exists for that address with another password. Enter the right one.');
      } else if (code === 'auth/weak-password') {
        fail('كلمة المرور ضعيفة. اختار كلمة أقوى.', 'That password is too weak. Choose a stronger one.');
      } else if (code === 'auth/invalid-email') {
        fail('اكتب إيميل صح.', 'Enter a valid email.');
      } else {
        fail('حصلت مشكلة. جرّب تاني.', 'Something went wrong. Try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-800 flex flex-col items-center justify-center p-4 font-sans">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 shadow-sm">
        <div className="flex flex-col items-center text-center mb-5">
          <Logo variant="login" size={56} isArabic={isArabic} showText={false} />
          <h1 className="text-lg font-black text-slate-900 mt-2">
            {isArabic ? 'دعوة للإدارة العليا' : 'Super admin invite'}
          </h1>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
            {isArabic
              ? 'اكتب الإيميل اللي اتبعتت عليه الدعوة، واختار كلمة مرور. أول ما تدخل، حسابك بيبقى أدمن بصلاحيات الإدارة العليا.'
              : 'Enter the address the invite was sent to and choose a password. Once you are in, the account becomes a super admin.'}
          </p>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <ContactField
            kind="email"
            id="invite-email"
            label={isArabic ? 'الإيميل' : 'Email'}
            value={email}
            onChange={setEmail}
            isArabic={isArabic}
            required
            placeholder="name@example.com"
            inputClassName="min-h-[44px] bg-slate-50"
          />
          <div>
            <label htmlFor="invite-password" className="block text-[11px] font-bold text-slate-700 mb-1">
              {isArabic ? 'كلمة المرور' : 'Password'}
            </label>
            <input
              id="invite-password"
              type="password"
              required
              value={password}
              onChange={e => setPassword(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
            />
          </div>
          <div>
            <label htmlFor="invite-confirm" className="block text-[11px] font-bold text-slate-700 mb-1">
              {isArabic ? 'تأكيد كلمة المرور' : 'Confirm password'}
            </label>
            <input
              id="invite-confirm"
              type="password"
              required
              value={confirm}
              onChange={e => setConfirm(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-brand-blue text-sm font-bold text-white disabled:opacity-50"
          >
            <ShieldCheck aria-hidden="true" className="w-4 h-4" />
            {busy ? (isArabic ? 'لحظة...' : 'One moment...') : isArabic ? 'فعّل الدعوة وادخل' : 'Activate and sign in'}
          </button>
        </form>
      </div>
    </div>
  );
};
