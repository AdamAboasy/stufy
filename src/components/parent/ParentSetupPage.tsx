import React, { useState } from 'react';
import { AlertCircle, Check, CheckCircle2, Copy, LogOut, Mail, Phone, Share2, ShieldCheck, User, Users } from 'lucide-react';
import { Logo } from '../brand/Logo';
import { ContactField } from '../ui/ContactField';
import { contactError, emailIssue, phoneIssue } from '../../lib/contact';
import type { Student } from '../../types';
import {
  emptyParentDraft,
  firstParentError,
  inviteMessage,
  parentErrorText,
  whatsappShareUrl,
  type ParentDraft,
  type ParentField
} from '../../lib/parentAccount';

interface Props {
  student: Student;
  isArabic: boolean;
  /** بيعمل كود الدعوة وبيخزّنه على ملف الطالب */
  onSubmit: (draft: ParentDraft) => Promise<{ ok: boolean; error?: string; code?: string }>;
  onLogout: () => void;
  /** الطالب قال «تمام» بعد النجاح — بنفتح لوحته */
  onDone: () => void;
}

const FIELD_ORDER: ParentField[] = ['nameAr', 'nameEn', 'phone', 'email'];

interface SuccessProps {
  code: string;
  parentName: string;
  studentName: string;
  email: string;
  isArabic: boolean;
  onDone: () => void;
}

/**
 * شاشة «تم التسجيل بنجاح» + كود الدعوة.
 * مكوّن لوحده عشان يتشاف ويتختبر من غير ما نمرّ بالفورم كله.
 */
export const ParentSetupSuccess: React.FC<SuccessProps> = ({ code, parentName, studentName, email, isArabic, onDone }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      /* المتصفح منع النسخ — الكود معروض على الشاشة */
    }
  };

  return (
    <div className="min-h-screen bg-surface text-slate-800 flex items-center justify-center p-4">
      <div className="w-full max-w-md panel rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-md space-y-5 text-center">
        <CheckCircle2 aria-hidden="true" className="w-14 h-14 text-emerald-600 mx-auto" />
        <div className="space-y-2">
          <h1 className="text-xl font-black text-slate-900">
            {isArabic ? 'تم التسجيل بنجاح' : 'Registered successfully'}
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            {isArabic
              ? `اتعمل كود دعوة لـ ${parentName}. ابعتهوله على واتساب، وهو يفتح التطبيق ويختار «دخول ولي الأمر»، يكتب الكود، ويحدد كلمة مروره بنفسه.`
              : `An invite code is ready for ${parentName}. Send it on WhatsApp; they open the app, choose "Parent sign-in", enter the code and set their own password.`}
          </p>
        </div>

        <div className="space-y-2">
          <code
            className="block rounded-2xl bg-slate-50 border border-slate-200 px-3 py-3 text-sm font-mono font-bold text-slate-900 tracking-wider break-all"
            dir="ltr"
          >
            {code}
          </code>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={copy}
              className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-surface hover:bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              {copied ? <Check aria-hidden="true" className="w-4 h-4 text-emerald-600" /> : <Copy aria-hidden="true" className="w-4 h-4" />}
              {copied ? (isArabic ? 'اتنسخ' : 'Copied') : isArabic ? 'انسخ الكود' : 'Copy code'}
            </button>
            <a
              href={whatsappShareUrl(inviteMessage(code, studentName, parentName, isArabic))}
              target="_blank"
              rel="noreferrer"
              className="min-h-[44px] flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              <Share2 aria-hidden="true" className="w-4 h-4" />
              {isArabic ? 'ابعت على واتساب' : 'Send on WhatsApp'}
            </a>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed" dir="auto">
            {isArabic ? 'الكود متسجل على الإيميل: ' : 'Code tied to: '}
            <span dir="ltr" className="font-mono">{email}</span>
          </p>
        </div>

        <p className="text-[11px] text-slate-500 leading-relaxed">
          {isArabic
            ? 'الكود موجود كمان في الإعدادات ← «حساب ولي الأمر»، فلو ضاع تقدر تبعته تاني أو تعمل كود جديد.'
            : 'The code is also in Settings → "Parent account", so you can resend it or create a new one if it is lost.'}
        </p>

        <button
          type="button"
          onClick={onDone}
          className="min-h-[44px] w-full rounded-xl bg-brand-blue hover:bg-brand-blue-dark text-white text-xs font-bold"
        >
          {isArabic ? 'تمام، افتح صفحتي' : 'Done, open my page'}
        </button>
      </div>
    </div>
  );
};

