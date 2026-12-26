'use client';

/**
 * صفحة ولي الأمر: استخدام كود الدعوة واختيار كلمة المرور.
 * نفس الشاشة المشتركة مع الريأكت — الطالب ما بيعرفش كلمة المرور دي.
 *
 * اللينك اللي بيتبعت في رسالة المتابعة بيشيل الكود، فالصفحة بتفتح عليه على
 * طول، وبعد ما ولي الأمر يعمل كلمة مروره بيدخل صفحة المتابعة مش صفحة تسجيل.
 */
import { useRouter } from 'next/navigation';
import { ParentInviteRedeemPage } from '../../../src/components/parent/ParentInviteRedeemPage';
import { PARENT_INVITE_PARAM } from '../../../src/lib/parentAccount';

const codeFromUrl = (): string | undefined => {
  if (typeof window === 'undefined') return undefined;
  const params = new URLSearchParams(window.location.search);
  const code = params.get(PARENT_INVITE_PARAM) || params.get('code');
  return code ? code.trim() : undefined;
};

export default function ParentInvitePage() {
  const router = useRouter();
  return (
    <ParentInviteRedeemPage
      isArabic
      initialCode={codeFromUrl()}
      onBack={() => router.push('/')}
      onDone={() => router.push('/parent_dashboard')}
    />
  );
}
