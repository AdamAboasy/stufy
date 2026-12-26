import React, { useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, KeyRound, Lock, Mail, Phone, User } from 'lucide-react';
import { Logo } from '../brand/Logo';
import { passwordIssue, passwordIssueMessage } from '../../lib/passwordPolicy';
import {
  cleanPhone,
  isValidEmail,
  normalizeInviteCode,
  parentAuthErrorText,
  type ParentDraft
} from '../../lib/parentAccount';
import { ContactField } from '../ui/ContactField';
import { contactError, phoneIssue } from '../../lib/contact';
import { getParentInvite, redeemParentInvite } from '../../lib/parentsService';
import { adminSignOut } from '../../lib/authService';
import type { ParentInvite } from '../../types';

interface Props {
  /** الكود جاي من اللينك: بيتحط في الخانة ويتحقق منه لوحده */
  initialCode?: string;
  isArabic: boolean;
  /** بعد ما الحساب يتعمل — بنرجّعه لصفحة الدخول */
  onDone: () => void;
  onBack: () => void;
}

/**
 * صفحة ولي الأمر: بيدخل بكود الدعوة اللي وصله من ابنه، ويحدد كلمة مروره بنفسه.
 * ============================================================
 * الطالب ما بيعرفش كلمة المرور دي — الكود هو التصريح بس، والحساب بيتعمل
 * بالإيميل اللي الكود متسجل عليه.
 */