/**
 * صفحة ولي الأمر الإلزامية — بتتفتح بعد التفعيل بباقة «بطل».
 * ============================================================
 * الطالب بيكتب بيانات ولي الأمر **من غير أي كلمة مرور**، والتطبيق بيعمل كود
 * دعوة يبعته لولي أمره. الباقة «بطل» شغالة سواء ولي الأمر فتح حسابه أو لأ،
 * والصفحة دي بترجع لحد ما الطالب يخلصها.
 */
export const ParentSetupPage: React.FC<Props> = ({ student, isArabic, onSubmit, onLogout, onDone }) => {
  const [draft, setDraft] = useState<ParentDraft>(emptyParentDraft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [badField, setBadField] = useState<ParentField | null>(null);
  const [created, setCreated] = useState<{ code: string; email: string } | null>(null);

  const set = (field: ParentField) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setDraft(prev => ({ ...prev, [field]: e.target.value }));
    if (badField === field) setBadField(null);
    if (error) setError(null);
  };

  /** نفس `set` بس بقيمة جاهزة (حقل الإيميل/التليفون بيتحقق أثناء الكتابة) */
  const setValue = (field: ParentField) => (value: string) => {
    setDraft(prev => ({ ...prev, [field]: value }));
    if (badField === field) setBadField(null);
    if (error) setError(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const field = firstParentError(draft);
    if (field) {
      setBadField(field);
      setError(
        field === 'phone'
          ? contactError(phoneIssue(draft.phone), 'phone', isArabic, draft.phone).text
          : field === 'email'
            ? contactError(emailIssue(draft.email), 'email', isArabic, draft.email).text
            : parentErrorText(field, isArabic)
      );
      return;
    }
    setBusy(true);
    setError(null);
    const result = await onSubmit(draft);
    setBusy(false);
    if (!result.ok || !result.code) {
      const code = result.error || 'unknown';
      if (code.startsWith('field:')) {
        const f = code.slice(6) as ParentField;
        const safe = FIELD_ORDER.includes(f) ? f : 'nameAr';
        setBadField(safe);
        setError(parentErrorText(safe, isArabic));
      } else {
        setError(
          isArabic
            ? 'ما قدرناش نحفظ بيانات ولي الأمر. اتأكد من الاتصال وجرّب تاني.'
            : 'Could not save the parent details. Check your connection and try again.'
        );
      }
      return;
    }
    setCreated({ code: result.code, email: draft.email.trim().toLowerCase() });
  };

  const studentName = isArabic ? student.fullNameAr || student.fullName : student.fullNameEn || student.fullName;
  const parentName = isArabic ? draft.nameAr : draft.nameEn;

  if (created) {
    return (
      <ParentSetupSuccess
        code={created.code}
        parentName={parentName}
        studentName={studentName}
        email={created.email}
        isArabic={isArabic}
        onDone={onDone}
      />
    );
  }

  const inputClass = (field: ParentField) =>
    `w-full px-4 py-2.5 rounded-xl bg-surface border text-slate-900 text-xs ${
      badField === field ? 'border-rose-400' : 'border-slate-300 focus:border-brand-blue-dark'
    }`;

  return (
    <div className="min-h-screen bg-surface text-slate-800 flex flex-col justify-between p-4 sm:p-6">
      <header className="max-w-2xl mx-auto w-full flex items-center justify-between py-3 border-b border-slate-200/80">
        <Logo variant="main" size="md" isArabic={isArabic} />
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex min-h-[44px] items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-50 hover:bg-slate-200 text-slate-600 border border-slate-300/60"
        >
          <LogOut aria-hidden="true" className="w-3.5 h-3.5" />
          <span>{isArabic ? 'تسجيل الخروج' : 'Sign out'}</span>
        </button>
      </header>

      <main className="max-w-2xl mx-auto w-full my-6">
        <div className="panel rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-md space-y-5">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-brand-blue-dark bg-brand-blue/10 border border-brand-blue/30 rounded-full px-2.5 py-1">
              <ShieldCheck aria-hidden="true" className="w-3.5 h-3.5" />
              {isArabic ? 'باقة بطل' : 'Batal plan'}
            </span>
            <h1 className="text-lg font-black text-slate-900">
              {isArabic ? 'بيانات ولي الأمر' : 'Parent details'}
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              {isArabic
                ? `مبروك ${studentName}، باقة «بطل» فيها متابعة ولي الأمر. اكتب بيانات ولي أمرك، وهيوصلك كود دعوة تبعتهوله — وهو يحدد كلمة مروره بنفسه ويشوف تقدّمك والتقارير اليومية والأسبوعية والشهرية.`
                : `Congrats ${studentName}. The Batal plan includes parent follow-up. Enter your parent's details to get an invite code — they set their own password and see your progress plus the daily, weekly and monthly reports.`}
            </p>
          </div>

          <form onSubmit={submit} className="space-y-3.5" noValidate>
            <div>
              <label htmlFor="parent-name-ar" className="block text-xs font-semibold text-slate-600 mb-1">
                {isArabic ? 'اسم ولي الأمر بالعربي' : 'Parent name in Arabic'}
              </label>
              <div className="relative">
                <input
                  id="parent-name-ar"
                  type="text"
                  autoComplete="name"
                  value={draft.nameAr}
                  onChange={set('nameAr')}
                  placeholder="محمد أحمد علي"
                  className={inputClass('nameAr') + ' pl-10 rtl:pl-4 rtl:pr-10'}
                />
                <User aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3 left-3.5 rtl:left-auto rtl:right-3.5" />
              </div>
            </div>

            <div>
              <label htmlFor="parent-name-en" className="block text-xs font-semibold text-slate-600 mb-1">
                {isArabic ? 'اسم ولي الأمر بالإنجليزي' : 'Parent name in English'}
              </label>
              <div className="relative">
                <input
                  id="parent-name-en"
                  type="text"
                  autoComplete="off"
                  dir="ltr"
                  value={draft.nameEn}
                  onChange={set('nameEn')}
                  placeholder="Mohamed Ahmed Ali"
                  className={inputClass('nameEn') + ' pl-10'}
                />
                <User aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3 left-3.5" />
              </div>
            </div>

            <ContactField
              kind="phone"
              id="parent-phone"
              label={isArabic ? 'رقم تليفون ولي الأمر' : "Parent's phone number"}
              value={draft.phone}
              onChange={v => {
                setValue('phone')(v);
                if (badField === 'phone') setBadField(null);
              }}
              forceError={badField === 'phone'}
              isArabic={isArabic}
              autoComplete="tel"
              placeholder="01012345678"
              inputClassName={inputClass('phone') + ' pl-10 font-mono'}
              icon={<Phone aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3 left-3.5" />}
            />

            <ContactField
              kind="email"
              id="parent-email"
              label={isArabic ? 'إيميل ولي الأمر' : "Parent's email"}
              value={draft.email}
              onChange={v => {
                setValue('email')(v);
                if (badField === 'email') setBadField(null);
              }}
              forceError={badField === 'email'}
              isArabic={isArabic}
              autoComplete="email"
              placeholder="parent@example.com"
              inputClassName={inputClass('email') + ' pl-10'}
              icon={<Mail aria-hidden="true" className="w-4 h-4 text-slate-500 absolute top-3 left-3.5" />}
              hint={isArabic
                ? 'الكود بيتربط بالإيميل ده، فاتأكد منه. ولي أمرك هو اللي هيختار كلمة المرور بنفسه.'
                : 'The code is tied to this email, so check it. Your parent sets the password themselves.'}
            />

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
              {busy ? (
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <Users aria-hidden="true" className="w-4 h-4" />
                  <span>{isArabic ? 'تسجيل بيانات ولي الأمر' : 'Save parent details'}</span>
                </>
              )}
            </button>

            <p className="text-[11px] text-slate-500 text-center leading-relaxed">
              {isArabic
                ? 'الخطوة دي مطلوبة عشان متابعة ولي الأمر. باقتك «بطل» شغالة سواء ولي أمرك فتح حسابه أو لأ، والصفحة دي هترجعلك لحد ما تكمّلها.'
                : 'This step is required for parent follow-up. Your Batal plan stays active whether or not your parent opens their account, and this page keeps coming back until it is done.'}
            </p>
          </form>
        </div>
      </main>

      <footer className="max-w-2xl mx-auto w-full text-center text-[10px] text-slate-500 py-3">
        {isArabic ? 'SSP — متابعة ولي الأمر' : 'SSP — Parent follow-up'}
      </footer>
    </div>
  );
};
