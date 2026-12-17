'use client';

import type { FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { LoginPage } from '../../src/components/auth/LoginPage';
import { studentSignIn, adminSignIn } from '../../src/lib/authService';
import { signInResult } from './_lib/sign-in-result';
import { useToast } from './_lib/toast';
import { registerPending, registerStudent } from './_lib/register';

export default function Page() {
  const router = useRouter();
  const toast = useToast();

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
