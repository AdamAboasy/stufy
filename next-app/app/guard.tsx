'use client';

/**
 * حراسة الدور: مش إخفاء روابط، رفض للمسار نفسه.
 * اللي بيكتب `/students` في العنوان وهو طالب بيشوف شاشة رفض، مش الشاشة.
 * (الحماية النهائية للبيانات في قواعد Firestore، ودي طبقة واجهة فوقها.)
 */
import Link from 'next/link';
import { Lock } from 'lucide-react';
import { useSession, type Role } from './session';

const ROLE_AR: Record<Role, string> = {
  guest: 'مش داخل',
  student: 'طالب',
  parent: 'ولي أمر',
  admin: 'أدمن',
  superadmin: 'أدمن أعلى'
};

const HOME_OF: Record<Role, string> = {
  guest: '/',
  student: '/student_dashboard',
  parent: '/parent_dashboard',
  admin: '/students',
  superadmin: '/students'
};

export function RequireRole({
  allow,
  note,
  children
}: {
  allow: Role[];
  note?: string;
  children: React.ReactNode;
}) {
  const { status, role } = useSession();

  if (status === 'loading') {
    return (
      <div className="mt-12 flex flex-col items-center gap-3 text-slate-500">
        <div className="w-8 h-8 rounded-full border-2 border-brand-blue border-t-transparent animate-spin" aria-hidden="true" />
        <p className="text-xs font-semibold">بنتأكد من صلاحيتك…</p>
      </div>
    );
  }

  if (!allow.includes(role)) {
    return (
      <div className="max-w-lg mx-auto mt-10 rounded-2xl border border-line bg-surface-raised p-8 text-center space-y-3">
        <Lock className="w-8 h-8 text-rose-600 mx-auto" aria-hidden="true" />
        <h1 className="text-sm font-black text-slate-900">الشاشة دي مش لحسابك</h1>
        <p className="text-xs text-slate-600 leading-relaxed">
          {note || 'الشاشة دي محتاجة صلاحية أدمن.'} دورك الحالي: <b>{ROLE_AR[role]}</b>.
        </p>
        <Link
          href={HOME_OF[role]}
          className="inline-flex min-h-[44px] items-center px-4 rounded-xl bg-brand-blue text-white text-xs font-bold"
        >
          {role === 'student' || role === 'parent' ? 'روح لصفحتك' : 'روح لصفحة الدخول'}
        </Link>
      </div>
    );
  }

  return <>{children}</>;
}
