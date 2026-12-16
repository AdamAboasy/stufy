'use client';

/**
 * صفحة الدخول على Next (App Router) — إثبات أول.
 * المكوّن نفسه اللي في التطبيق الحالي (src/components/auth/LoginPage)، مش نسخة تانية.
 */
import { LoginPage } from '../../src/components/auth/LoginPage';

const ok = async () => ({ success: true });

export default function Page() {
  return (
    <LoginPage
      isArabic
      onRegisterStudent={ok}
      onRegisterPending={ok}
      onGoToActivation={() => undefined}
    />
  );
}
