'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ActivationCodePage } from '../../../src/components/student/ActivationCodePage';
import { useSession } from '../session';
import { useCurrentStudent } from '../_lib/use-student';
import { registerStudent, renewExistingStudent } from '../_lib/register';

export default function ActivationPage() {
  const router = useRouter();
  const { status, session } = useSession();
  const { student, error, loaded } = useCurrentStudent();
  const [creatingAccount, setCreatingAccount] = useState(false);

  if (!creatingAccount && (status === 'loading' || (session && !loaded && !error))) {
    return <p role="status" className="p-4 text-sm text-slate-600">بنجهّز صفحة التفعيل…</p>;
  }

  return (
    <ActivationCodePage
      isArabic
      isLoggedIn={!!session && !creatingAccount}
      onBackToDashboard={() => router.push(session ? '/student_dashboard' : '/')}
      onActivateSuccess={async (code, _plan, studentName, studentEmail, studentPassword) => {
        if (session) {
          if (error) return { success: false, error: 'ما قدرناش نحمل ملفك. حدّث الصفحة وحاول تاني.' };
          if (!student) return { success: false, error: 'الحساب ده ملوش ملف طالب. سجّل الدخول بحساب الطالب.' };
          const result = await renewExistingStudent(code, student);
          if (result.success) router.replace('/student_dashboard');
          return result;
        }
        if (!studentName || !studentEmail || !studentPassword) {
          return { success: false, error: 'لازم الاسم والإيميل وكلمة السر مع الكود.' };
        }
        setCreatingAccount(true);
        try {
          const result = await registerStudent({
            fullName: studentName,
            email: studentEmail,
            password: studentPassword,
            activationCode: code
          });
          if (result.success) router.replace('/student_dashboard');
          return result;
        } finally {
          setCreatingAccount(false);
        }
      }}
    />
  );
}
