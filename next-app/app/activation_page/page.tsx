'use client';

/**
 * صفحة التفعيل بكود (زائر أو طالب).
 * الواجهة كاملة، لكن التفعيل نفسه لسه على التطبيق الحالي: العملية بتعمل
 * مستند طالب في معاملة واحدة مع استهلاك الكود، ودي متوصلة في Vite مش هنا.
 */
import { useRouter } from 'next/navigation';
import { ActivationCodePage } from '../../../src/components/student/ActivationCodePage';
import { useSession } from '../session';

export default function ActivationPage() {
  const router = useRouter();
  const { session } = useSession();

  return (
    <ActivationCodePage
      isArabic
      activeCodes={[]}
      isLoggedIn={!!session}
      onBackToDashboard={() => router.push(session ? '/student_dashboard' : '/')}
      onActivateSuccess={async () => ({
        success: false,
        error: 'التفعيل لسه على التطبيق الحالي. نسخة Next بتعرض الصفحة بس، مش بتستهلك الكود.'
      })}
    />
  );
}
