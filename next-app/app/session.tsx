'use client';

/**
 * الجلسة والدور في next-app.
 *
 * المصدر الحقيقي هو Firebase: `watchSession` بيرجع الجلسة من `staff/{uid}`.
 * الدور هنا مشتق منها في مكان واحد، والشل والحراسة بيقروا من نفس المكان.
 *
 * في وضع التطوير بس (Next dev) ينفع نستعرض دور بـ`?role=admin` من غير جلسة،
 * عشان الشاشات تترندر في الساندبوكس اللي مش واصل لـFirebase. في build
 * الإنتاج المفتاح ده مش موجود: الدور من الجلسة الحقيقية وحده.
 */
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { watchSession, isAdminRole, type AppSession } from '../../src/lib/authService';

export type Role = 'guest' | 'student' | 'parent' | 'admin' | 'superadmin';

export interface SessionState {
  status: 'loading' | 'ready';
  role: Role;
  session: AppSession | null;
  /** الدور من ?role= للتجربة المحلية، مش جلسة */
  preview: boolean;
}

const PREVIEW_KEY = 'ssp.next.role';

const roleOf = (session: AppSession | null): Role => {
  if (!session) return 'guest';
  if (session.role === 'SUPER_ADMIN') return 'superadmin';
  // ولي الأمر مش أدمن ومش طالب: بيقرا ملف طالبه هو بس
  if (session.role === 'PARENT') return 'parent';
  return isAdminRole(session.role) ? 'admin' : 'student';
};

const isPreviewRole = (value: string | null): value is Exclude<Role, 'guest'> =>
  value === 'admin' || value === 'student' || value === 'superadmin';

const SessionContext = createContext<SessionState>({
  status: 'loading',
  role: 'guest',
  session: null,
  preview: false
});

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const lastScope = useRef<string | null>(null);
  const [state, setState] = useState<SessionState>({
    status: 'loading',
    role: 'guest',
    session: null,
    preview: false
  });

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      try {
        const asked = new URLSearchParams(window.location.search).get('role');
        if (isPreviewRole(asked)) window.localStorage.setItem(PREVIEW_KEY, asked);
        const chosen = isPreviewRole(asked) ? asked : window.localStorage.getItem(PREVIEW_KEY);
        if (isPreviewRole(chosen)) {
          setState({ status: 'ready', role: chosen, session: null, preview: true });
        }
      } catch {
        /* متصفح من غير تخزين */
      }
    }

    return watchSession(session => {
      // مفيش مقارنة بـgetCurrentAuthUser() هنا: على Next أول تحديث بيوصل من
      // onAuthStateChanged قبل ما auth.currentUser يتظبط، فالمقارنة كانت بترمي
      // الجلسة اللي لسه داخلة → الطالب بيسجّل دخول ناجح والتطبيق يفضل زائر
      // (شاشة الدخول بتفضل مكانها و/student_dashboard بتقول «سجّل الدخول»).
      // watchSession أصلاً بيبعت null وقت الخروج، فمفيش داعي للفلتر ده.
      const scope = session ? `${session.uid}:${session.role}` : null;
      if (lastScope.current !== scope) {
        queryClient.clear();
        lastScope.current = scope;
      }
      setState(prev => {
        if (session) return { status: 'ready', role: roleOf(session), session, preview: false };
        // مفيش جلسة حقيقية: لو بنعرض دور للمعاينة ما نلغيهوش
        return prev.preview ? prev : { status: 'ready', role: 'guest', session: null, preview: false };
      });
    });
  }, [queryClient]);

  return <SessionContext.Provider value={state}>{children}</SessionContext.Provider>;
}

export const useSession = (): SessionState => useContext(SessionContext);