export const ParentInviteRedeemPage: React.FC<Props> = ({ isArabic, onDone, onBack, initialCode }) => {
  const [codeInput, setCodeInput] = useState(initialCode ? initialCode : '');
  const [invite, setInvite] = useState<ParentInvite | null>(null);
  const [draft, setDraft] = useState<{ nameAr: string; nameEn: string; phone: string; password: string; password2: string }>({
    nameAr: '',
    nameEn: '',
    phone: '',
    password: '',
    password2: ''
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** التليفون اتأكدنا منه إنه غلط عند الإرسال */
  const [badContact, setBadContact] = useState(false);
  // كود الخطأ محفوظ لوحده: بعض الحالات (زي وجود جلسة لحساب تاني) محتاجة زرار
  // مش رسالة بس، والنص لوحده مش كفاية نعرف منه الحالة
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const lookup = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const code = normalizeInviteCode(codeInput);
    if (!code) {
      setError(isArabic ? 'الكود ناقص. شكله PAR-XXXX-XXXX-XXXX-XXXX.' : 'The code looks incomplete. It should be PAR-XXXX-XXXX-XXXX-XXXX.');
      return;
    }
    setBusy(true);
    setError(null);
    const found = await getParentInvite(code);
    setBusy(false);
    if (!found.ok || !found.invite) {
      setError(parentAuthErrorText(found.error || 'invite-invalid', isArabic));
      return;
    }
    setInvite(found.invite);
    setDraft(prev => ({
      ...prev,
      nameAr: found.invite!.nameAr || '',
      nameEn: found.invite!.nameEn || '',
      phone: found.invite!.phone || ''
    }));
  };

  // الكود اللي جه من اللينك بيتحقق منه لوحده، فولي الأمر ما بيكتبش حاجة
  const autoChecked = React.useRef(false);
  React.useEffect(() => {
    if (autoChecked.current) return;
    if (!initialCode) return;
    if (!normalizeInviteCode(initialCode)) return;
    autoChecked.current = true;
    void lookup();
    // lookup ثابت في الجسم ده ومش محتاج يتنادى تاني
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCode]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invite) return;
    if (!draft.nameAr.trim() || !draft.nameEn.trim()) {
      setError(isArabic ? 'اكتب اسمك بالعربي وبالإنجليزي.' : 'Enter your name in Arabic and in English.');
      return;
    }
    if (phoneIssue(cleanPhone(draft.phone))) {
      setBadContact(true);
      setError(
        contactError(phoneIssue(cleanPhone(draft.phone)), 'phone', isArabic, draft.phone).text
      );
      return;
    }
    const issue = passwordIssue(draft.password);
    if (issue) {
      setError(passwordIssueMessage(issue, isArabic));
      return;
    }
    if (draft.password !== draft.password2) {
      setError(isArabic ? 'تأكيد كلمة المرور غير مطابق.' : 'Passwords do not match.');
      return;
    }
    setBusy(true);
    setError(null);
    setErrorCode(null);
    const result = await redeemParentInvite({
      code: invite.code,
      password: draft.password,
      nameAr: draft.nameAr,
      nameEn: draft.nameEn,
      phone: draft.phone
    });
    setBusy(false);
    if (!result.ok) {
      setErrorCode(result.error || 'unknown');
      setError(parentAuthErrorText(result.error || 'unknown', isArabic));
      return;
    }
    setDone(invite.email);
  };

  const studentName = invite ? (isArabic ? invite.nameAr : invite.nameEn) : '';

  if (done) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-4">
        <div className="w-full max-w-md panel rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-md space-y-5 text-center">
          <CheckCircle2 aria-hidden="true" className="w-14 h-14 text-emerald-600 mx-auto" />
          <h1 className="text-xl font-black text-slate-900">{isArabic ? 'تم التسجيل بنجاح' : 'Registered successfully'}</h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            {isArabic
              ? 'حسابك اتفتح. بعتنا لك رسالة تأكيد على بريدك — افتحها واضغط الرابط، وبعدها ادخل بالإيميل وكلمة المرور.'
              : 'Your account is ready. We sent a confirmation email — open it and tap the link, then sign in with your email and password.'}
          </p>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            {isArabic
              ? 'لو مش لاقي الرسالة، بص في مجلد الـ Spam. تقدر تطلب رسالة تانية من صفحة الدخول.'
              : 'If you cannot find it, check the spam folder. You can resend it from the sign-in page.'}
          </p>
          <button
            type="button"
            onClick={onDone}
            className="min-h-[44px] w-full rounded-xl bg-brand-blue hover:bg-brand-blue-dark text-white text-xs font-bold"
          >
            {isArabic ? 'روح لصفحة الدخول' : 'Go to sign-in'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface text-slate-800 flex flex-col justify-between p-4 sm:p-6">
      <header className="max-w-xl mx-auto w-full flex items-center justify-between py-3 border-b border-slate-200/80">
        <Logo variant="main" size="md" isArabic={isArabic} />
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[44px] items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-50 hover:bg-slate-200 text-slate-600 border border-slate-300/60"
        >
          {isArabic ? <ArrowRight aria-hidden="true" className="w-3.5 h-3.5" /> : null}
          <span>{isArabic ? 'رجوع' : 'Back'}</span>
        </button>
      </header>

      <main className="max-w-xl mx-auto w-full my-6">
        <div className="panel rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-md space-y-5">
          <div className="space-y-1">
            <h1 className="text-lg font-black text-slate-900">{isArabic ? 'دخول ولي الأمر' : 'Parent sign-in'}</h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              {isArabic
                ? 'اكتب كود الدعوة اللي وصلك من ابنك أو بنتك، وبعدها اختار كلمة مرورك بنفسك. مفيش حد تاني بيعرفها.'
                : 'Enter the invite code your child sent you, then choose your own password. Nobody else knows it.'}
            </p>
          </div>

          {!invite ? (
            <form onSubmit={lookup} className="space-y-3">
              <label htmlFor="invite-code" className="block text-xs font-semibold text-slate-600">
                {isArabic ? 'كود الدعوة' : 'Invite code'}
              </label>
              <div className="relative">
                <input
                  id="invite-code"
                  type="text"
                  dir="ltr"
                  autoComplete="off"
                  spellCheck={false}
                  value={codeInput}
                  onChange={e => setCodeInput(e.target.value.toUpperCase())}
                  placeholder="PAR-XXXX-XXXX-XXXX-XXXX"
                  className="w-full px-4 py-2.5 rounded-xl bg-surface border border-slate-300 focus:border-brand-blue-dark text-slate-900 text-xs font-mono tracking-wider pl-10"
                />
                <KeyRound aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3 left-3.5" />
              </div>
              {error && (
                <div className="p-3 rounded-2xl bg-red-50/70 border border-red-300/50 text-red-800 text-xs flex items-start gap-2">
                  <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{error}</span>
                </div>
              )}
              <button
                type="submit"
                disabled={busy}
                className="min-h-[44px] w-full rounded-xl bg-brand-blue hover:bg-brand-blue-dark text-white text-xs font-bold disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {busy ? <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : isArabic ? 'تحقق من الكود' : 'Check code'}
              </button>
            </form>
          ) : (
            <form onSubmit={create} className="space-y-3.5" noValidate>
              <div className="p-3 rounded-2xl bg-emerald-50/60 border border-emerald-300/40 text-xs text-emerald-900 leading-relaxed">
                {isArabic
                  ? `الكود صحيح. الدعوة باسم ${studentName}. كمّل بياناتك واختار كلمة مرورك.`
                  : `Code accepted. The invite is from ${studentName}. Finish your details and choose a password.`}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="p-name-ar" className="block text-xs font-semibold text-slate-600 mb-1">
                    {isArabic ? 'اسمك بالعربي' : 'Your name in Arabic'}
                  </label>
                  <div className="relative">
                    <input
                      id="p-name-ar"
                      type="text"
                      value={draft.nameAr}
                      onChange={e => setDraft(p => ({ ...p, nameAr: e.target.value }))}
                      className="w-full px-4 py-2.5 rounded-xl bg-surface border border-slate-300 focus:border-brand-blue-dark text-slate-900 text-xs pl-10 rtl:pl-4 rtl:pr-10"
                    />
                    <User aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3 left-3.5 rtl:left-auto rtl:right-3.5" />
                  </div>
                </div>
                <div>
                  <label htmlFor="p-name-en" className="block text-xs font-semibold text-slate-600 mb-1">
                    {isArabic ? 'اسمك بالإنجليزي' : 'Your name in English'}
                  </label>
                  <div className="relative">
                    <input
                      id="p-name-en"
                      type="text"
                      dir="ltr"
                      value={draft.nameEn}
                      onChange={e => setDraft(p => ({ ...p, nameEn: e.target.value }))}
                      className="w-full px-4 py-2.5 rounded-xl bg-surface border border-slate-300 focus:border-brand-blue-dark text-slate-900 text-xs pl-10"
                    />
                    <User aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3 left-3.5" />
                  </div>
                </div>
              </div>

              <ContactField
                kind="phone"
                id="p-phone"
                label={isArabic ? 'رقم تليفونك' : 'Your phone number'}
                value={draft.phone}
                onChange={v => {
                  setDraft(p => ({ ...p, phone: v }));
                  if (badContact) setBadContact(false);
                }}
                forceError={badContact}
                isArabic={isArabic}
                autoComplete="tel"
                placeholder="01012345678"
                inputClassName="font-mono"
                icon={<Phone aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3 left-3.5" />}
              />

              <div>
                <label htmlFor="p-email" className="block text-xs font-semibold text-slate-600 mb-1">
                  {isArabic ? 'الإيميل (من الكود، مش بيتغير)' : 'Email (from the code, not editable)'}
                </label>
                <div className="relative">
                  <input
                    id="p-email"
                    type="email"
                    dir="ltr"
                    readOnly
                    value={invite.email}
                    className="w-full px-4 py-2.5 rounded-xl bg-slate-100 border border-slate-300 text-slate-600 text-xs pl-10"
                  />
                  <Mail aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3 left-3.5" />
                </div>
                {!isValidEmail(invite.email) && (
                  <p className="text-[11px] text-rose-700 mt-1">
                    {isArabic ? 'الإيميل ده مش صحيح — اطلب من ابنك كود جديد.' : 'This email is not valid — ask your child for a new code.'}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="p-pass" className="block text-xs font-semibold text-slate-600 mb-1">
                    {isArabic ? 'كلمة المرور' : 'Password'}
                  </label>
                  <div className="relative">
                    <input
                      id="p-pass"
                      type="password"
                      autoComplete="new-password"
                      value={draft.password}
                      onChange={e => setDraft(p => ({ ...p, password: e.target.value }))}
                      className="w-full px-4 py-2.5 rounded-xl bg-surface border border-slate-300 focus:border-brand-blue-dark text-slate-900 text-xs pl-10"
                    />
                    <Lock aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3 left-3.5" />
                  </div>
                </div>
                <div>
                  <label htmlFor="p-pass2" className="block text-xs font-semibold text-slate-600 mb-1">
                    {isArabic ? 'تأكيد كلمة المرور' : 'Confirm password'}
                  </label>
                  <div className="relative">
                    <input
                      id="p-pass2"
                      type="password"
                      autoComplete="new-password"
                      value={draft.password2}
                      onChange={e => setDraft(p => ({ ...p, password2: e.target.value }))}
                      className="w-full px-4 py-2.5 rounded-xl bg-surface border border-slate-300 focus:border-brand-blue-dark text-slate-900 text-xs pl-10"
                    />
                    <Lock aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3 left-3.5" />
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed">
                {isArabic
                  ? 'كلمة المرور بتتخزّن مشفّرة عند Firebase، مش عندنا. بعد التسجيل بنبعتلك رسالة تأكيد على بريدك.'
                  : 'The password is stored hashed by Firebase, never by us. After signing up we send a confirmation email.'}
              </p>

              {error && (
                <div className="p-3 rounded-2xl bg-red-50/70 border border-red-300/50 text-red-800 text-xs flex items-start gap-2">
                  <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{error}</span>
                </div>
              )}

              {errorCode === 'parent-session-active' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    await adminSignOut();
                    setBusy(false);
                    setErrorCode(null);
                    setError(null);
                  }}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-surface text-slate-700 text-xs font-bold disabled:opacity-60"
                >
                  {isArabic ? 'تسجيل الخروج من الحساب الحالي' : 'Sign out of the current account'}
                </button>
              )}

              <button
                type="submit"
                disabled={busy}
                className="min-h-[44px] w-full rounded-xl bg-brand-blue hover:bg-brand-blue-dark text-white text-xs font-bold disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {busy ? <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : isArabic ? 'إنشاء حسابي' : 'Create my account'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setInvite(null);
                  setError(null);
                }}
                className="w-full text-[11px] font-bold text-brand-blue-dark hover:underline"
              >
                {isArabic ? 'الكود غلط؟ اكتبه تاني' : 'Wrong code? Enter it again'}
              </button>
            </form>
          )}
        </div>
      </main>

      <footer className="max-w-xl mx-auto w-full text-center text-[10px] text-slate-500 py-3">
        {isArabic ? 'SSP — متابعة ولي الأمر' : 'SSP — Parent follow-up'}
      </footer>
    </div>
  );
};

export type { ParentDraft };
