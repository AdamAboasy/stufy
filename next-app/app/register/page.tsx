'use client';

/**
 * تسجيل طالب جديد (٤ خطوات) → حساب + تجربة ٣ أيام → صفحة التفعيل بكود.
 * الحساب بيتعمل فعلًا هنا — «متحقق: لا» لحد ما يتجرب بحساب حقيقي.
 */
import { useRouter } from 'next/navigation';
import { RegistrationWizard } from '../../../src/components/auth/RegistrationWizard';
import { registerPending } from '../_lib/register';

export default function RegisterPage() {
  const router = useRouter();

  return (
    <RegistrationWizard
      isArabic
      onSubmit={async payload => {
        const result = await registerPending(payload);
        if (result.success) router.push('/activation_page');
        return result;
      }}
    />
  );
}
