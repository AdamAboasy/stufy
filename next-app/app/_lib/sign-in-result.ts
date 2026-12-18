import type { AppSession } from '../../../src/lib/authService';

type AuthResult = { ok: boolean; session?: AppSession; error?: string };
type SignInPortal = 'admin' | 'student';

type Landing = '/admins' | '/students' | '/student_dashboard' | '/parent_dashboard';
type SignInResult = { success: true; href: Landing } | { success: false; error: string };

export function signInResult(portal: SignInPortal, auth: AuthResult): SignInResult {
  if (!auth.ok || !auth.session) {
    return { success: false, error: auth.error || 'تعذّر تسجيل الدخول. حاول مرة تانية.' };
  }

  // ولي الأمر بيدخل من نفس بوابة الطالب، ودوره هو اللي بيحدد وين يروح
  if (portal === 'student') {
    return { success: true, href: auth.session.role === 'PARENT' ? '/parent_dashboard' : '/student_dashboard' };
  }

  switch (auth.session.role) {
    case 'SUPER_ADMIN': return { success: true, href: '/admins' };
    case 'STUDENT_ADMIN': return { success: true, href: '/students' };
    default: return { success: false, error: 'الحساب ده ما عندوش صلاحية دخول لوحة الإدارة.' };
  }
}
