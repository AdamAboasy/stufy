'use client';

/**
 * لوحة ولي الأمر: نفس شاشة الريأكت (`ParentDashboardView`) بملف الطالب اللي
 * مربوط بحساب ولي الأمر. القراءة محكومة بقواعد Firestore — الشاشة مش هي
 * الحارس، ولو حد فتح المسار بغلط بيلاقي رسالة مش بيانات.
 */
import { Suspense } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Users } from 'lucide-react';
import { ParentDashboardView } from '../../../src/components/parent/ParentDashboardView';
import { ParentVerifyEmailPage } from '../../../src/components/parent/ParentVerifyEmailPage';
import { adminSignOut } from '../../../src/lib/authService';
import { useSession } from '../session';
import { useCurrentStudent } from '../_lib/use-student';
import { useParentAccount } from '../_lib/use-parent';

function ParentHome() {
  const router = useRouter();
  const { status, role, session } = useSession();
  const { parent } = useParentAccount();
  const { student } = useCurrentStudent();

  const logout = async () => {
    await adminSignOut();
    router.replace('/');
  };

  if (status === 'loading') {
    return <p role="status" className="text-xs text-slate-500 px-1">بنجهّز صفحتك…</p>;
  }

  if (role === 'parent' && session?.emailVerified === false) {
    return (
      <ParentVerifyEmailPage
        email={session.email}
        isArabic
        onVerified={() => router.replace('/parent_dashboard')}
        onLogout={logout}
      />
    );
  }

  if (role !== 'parent') {
    return (
      <div className="max-w-3xl mx-auto mt-6 rounded-2xl border border-line bg-surface-raised p-8 text-center space-y-3">
        <Users className="w-8 h-8 text-brand-blue mx-auto" aria-hidden="true" />
        <h1 className="text-sm font-black text-slate-900">صفحة ولي الأمر</h1>
        <p className="text-xs text-slate-600 leading-relaxed max-w-md mx-auto">
          الشاشة دي بتفتح بحساب ولي أمر. سجّل الدخول بنفس الإيميل وكلمة المرور اللي اتكتبوا في صفحة ولي الأمر.
        </p>
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center px-4 rounded-xl bg-brand-blue text-white text-xs font-bold"
        >
          رجوع لصفحة الدخول
        </Link>
      </div>
    );
  }

  return <ParentDashboardView parent={parent} student={student} isArabic onLogout={logout} />;
}

export default function ParentDashboardPage() {
  return (
    <Suspense fallback={<p className="text-xs text-slate-500 px-1">بنجهّز صفحتك…</p>}>
      <ParentHome />
    </Suspense>
  );
}
