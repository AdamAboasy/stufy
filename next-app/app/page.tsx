'use client';

import { useEffect, useRef, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { LoginPage } from '../../src/components/auth/LoginPage';
import { studentSignIn, adminSignIn, getCurrentAuthUser, isAdminRole } from '../../src/lib/authService';
import { signInResult } from './_lib/sign-in-result';
import { useToast } from './_lib/toast';
import { registerPending, registerStudent } from './_lib/register';
import { useSession } from './session';

export default function Page() {
  const router = useRouter();
  const toast = useToast();
  const { status, session } = useSession();
  const checkedInitialSession = useRef(false);

  useEffect(() => {
    if (status !== 'ready' || checkedInitialSession.current) return;
    checkedInitialSession.current = true;
    if (!session || getCurrentAuthUser()?.uid !== session.uid) return;

    const params = new URLSearchParams(window.location.search);
    if (params.has('step') || params.has('adminInvite')) return;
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
      />
    </div>
  );
}
