'use client';

/**
 * صفحة الدخول على Next (App Router) — إثبات أول.
 * المكوّن هو نفسه اللي في التطبيق الحالي (src/components/auth/LoginPage)، مش نسخة.
 * اللي بيفرق: الصفحة client component، والدخول متوصل بخدمة Firebase الحقيقية.
 *
 * كمان بتستقبل لينك دعوة الإدارة العليا القديم `<origin>/?adminInvite=<token>`
 * (اللينك الجديد `/invite?adminInvite=`)، عشان أي دعوة اتبعتت قبل كده تفضل شغالة.
 */
import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { LoginPage } from '../../src/components/auth/LoginPage';
import { AdminInviteAccept } from '../../src/components/auth/AdminInviteAccept';
import { studentSignIn, adminSignIn } from '../../src/lib/authService';

const TOKEN_RE = /^[a-f0-9]{32}$/;

function RootScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const invite = (params.get('adminInvite') || '').trim();

  if (TOKEN_RE.test(invite)) {
    return <AdminInviteAccept token={invite} isArabic onAccepted={() => router.push('/')} />;
  }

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

export default function Page() {
  return (
    <Suspense fallback={<p className="px-1 text-xs text-slate-500">بنجهّز الصفحة…</p>}>
      <RootScreen />
    </Suspense>
  );
}
