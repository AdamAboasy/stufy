'use client';

/**
 * الشل: الهيدر والناف. مكتوب في next-app/ بس، وApp.tsx ما اتلمسش.
 * كل رابط في الناف بيظهر لدور معيّن، والحراسة نفسها في `(admin)/layout.tsx`
 * — الرابط المخفي مش الحماية.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { adminSignOut, getCurrentAuthUser } from '../../src/lib/authService';
import { Button } from '../../src/components/ui/button';
import { useToast } from './_lib/toast';
import { Logo } from '../../src/components/brand/Logo';
import { TabList, tabClass } from '../../src/components/ui/tabs';
import { useSession, type Role } from './session';

type NavItem = { href: string; label: string; allow: Role[] };

const ADMIN: Role[] = ['admin', 'superadmin'];
const EVERYONE: Role[] = ['guest', 'student', 'admin', 'superadmin'];
/** ولي الأمر مالوش في شاشات الطالب: هو بيشوف صفحته هو بس */
const PARENT_ONLY: Role[] = ['parent'];

const NAV: NavItem[] = [
  { href: '/parent_dashboard', label: 'متابعة ولي الأمر', allow: PARENT_ONLY },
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
const BARE = ['/', '/register', '/activation_page', '/parent_invite'];

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const { role, session } = useSession();
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    document.querySelector('[data-ssp-shell-tabs] [aria-current=page]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [pathname, role]);

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await adminSignOut();
      if (getCurrentAuthUser()) {
        toast('ما قدرناش نسجّل خروجك. جرّب تاني.');
        return;
      }
      router.replace('/?admin=1');
    } finally {
      setSigningOut(false);
    }
  }
  const items = NAV.filter(item => item.allow.includes(role));

  if (BARE.includes(pathname)) return <main className="min-h-screen">{children}</main>;

  return (
    <div className="min-h-screen bg-white">
      <header className="border-b border-line bg-surface-raised">
        <div className="max-w-5xl mx-auto grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 px-4 py-2.5 md:grid-cols-[auto_minmax(0,1fr)_auto]">
          <Logo isArabic size="sm" />
          <TabList data-ssp-shell-tabs label="أقسام التطبيق" className="col-span-2 row-start-2 min-w-0 md:col-span-1 md:col-start-2 md:row-start-1">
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
          {session && (role === 'admin' || role === 'superadmin' || role === 'parent') && (
            <Button
              variant="secondary"
              size="icon"
              className="col-start-2 row-start-1 justify-self-end md:col-start-3"
              aria-label="تسجيل الخروج"
              title="تسجيل الخروج"
              disabled={signingOut}
              onClick={signOut}
            >
              <LogOut aria-hidden="true" className="h-4 w-4" />
            </Button>
          )}
        </div>
      </header>
      <main className="max-w-5xl mx-auto p-4">{children}</main>
    </div>
  );
}
