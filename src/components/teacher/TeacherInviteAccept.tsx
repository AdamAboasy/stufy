import React, { useEffect, useState } from 'react';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { GraduationCap } from 'lucide-react';
import { auth } from '../../lib/firebase';
import { Logo } from '../brand/Logo';
import { Button } from '../ui/button';
import { getTeacherInvite, redeemTeacherInvite } from '../../lib/teacherInvites';
import { getTeacherProfile } from '../../lib/teachersService';
import { loadManifest } from '../../data/questions';
import { subjectLabel, subjectOptions } from '../../lib/subjects';

interface TeacherInviteAcceptProps {
  token: string;
  isArabic: boolean;
  onAccepted: () => void;
}

const errCode = (error: unknown): string => (error as { code?: string } | null)?.code || '';

/**
 * شاشة قبول دعوة المدرس.
 *
 * خطوتين: حساب بكلمة مروره هو، وبعدين مادته. المواد بتتقرا من فهرس البنوك
 * الحقيقي، فالمدرس ما يقدرش يختار مادة مالهاش أسئلة.
 */
export const TeacherInviteAccept: React.FC<TeacherInviteAcceptProps> = ({ token, isArabic, onAccepted }) => {
  const [step, setStep] = useState<'account' | 'subject'>('account');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [subjects, setSubjects] = useState<string[]>([]);
  const [options, setOptions] = useState<string[]>([]);
  const [optionsError, setOptionsError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mismatch, setMismatch] = useState<string | null>(null);

  const fail = (ar: string, en: string) => setError(isArabic ? ar : en);

  const loadOptions = async () => {
    setOptionsError(false);
    try {
      const manifest = await loadManifest();
      setOptions(subjectOptions(manifest.banks.map(bank => bank.bookKey)));
    } catch {
      setOptionsError(true);
    }
  };

  /**
   * اللينك هو مدخل المدرس، حتى لو فيه جلسة مفتوحة على نفس المتصفح.
   * - مدرس مسجل بالفعل: على شاشته على طول.
   * - حساب تاني (طالب أو أدمن): رسالة واضحة بدل ما نعمل حساب تاني.
   * - حساب لسه اتعمل في الخطوة الأولى: نكمّل على اختيار المادة، من غير
   *   ما الشاشة تتقفل لما الجلسة تفتح (ده اللي كان بيقطع التسجيل في النص).
   */
  useEffect(() => {
    const user = auth.currentUser;
    if (!user) return;
    let live = true;
    void (async () => {
      const existing = await getTeacherProfile(user.uid);
      if (!live) return;
      if (existing) {
        onAccepted();
        return;
      }
      const invite = await getTeacherInvite(token);
      if (!live) return;
      const email = (user.email || '').toLowerCase();
      if (invite && invite.email !== email) {
        setMismatch(invite.email);
        return;
      }
      setStep('subject');
      void loadOptions();
    })();
    return () => {
      live = false;
    };
  }, [token]);

  const submitAccount = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const clean = email.trim().toLowerCase();
    if (password.length < 6) return fail('كلمة المرور لازم ٦ حروف على الأقل.', 'The password needs at least 6 characters.');
    if (password !== confirm) return fail('كلمة المرور مش زي تأكيدها.', 'The two passwords do not match.');

    setBusy(true);
    try {
      try {
        await createUserWithEmailAndPassword(auth, clean, password);
      } catch (error) {
        if (errCode(error) !== 'auth/email-already-in-use') throw error;
        await signInWithEmailAndPassword(auth, clean, password);
      }

      const invite = await getTeacherInvite(token);
      if (!invite || invite.status !== 'pending' || invite.email !== clean) {
        await signOut(auth);
        return fail('الدعوة دي مش على الإيميل ده، أو اتستخدمت قبل كده.', 'This invite is not for that address, or it was already used.');
      }
      if (new Date(invite.expiresAt).getTime() < Date.now()) {
        await signOut(auth);
        return fail('الدعوة انتهت. اطلب دعوة جديدة.', 'This invite has expired. Ask for a new one.');
      }
      setStep('subject');
      void loadOptions();
    } catch (error) {
      const code = errCode(error);
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
        fail('فيه حساب بالإيميل ده بكلمة مرور تانية. اكتب كلمة المرور الصح.', 'An account exists for that address with another password.');
      } else if (code === 'auth/weak-password') {
        fail('كلمة المرور ضعيفة. اختار كلمة أقوى.', 'That password is too weak.');
      } else if (code === 'auth/invalid-email') {
        fail('اكتب إيميل صح.', 'Enter a valid email.');
      } else {
        fail('حصلت مشكلة. جرّب تاني.', 'Something went wrong. Try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  const toggleSubject = (subject: string) => {
    setSubjects(prev => (prev.includes(subject) ? prev.filter(item => item !== subject) : [...prev, subject]));
  };

  const submitSubjects = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (subjects.length === 0) return fail('اختار مادة واحدة على الأقل.', 'Pick at least one subject.');
    setBusy(true);
    const result = await redeemTeacherInvite(token, subjects, name);
    setBusy(false);
    if (!result.ok) {
      return fail(
        result.error === 'no-subjects' ? 'اختار مادة واحدة على الأقل.' : 'ماقدرناش نفعّل الدعوة. جرّب تاني أو اطلب دعوة جديدة.',
        'The invite could not be activated. Try again or ask for a new invite.'
      );
    }
    onAccepted();
  };

  if (mismatch) {
    return (
      <div className="min-h-screen bg-surface text-ink flex flex-col items-center justify-center p-4 font-sans" dir={isArabic ? 'rtl' : 'ltr'}>
        <div className="w-full max-w-md rounded-2xl border border-line bg-surface-raised p-5 shadow-sm space-y-3">
          <h1 className="text-base font-black text-ink">
            {isArabic ? 'اللينك ده لإيميل تاني' : 'This link is for another address'}
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            {isArabic
              ? `الدعوة دي اتعملت للإيميل ${mismatch}، وانت داخل بحساب تاني. سجّل خروج وافتح اللينك تاني.`
              : `This invite was created for ${mismatch}, and you are signed in with another account. Sign out and open the link again.`}
          </p>
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              await signOut(auth);
              window.location.reload();
            }}
          >
            {isArabic ? 'تسجيل الخروج' : 'Sign out'}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface text-ink flex flex-col items-center justify-center p-4 font-sans" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface-raised p-5 sm:p-7 shadow-sm">
        <div className="flex flex-col items-center text-center mb-5">
          <Logo variant="login" size={56} isArabic={isArabic} showText={false} />
          <h1 className="text-lg font-black text-ink mt-2">{isArabic ? 'دعوة مدرس' : 'Teacher invite'}</h1>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
            {step === 'account'
              ? isArabic
                ? 'اكتب الإيميل اللي وصلتك عليه الدعوة، واختار كلمة مرور. بعدها بتحدد المادة اللي بتدرّسها.'
                : 'Enter the address the invite went to and choose a password. Then pick the subject you teach.'
              : isArabic
                ? 'اختار المادة اللي بتدرّسها. الشاشة اللي بعدها بتفتح أسئلة كل المراحل في المادة دي.'
                : 'Pick the subject you teach. The next screen opens every stage for that subject.'}
          </p>
        </div>

        {step === 'account' ? (
          <form onSubmit={submitAccount} className="space-y-3">
            <div>
              <label htmlFor="teacher-name" className="block text-[11px] font-bold text-slate-700 mb-1">
                {isArabic ? 'الاسم' : 'Name'}
              </label>
              <input
                id="teacher-name"
                value={name}
                onChange={event => setName(event.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-line bg-slate-50 px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
                placeholder={isArabic ? 'اسمك زي ما يظهر للطلبة' : 'Your name as students see it'}
              />
            </div>
            <div>
              <label htmlFor="teacher-email" className="block text-[11px] font-bold text-slate-700 mb-1">
                {isArabic ? 'الإيميل' : 'Email'}
              </label>
              <input
                id="teacher-email"
                type="email"
                dir="ltr"
                required
                value={email}
                onChange={event => setEmail(event.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-line bg-slate-50 px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
                placeholder="name@example.com"
              />
            </div>
            <div>
              <label htmlFor="teacher-password" className="block text-[11px] font-bold text-slate-700 mb-1">
                {isArabic ? 'كلمة المرور' : 'Password'}
              </label>
              <input
                id="teacher-password"
                type="password"
                required
                value={password}
                onChange={event => setPassword(event.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-line bg-slate-50 px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
              />
            </div>
            <div>
              <label htmlFor="teacher-password-2" className="block text-[11px] font-bold text-slate-700 mb-1">
                {isArabic ? 'تأكيد كلمة المرور' : 'Confirm password'}
              </label>
              <input
                id="teacher-password-2"
                type="password"
                required
                value={confirm}
                onChange={event => setConfirm(event.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-line bg-slate-50 px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
              />
            </div>
            <Button type="submit" disabled={busy} className="w-full">
              <GraduationCap aria-hidden="true" className="w-4 h-4" />
              {busy ? (isArabic ? 'جاري التحقق...' : 'Checking...') : isArabic ? 'كمّل' : 'Continue'}
            </Button>
          </form>
        ) : (
          <form onSubmit={submitSubjects} className="space-y-3">
            {optionsError && (
              <p className="text-xs text-rose-700" role="alert">
                {isArabic ? 'ماقدرناش نحمّل قايمة المواد. جرّب تحديث الصفحة.' : 'The subject list did not load. Reload the page.'}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {options.map(subject => {
                const active = subjects.includes(subject);
                return (
                  <button
                    key={subject}
                    type="button"
                    onClick={() => toggleSubject(subject)}
                    aria-pressed={active}
                    className={`min-h-[44px] rounded-xl border px-3 text-xs font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40 ${
                      active ? 'border-brand-blue bg-brand-blue text-white' : 'border-line bg-surface-raised text-ink hover:bg-slate-100'
                    }`}
                  >
                    {subjectLabel(subject, isArabic)}
                  </button>
                );
              })}
            </div>
            {options.length === 0 && !optionsError && (
              <p className="text-xs text-slate-500">{isArabic ? 'جاري تحميل المواد...' : 'Loading subjects...'}</p>
            )}
            <Button type="submit" disabled={busy || subjects.length === 0} className="w-full">
              {busy ? (isArabic ? 'جاري التفعيل...' : 'Activating...') : isArabic ? 'ابدأ المراجعة' : 'Start reviewing'}
            </Button>
          </form>
        )}

        {error && (
          <p className="mt-3 text-xs font-semibold text-rose-700" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
};
