'use client';

/**
 * الشل: الهيدر والناف. مكتوب في next-app/ بس، وApp.tsx ما اتلمسش.
 * الروابط هي نفس تبويبات التطبيق الحالي، كل واحد بقى مسار.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Logo } from '../../src/components/brand/Logo';

const NAV = [
  { href: '/student_dashboard', label: 'لوحة الطالب' },
  { href: '/questions', label: 'أسئلتي' },
  { href: '/students', label: 'الطلاب' },
  { href: '/admins', label: 'الإدارة' },
  { href: '/code_generator', label: 'أكواد التفعيل' },
  { href: '/measurement', label: 'القياس' },
  { href: '/audit_logs', label: 'سجل التدقيق' },
  { href: '/delete_students', label: 'حذف الطلاب' }
];

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="min-h-screen bg-white">
      <header className="border-b border-line bg-surface-raised">
        <div className="max-w-5xl mx-auto flex items-center gap-3 px-4 py-2.5">
          <Logo />
          <span className="text-sm font-black text-slate-900">SSP</span>
          <nav className="ms-auto flex items-center gap-1 overflow-x-auto">
            {NAV.map(item => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={'min-h-[44px] inline-flex items-center px-2.5 rounded-xl text-[11px] font-bold whitespace-nowrap ' + (active ? 'bg-brand-blue/10 text-brand-blue-dark' : 'text-slate-600')}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>
      <main className="max-w-5xl mx-auto p-4">{children}</main>
    </div>
  );
}
