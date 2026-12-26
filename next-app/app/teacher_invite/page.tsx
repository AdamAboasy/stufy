'use client';

/**
 * صفحة دعوة المدرس في النيكست: نفس الشاشة المشتركة مع الريأكت.
 * اللينك اللي بيتعمل من لوحة الإدارة بيشيل التوكن في `?teacherInvite=`.
 */
import { useRouter } from 'next/navigation';
import { TeacherInviteAccept } from '../../../src/components/teacher/TeacherInviteAccept';
import { TEACHER_INVITE_PARAM } from '../../../src/lib/teacherInvites';

const tokenFromUrl = (): string | null => {
  if (typeof window === 'undefined') return null;
  const token = new URLSearchParams(window.location.search).get(TEACHER_INVITE_PARAM);
  return token && /^[a-f0-9]{32}$/.test(token) ? token : null;
};

export default function TeacherInvitePage() {
  const router = useRouter();
  const token = tokenFromUrl();
  if (!token) {
    return (
      <div className="min-h-screen bg-surface p-6 text-center text-sm text-slate-700">
        اللينك ناقص. افتح اللينك اللي وصلك زي ما هو.
      </div>
    );
  }
  return <TeacherInviteAccept token={token} isArabic onAccepted={() => router.push('/')} />;
}
