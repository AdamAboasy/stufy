'use client';

/**
 * صفحة الدخول على Next (App Router) — إثبات أول.
 * المكوّن هو نفسه اللي في التطبيق الحالي (src/components/auth/LoginPage)، مش نسخة.
 * اللي بيفرق: الصفحة client component، والدخول متوصل بخدمة Firebase الحقيقية.
 */
import { LoginPage } from '../../src/components/auth/LoginPage';
import { studentSignIn, adminSignIn } from '../../src/lib/authService';

export default function Page() {
  return (
    <LoginPage
      isArabic
      onStudentSignIn={async (email, password) => {
        const result = await studentSignIn(email, password, true);
        return { success: result.ok, error: result.error };
      }}
      onAdminAuthSignIn={async (email, password) => {
        const result = await adminSignIn(email, password, true);
        return { success: result.ok, error: result.error };
      }}
      onRegisterStudent={async () => ({ success: true })}
      onRegisterPending={async () => ({ success: true })}
      onGoToActivation={() => undefined}
    />
  );
}
