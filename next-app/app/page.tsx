'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { AdminInviteAccept } from '../../src/components/auth/AdminInviteAccept';
import { ADMIN_INVITE_PARAM, getInviteTokenFromUrl } from '../../src/lib/invites';
import { PARENT_INVITE_PARAM } from '../../src/lib/parentAccount';
import { TEACHER_INVITE_PARAM } from '../../src/lib/teacherInvites';
import { LoginPage } from '../../src/components/auth/LoginPage';
import { studentSignIn, adminSignIn, adminSignOut, getCurrentAuthUser, isAdminRole } from '../../src/lib/authService';
import { signInResult } from './_lib/sign-in-result';
import { useToast } from './_lib/toast';
import { registerPending, registerStudent } from './_lib/register';
import { useSession } from './session';

export default function Page() {
  const router = useRouter();
  const toast = useToast();
  const { status, session } = useSession();
  const checkedInitialSession = useRef(false);
  const [invite, setInvite] = useState<{ token: string | null; requireSignOut: boolean } | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (status !== 'ready') return;
    const params = new URLSearchParams(window.location.search);
    // لينك دعوة ولي الأمر بيوصل هنا (?parentInvite=CODE) وبيروح لصفحة المتابعة
    // لينك دعوة المدرس بيوصل هنا (?teacherInvite=TOKEN) وبيروح لصفحة الدعوة
    if (params.has(TEACHER_INVITE_PARAM)) {
      router.replace(`/teacher_invite?${TEACHER_INVITE_PARAM}=${params.get(TEACHER_INVITE_PARAM) || ''}`);
      return;
    }
    if (params.has(PARENT_INVITE_PARAM)) {
      router.replace(`/parent_invite?${PARENT_INVITE_PARAM}=${encodeURIComponent(params.get(PARENT_INVITE_PARAM) || '')}`);
      return;
    }
    if (!params.has(ADMIN_INVITE_PARAM)) return;
    // Keep the first account check for this visit. The invite form signs in
    // during acceptance, and must stay mounted until the write completes.
    setInvite(current => current ?? { token: getInviteTokenFromUrl(), requireSignOut: !!getCurrentAuthUser() });
  }, [status]);

  useEffect(() => {
    if (status !== 'ready' || checkedInitialSession.current) return;
    checkedInitialSession.current = true;
    if (!session || getCurrentAuthUser()?.uid !== session.uid) return;

    const params = new URLSearchParams(window.location.search);
    if (params.has('step') || params.has(ADMIN_INVITE_PARAM)) return;
    const portal = isAdminRole(session.role) ? 'admin' : 'student';
    if (params.get('admin') === '1' && portal !== 'admin') return;
    const result = signInResult(portal, { ok: true, session });
    if (result.success) router.replace(result.href);
  }, [router, session, status]);

  function showValidationError(event: FormEvent<HTMLDivElement>) {
    const field = event.target;
    if (!(field instanceof HTMLInputElement)) return;
    if (field.id !== 'auth-email' && field.id !== 'auth-password') return;

    // Keep native validation and focus. Give the same visible Arabic message
    // even when the browser's own validation popup is brief or in another language.
    const email = field.form?.querySelector<HTMLInputElement>('#auth-email');
    if (email && !email.validity.valid) {
      toast(email.validity.valueMissing ? 'اكتب بريدك الإلكتروني.' : 'اكتب البريد الإلكتروني بصيغة صحيحة.');
    } else if (field.id === 'auth-password' && field.validity.valueMissing) {
      toast('اكتب كلمة المرور.');
    }
  }

  if (invite) {
    if (!invite.token || invite.requireSignOut) {
      return (
        <section className="mx-auto mt-8 max-w-md rounded-2xl border border-line bg-surface-raised p-5 space-y-3">
          <h1 className="text-sm font-bold">دعوة الإدارة العليا</h1>
          <p className="text-xs text-slate-600" role="status">
            {invite.token ? 'أنت داخل بحساب. سجّل خروجك قبل ما تفتح الدعوة بالإيميل المرسل إليه.' : 'رابط الدعوة مش صحيح. اطلب رابط جديد من الإدارة.'}
          </p>
          {invite.token && (
            <button type="button" disabled={signingOut} className="min-h-[44px] rounded-xl bg-brand-blue px-4 py-2 text-xs font-bold text-white disabled:opacity-60" onClick={async () => {
              setSigningOut(true);
              await adminSignOut();
              setSigningOut(false);
              if (getCurrentAuthUser()) { toast('ما قدرناش نسجّل خروجك. جرّب تاني.'); return; }
              setInvite(current => current && { ...current, requireSignOut: false });
            }}>
              تسجيل الخروج وفتح الدعوة
            </button>
          )}
        </section>
      );
    }
    return <AdminInviteAccept token={invite.token} isArabic onAccepted={() => window.location.replace('/?admin=1')} />;
  }

  return (
    <div onInvalidCapture={showValidationError}>
      <LoginPage
        isArabic
        onStudentSignIn={async (email, password) => {
          const result = signInResult('student', await studentSignIn(email, password, true));
          if (result.success) router.replace(result.href);
          return result;
        }}
        onAdminAuthSignIn={async (email, password) => {
          const result = signInResult('admin', await adminSignIn(email, password, true));
          if (result.success) router.replace(result.href);
          return result;
        }}
        onRegisterStudent={async payload => {
          const result = await registerStudent(payload);
          if (result.success) router.replace('/student_dashboard');
          return result;
        }}
        onRegisterPending={async payload => {
          const result = await registerPending(payload);
          if (result.success) router.replace('/student_dashboard');
          return result;
        }}
        onGoToActivation={() => router.push('/activation_page')}
        onGoToParent={() => router.push('/parent_invite')}
      />
    </div>
  );
}
