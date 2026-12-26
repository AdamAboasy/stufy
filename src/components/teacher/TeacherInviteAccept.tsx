import React, { useEffect, useState } from 'react';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { GraduationCap } from 'lucide-react';
import { auth } from '../../lib/firebase';
import { Logo } from '../brand/Logo';
import { Button } from '../ui/button';
import { getTeacherInvite, redeemTeacherInvite, teacherInviteAccepts } from '../../lib/teacherInvites';
import { getTeacherProfile, type TeacherProfile } from '../../lib/teachersService';
import { loadManifest } from '../../data/questions';
import { subjectLabel, subjectOptions } from '../../lib/subjects';
import { ACADEMIC_STAGES } from '../../data/academicStages';
import { ContactField } from '../ui/ContactField';
import { contactError, emailIssue } from '../../lib/contact';

interface TeacherInviteAcceptProps {
  token: string;
  isArabic: boolean;
  onAccepted: () => void;
}

const errCode = (error: unknown): string => (error as { code?: string } | null)?.code || '';

type Phase = 'form' | 'sent' | 'pending' | 'rejected' | 'stopped';

/**
 * صفحة دعوة المدرس: كل حاجة في شاشة واحدة.
 *
 * الاسم والإيميل وكلمة المرور، وبعدين «بتدرّس إيه؟» (أكتر من مادة) و«لأنهي
 * مراحل؟» (أكتر من مرحلة)، وزرار واحد بيعمل الحساب وملف المدرس.
 *
 * بعد كده المدرس **مستني موافقة الإدارة**: الحساب موجود وملفه `pending`،
 * ومش بيقدر يعمل حاجة لحد ما الإدارة تقبله. اللينك نفسه بيفضل شغال لمدرسين
 * تانيين، والموافقة هي البوابة.
 *
 * المواد بتتقرا من فهرس البنوك الحقيقي، فالمدرس ما يقدرش يختار مادة مالهاش
 * أسئلة. والمراحل من لستة المراحل اللي التطبيق نفسه بيعرفها.
 */
