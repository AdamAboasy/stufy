'use client';

/**
 * صفحة ولي الأمر: استخدام كود الدعوة واختيار كلمة المرور.
 * نفس الشاشة المشتركة مع الريأكت — الطالب ما بيعرفش كلمة المرور دي.
 */
import { useRouter } from 'next/navigation';
import { ParentInviteRedeemPage } from '../../../src/components/parent/ParentInviteRedeemPage';

export default function ParentInvitePage() {
  const router = useRouter();
  return (
    <ParentInviteRedeemPage
      isArabic
      onBack={() => router.push('/')}
      onDone={() => router.push('/')}
    />
  );
}
