'use client';

/**
 * الشل: الهيدر والناف. مكتوب في next-app/ بس، وApp.tsx ما اتلمسش.
 * كل رابط في الناف بيظهر لدور معيّن، والحراسة نفسها في `(admin)/layout.tsx`
 * — الرابط المخفي مش الحماية.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Logo } from '../../src/components/brand/Logo';
import { TabList, tabClass } from '../../src/components/ui/tabs';
import { useSession, type Role } from './session';

type NavItem = { href: string; label: string; allow: Role[] };

const ADMIN: Role[] = ['admin', 'superadmin'];
const EVERYONE: Role[] = ['guest', 'student', 'admin', 'superadmin'];

const NAV: NavItem[] = [
  { href: '/student_dashboard', label: 'لوحة الطالب', allow: EVERYONE },
  { href: '/path-setup', label: 'مسارك', allow: EVERYONE },
  { href: '/questions', label: 'مراجعة الأسئلة', allow: ADMIN },
  { href: '/students', label: 'الطلاب', allow: ADMIN },
  { href: '/admins', label: 'الإدارة', allow: ['superadmin'] },
  { href: '/code_generator', label: 'أكواد التفعيل', allow: ADMIN },
  { href: '/measurement', label: 'القياس', allow: ADMIN },
  { href: '/audit_logs', label: 'سجل التدقيق', allow: ADMIN },
  { href: '/delete_students', label: 'حذف الطلاب', allow: ['superadmin'] }
];

/** شاشات قبل الدخول: مفيش هيدر ولا ناف — الزائر مالوش مسارات يتنقل بينها. */
const BARE = ['/', '/register', '/activation_page', '/invite'];

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { role } = useSession();
  const items = NAV.filter(item => item.allow.includes(role));

  if (BARE.includes(pathname)) return <main className="min-h-screen">{children}</main>;

  return (
    <div className="min-h-screen bg-white">
      <header className="border-b border-line bg-surface-raised">
        <div className="max-w-5xl mx-auto flex items-center gap-3 px-4 py-2.5">
          <Logo />
          <TabList label="أقسام التطبيق" className="ms-auto">
            {items.map(item => {
              const active = pathname === item.href || pathname.startsWith(item.href + '/');
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  role="tab"
                  aria-selected={active}
                  aria-current={active ? 'page' : undefined}
                  tabIndex={active ? 0 : -1}
                  className={tabClass(active)}
                >
                  {item.label}
                </Link>
              );
            })}
          </TabList>
        </div>
      </header>
      <main className="max-w-5xl mx-auto p-4">{children}</main>
    </div>
  );
}