export const TeacherInviteAccept: React.FC<TeacherInviteAcceptProps> = ({ token, isArabic, onAccepted }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [subjects, setSubjects] = useState<string[]>([]);
  const [subjectQuery, setSubjectQuery] = useState('');
  const [stages, setStages] = useState<string[]>([]);
  const [options, setOptions] = useState<string[]>([]);
  const [optionsError, setOptionsError] = useState(false);
  const [alreadySignedIn, setAlreadySignedIn] = useState(false);
  const [profile, setProfile] = useState<TeacherProfile | null>(null);
  const [phase, setPhase] = useState<Phase>('form');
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
   * - مدرس متقبل: على شاشته على طول.
   * - مدرس مستني الموافقة أو مرفوض: بنقوله حالته بدل ما نعمل حساب تاني.
   * - حساب جديد: بنكمّل بنفس الفورم.
   */
  useEffect(() => {
    void loadOptions();
    const user = auth.currentUser;
    if (!user) return;
    let live = true;
    void (async () => {
      const existing = await getTeacherProfile(user.uid);
      if (!live) return;
      if (existing) {
        setProfile(existing);
        if (existing.status === 'active') return onAccepted();
        setPhase(existing.status === 'rejected' ? 'rejected' : existing.status === 'stopped' ? 'stopped' : 'pending');
        return;
      }
      const invite = await getTeacherInvite(token);
      if (!live) return;
      const signedInEmail = (user.email || '').toLowerCase();
      // دعوة قديمة مربوطة بإيميل واحد: لسه بنحترم شرطها
      if (invite && !teacherInviteAccepts(invite, signedInEmail)) {
        setMismatch(invite.email || '');
        return;
      }
      setEmail(signedInEmail);
      setAlreadySignedIn(true);
    })();
    return () => {
      live = false;
    };
  }, [token]);

  const toggleSubject = (subject: string) => {
    setSubjects(prev =>
      prev.includes(subject) ? prev.filter(item => item !== subject) : [...prev, subject].slice(0, 6)
    );
  };

  const toggleStage = (stageId: string) => {
    setStages(prev => (prev.includes(stageId) ? prev.filter(item => item !== stageId) : [...prev, stageId]));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const clean = email.trim().toLowerCase();
    if (emailIssue(clean)) {
      return fail(
        contactError(emailIssue(clean), 'email', isArabic, clean).text,
        contactError(emailIssue(clean), 'email', false, clean).text
      );
    }
    if (password.length < 6) return fail('كلمة المرور لازم ٦ حروف على الأقل.', 'The password needs at least 6 characters.');
    if (!alreadySignedIn && password !== confirm) return fail('كلمة المرور مش زي تأكيدها.', 'The two passwords do not match.');
    if (subjects.length === 0) return fail('اختار مادة واحدة على الأقل.', 'Pick at least one subject.');
    if (stages.length === 0) return fail('اختار مرحلة واحدة على الأقل.', 'Pick at least one stage.');

    setBusy(true);
    try {
      if (alreadySignedIn) {
        await signInWithEmailAndPassword(auth, clean, password);
      } else {
        try {
          await createUserWithEmailAndPassword(auth, clean, password);
        } catch (error) {
          if (errCode(error) !== 'auth/email-already-in-use') throw error;
          await signInWithEmailAndPassword(auth, clean, password);
        }
      }

      const result = await redeemTeacherInvite(token, subjects, stages, name);
      if (!result.ok) {
        const messages: Record<string, [string, string]> = {
          'invite-invalid': ['اللينك ده مش صالح. اطلب لينك جديد.', 'This link is not valid. Ask for a new one.'],
          'invite-revoked': ['اللينك ده اتلغى. اطلب لينك جديد.', 'This link was revoked. Ask for a new one.'],
          'invite-expired': ['اللينك ده انتهت مدته. اطلب لينك جديد.', 'This link has expired. Ask for a new one.'],
          'invite-full': ['اللينك ده وصل لآخر عدد مدارس. اطلب لينك جديد.', 'This link reached its limit. Ask for a new one.'],
          'no-subjects': ['اختار المواد والمراحل تاني.', 'Pick the subjects and stages again.'],
          'no-stages': ['اختار المواد والمراحل تاني.', 'Pick the subjects and stages again.']
        };
        const text = messages[result.error || ''] || [
          'ماقدرناش نفعّل الدعوة. جرّب تاني أو اطلب لينك جديد.',
          'The invite could not be activated. Try again or ask for a new link.'
        ];
        return fail(text[0], text[1]);
      }
      // الطلب اتسجل: الحساب موجود بس الشاشة مقفولة لحد موافقة الإدارة
      setPhase('sent');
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

  const shell = (children: React.ReactNode) => (
    <div className="min-h-screen bg-surface text-ink flex flex-col items-center justify-center p-4 font-sans" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface-raised p-5 sm:p-7 shadow-sm space-y-3">
        <div className="flex flex-col items-center text-center">
          <Logo variant="login" size={56} isArabic={isArabic} showText={false} />
        </div>
        {children}
      </div>
    </div>
  );

  const signOutButton = (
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
  );

  if (mismatch) {
    return shell(
      <>
        <h1 className="text-base font-black text-ink text-center">
          {isArabic ? 'اللينك ده لإيميل تاني' : 'This link is for another address'}
        </h1>
        <p className="text-xs text-slate-600 leading-relaxed text-center">
          {isArabic
            ? `الدعوة دي اتعملت للإيميل ${mismatch}، وانت داخل بحساب تاني. سجّل خروج وافتح اللينك تاني.`
            : `This invite was created for ${mismatch}, and you are signed in with another account. Sign out and open the link again.`}
        </p>
        <div className="flex justify-center">{signOutButton}</div>
      </>
    );
  }

  // حالات المدرس بعد التسجيل: مستني، مرفوض، أو موقوف
  if (phase === 'sent' || phase === 'pending') {
    return shell(
      <>
        <h1 className="text-base font-black text-ink text-center">
          {isArabic ? 'طلبك وصل، مستني موافقة الإدارة' : 'Request sent, waiting for approval'}
        </h1>
        <p className="text-xs text-slate-600 leading-relaxed text-center">
          {isArabic
            ? 'حسابك اتسجل وبياناتك وصلت للإدارة. أول ما يتم قبولك، افتح اللينك تاني وهتدخل على شاشتك على طول.'
            : 'Your account is created and your details reached the admin. Once you are accepted, open the link again and you go straight to your screen.'}
        </p>
        <div className="flex justify-center">{signOutButton}</div>
      </>
    );
  }

  if (phase === 'rejected') {
    return shell(
      <>
        <h1 className="text-base font-black text-ink text-center">
          {isArabic ? 'طلبك اترفض' : 'Your request was rejected'}
        </h1>
        <p className="text-xs text-slate-600 leading-relaxed text-center">
          {isArabic
            ? 'الإدارة رفضت طلبك، واللينك ده مش هيفتحلك حساب. لو في حاجة اتغيّرت، كلّم الإدارة.'
            : 'The admin rejected your request, and this link will not open an account for you. If something changes, contact the admin.'}
        </p>
        <div className="flex justify-center">{signOutButton}</div>
      </>
    );
  }

  if (phase === 'stopped') {
    return shell(
      <>
        <h1 className="text-base font-black text-ink text-center">
          {isArabic ? 'الحساب موقوف' : 'Account stopped'}
        </h1>
        <p className="text-xs text-slate-600 leading-relaxed text-center">
          {isArabic
            ? 'الإدارة وقفت حسابك، فمش هتقدر تعدّل أسئلة لحد ما ترجع.'
            : 'The admin stopped this account, so editing is off until it is restored.'}
        </p>
        <div className="flex justify-center">{signOutButton}</div>
      </>
    );
  }

  const chipClass = (active: boolean) =>
    `min-h-[44px] rounded-xl border px-3 text-xs font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40 ${
      active ? 'border-brand-blue bg-brand-blue text-white' : 'border-line bg-surface-raised text-ink hover:bg-slate-100'
    }`;

  const visibleOptions = options.filter(option =>
    subjectQuery.trim() ? subjectLabel(option, isArabic).includes(subjectQuery.trim()) : true
  );

  return (
    <div className="min-h-screen bg-surface text-ink flex flex-col items-center justify-center p-4 font-sans" dir={isArabic ? 'rtl' : 'ltr'}>
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface-raised p-5 sm:p-7 shadow-sm">
        <div className="flex flex-col items-center text-center mb-5">
          <Logo variant="login" size={56} isArabic={isArabic} showText={false} />
          <h1 className="text-lg font-black text-ink mt-2">{isArabic ? 'دعوة مدرس' : 'Teacher invite'}</h1>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
            {isArabic
              ? 'اكتب بياناتك، وحدد المواد والمراحل اللي بتدرّسها. بعد التسجيل طلبك بيروح للإدارة، وأول ما يتم قبولك بتدخل على شاشتك.'
              : 'Fill in your details and pick the subjects and stages you teach. Your request goes to the admin, and you get in once you are accepted.'}
          </p>
        </div>

        <form onSubmit={submit} className="space-y-3">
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

          <ContactField
            kind="email"
            id="teacher-email"
            label={isArabic ? 'الإيميل' : 'Email'}
            value={email}
            onChange={setEmail}
            isArabic={isArabic}
            required
            readOnly={alreadySignedIn}
            placeholder="name@example.com"
            inputClassName="min-h-[44px] bg-slate-50"
          />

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

          {!alreadySignedIn && (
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
          )}

          <div>
            <span className="block text-[11px] font-bold text-slate-700 mb-1">
              {isArabic ? 'بتدرّس إيه؟ (تقدر تختار أكتر من مادة)' : 'Which subjects? (pick as many as you need)'}
            </span>
            {optionsError && (
              <p className="text-xs text-rose-700 mb-1" role="alert">
                {isArabic ? 'قايمة المواد ماجاتش. حدّث الصفحة.' : 'The subject list did not load. Reload the page.'}
              </p>
            )}
            {options.length === 0 && !optionsError ? (
              <p className="text-xs text-slate-500">{isArabic ? 'جاري تحميل المواد...' : 'Loading subjects...'}</p>
            ) : (
              <>
                {options.length > 12 && (
                  <input
                    value={subjectQuery}
                    onChange={event => setSubjectQuery(event.target.value)}
                    placeholder={isArabic ? 'دوّر على المادة' : 'Search subjects'}
                    aria-label={isArabic ? 'بحث في المواد' : 'Search subjects'}
                    className="w-full min-h-[44px] rounded-xl border border-line bg-slate-50 px-3 text-sm text-ink mb-2 focus:outline-none focus:ring-2 focus:ring-brand-blue/30"
                  />
                )}
                <div className="flex flex-wrap gap-2 max-h-52 overflow-y-auto">
                  {visibleOptions.map(option => (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={subjects.includes(option)}
                      onClick={() => toggleSubject(option)}
                      className={chipClass(subjects.includes(option))}
                    >
                      {subjectLabel(option, isArabic)}
                    </button>
                  ))}
                </div>
                {subjects.length > 0 && (
                  <p className="mt-1 text-[11px] text-slate-500">
                    {isArabic
                      ? `اخترت ${subjects.length}: ${subjects.map(item => subjectLabel(item, isArabic)).join(' · ')}`
                      : `You picked ${subjects.length}: ${subjects.map(item => subjectLabel(item, isArabic)).join(' · ')}`}
                  </p>
                )}
              </>
            )}
          </div>

          <div>
            <span className="block text-[11px] font-bold text-slate-700 mb-1">
              {isArabic ? 'لأنهي مراحل؟ (تقدر تختار أكتر من مرحلة)' : 'Which stages? (pick as many as you need)'}
            </span>
            <div className="flex flex-wrap gap-2">
              {ACADEMIC_STAGES.map(stage => (
                <button
                  key={stage.id}
                  type="button"
                  aria-pressed={stages.includes(stage.id)}
                  onClick={() => toggleStage(stage.id)}
                  className={chipClass(stages.includes(stage.id))}
                >
                  {isArabic ? stage.labelAr : stage.labelEn}
                </button>
              ))}
            </div>
          </div>

          <Button type="submit" disabled={busy} className="w-full">
            <GraduationCap aria-hidden="true" className="w-4 h-4" />
            {busy
              ? isArabic ? 'جاري الإرسال...' : 'Sending...'
              : isArabic ? 'ابعت الطلب' : 'Send the request'}
          </Button>
        </form>

        {error && (
          <p className="mt-3 text-xs font-semibold text-rose-700" role="alert">
            {error}
          </p>
        )}
        {profile && phase === 'form' && (
          <p className="mt-3 text-[11px] text-slate-500">
            {isArabic ? 'فيه ملف مدرس بالفعل على الحساب ده.' : 'A teacher profile already exists for this account.'}
          </p>
        )}
      </div>
    </div>
  );
};
