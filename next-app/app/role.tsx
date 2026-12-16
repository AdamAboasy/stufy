'use client';

/**
 * الدور الحالي في تطبيق Next.
 *
 * لسه مفيش طبقة جلسة حقيقية هنا (الجلسة في التطبيق الحالي بتيجي من Firebase).
 * الطبقة دي بتعرف دور واحد بس: guest (مش داخل) أو student أو admin، ومصدرها
 * حاليًا `?role=admin` للتجربة المحلية. لما الجلسة تتحول، بيتغيّر مصدرها هنا
 * وخلاص — الشل والمسارات بتقرا من نفس المكان.
 */
import { createContext, useContext, useEffect, useState } from 'react';

export type Role = 'guest' | 'student' | 'admin';

const RoleContext = createContext<Role>('guest');

export function RoleProvider({ children }: { children: React.ReactNode }) {
  const [role, setRole] = useState<Role>('guest');

  useEffect(() => {
    try {
      const asked = new URLSearchParams(window.location.search).get('role');
      if (asked === 'admin' || asked === 'student') {
        setRole(asked);
        window.localStorage.setItem('ssp.next.role', asked);
        return;
      }
      const saved = window.localStorage.getItem('ssp.next.role');
      if (saved === 'admin' || saved === 'student') setRole(saved);
    } catch {
      /* متصفح من غير تخزين: نفضل ضيف */
    }
  }, []);

  return <RoleContext.Provider value={role}>{children}</RoleContext.Provider>;
}

export const useRole = (): Role => useContext(RoleContext);
