'use client';

/**
 * صفحة التفعيل بكود (زائر أو طالب).
 * الواجهة كاملة، لكن التفعيل نفسه لسه على التطبيق الحالي: العملية بتعمل
 * مستند طالب في معاملة واحدة مع استهلاك الكود، ودي متوصلة في Vite مش هنا.
 */
import { useRouter } from 'next/navigation';
import { ActivationCodePage } from '../../../src/components/student/ActivationCodePage';
import { useSession } from '../session';
import { registerStudent } from '../_lib/register';

export default function ActivationPage() {
  const router = useRouter();
  const { session } = useSession();

  return (
    <ActivationCodePage
      isArabic
      activeCodes={[]}
      isLoggedIn={!!session}
      onBackToDashboard={() => router.push(session ? '/student_dashboard' : '/')}
      onActivateSuccess={async (code, _plan, studentName, studentEmail, studentPassword) => {
        // الكود بيتستهلك في معاملة واحدة مع إنشاء ملف الطالب (registerStudent).
        if (!studentName || !studentEmail || !studentPassword) {
          return { success: false, error: 'لازم الاسم والإيميل وكلمة السر مع الكود.' };
        }
        const result = await registerStudent({
          fullName: studentName,
          email: studentEmail,
          password: studentPassword,
          activationCode: code
        });
        if (result.success) router.push('/student_dashboard');
        return result;
      }}
    />
  );
}
