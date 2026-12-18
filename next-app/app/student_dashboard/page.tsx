'use client';

/**
 * لوحة الطالب: الشاشة الحقيقية (`StudentDashboardView`) بملف الطالب من قاعدة
 * البيانات. لغير الطالب: حالة فاضية نظيفة — مفيش بيانات وهمية.
 */
import { Suspense, useCallback, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { GraduationCap } from 'lucide-react';
import { StudentDashboardView, type SubTab } from '../../../src/components/student/StudentDashboardView';
import { PendingActivationPage } from '../../../src/components/student/PendingActivationPage';
import { ParentSetupPage } from '../../../src/components/parent/ParentSetupPage';
import { adminSignOut } from '../../../src/lib/authService';
import { upsertStudent, updateStudentPresence } from '../../../src/lib/studentsService';
import { createParentInvite } from '../../../src/lib/parentsService';
import { needsParentSetup, type ParentDraft } from '../../../src/lib/parentAccount';
import { useSession } from '../session';
import { useCurrentStudent } from '../_lib/use-student';
import { renewExistingStudent } from '../_lib/register';
import { useToast } from '../_lib/toast';

function Dashboard() {
  const router = useRouter();
  const toast = useToast();
  const { role, status } = useSession();
  const { student, loaded, error, studentId } = useCurrentStudent();
  // الصفحة الإلزامية بتفضل معروضة بعد النجاح لحد ما الطالب يقول «تمام»،
  // فشاشة «تم التسجيل بنجاح» ما تتشالش من تحت إيده لما ملفه يتحدّث.
  const [parentSetupDone, setParentSetupDone] = useState(false);
  const logout = async () => {
    await adminSignOut();
    router.replace('/');
  };
  const updatePresence = useCallback((screen: SubTab) => {
    if (studentId) void updateStudentPresence(studentId, { screen, at: new Date().toISOString() });
  }, [studentId]);

  if (status === 'loading') {
    return <p role="status" className="text-xs text-slate-500 px-1">بنجهّز صفحتك…</p>;
  }

  if (role === 'parent') {
    return (
      <div className="max-w-3xl mx-auto mt-6 rounded-2xl border border-line bg-surface-raised p-8 text-center space-y-3">
        <GraduationCap className="w-8 h-8 text-brand-blue mx-auto" aria-hidden="true" />
        <h1 className="text-sm font-black text-slate-900">دي صفحة الطالب</h1>
        <p className="text-xs text-slate-600 leading-relaxed max-w-md mx-auto">
          حسابك حساب ولي أمر، فبيشوف متابعة ابنك وتقاريره من صفحة ولي الأمر.
        </p>
        <Link
          href="/parent_dashboard"
          className="inline-flex min-h-[44px] items-center px-4 rounded-xl bg-brand-blue text-white text-xs font-bold"
        >
          روح لصفحة ولي الأمر
        </Link>
      </div>
    );
  }

  if (role !== 'student' && role !== 'admin' && role !== 'superadmin') {
    return (
      <div className="max-w-3xl mx-auto mt-6 rounded-2xl border border-line bg-surface-raised p-8 text-center space-y-3">
        <GraduationCap className="w-8 h-8 text-brand-blue mx-auto" aria-hidden="true" />
        <h1 className="text-sm font-black text-slate-900">لوحة الطالب</h1>
        <p className="text-xs text-slate-600 leading-relaxed max-w-md mx-auto">
          الشاشة دي بتقرا بيانات الطالب من جلسته. سجّل الدخول بحساب طالب عشان تشوفها.
        </p>
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center px-4 rounded-xl bg-brand-blue text-white text-xs font-bold"
        >
          رجوع لصفحة الدخول
        </Link>
      </div>
    );
  }

  if (!loaded) {
    return (
      <p className="text-xs text-slate-500 px-1">
        {error ? `تعذّر تحميل ملفك: ${error}` : 'بنجهّز صفحتك…'}
      </p>
    );
  }

  if (!student) {
    return (
      <div className="max-w-3xl mx-auto mt-6 rounded-2xl border border-line bg-surface-raised p-8 text-center space-y-3">
        <GraduationCap className="w-8 h-8 text-brand-blue mx-auto" aria-hidden="true" />
        <h1 className="text-sm font-black text-slate-900">مفيش ملف طالب على الحساب ده</h1>
        <p className="text-xs text-slate-600">لو لسه مسجّل، ابدأ بالتفعيل بكود.</p>
        <Link
          href="/activation_page"
          className="inline-flex min-h-[44px] items-center px-4 rounded-xl bg-brand-blue text-white text-xs font-bold"
        >
          التفعيل بكود
        </Link>
      </div>
    );
  }

  if (role === 'student' && student.activationPending) {
    return (
      <PendingActivationPage
        student={student}
        isArabic
        onActivate={code => renewExistingStudent(code, student)}
        onLogout={logout}
      />
    );
  }

  if (!parentSetupDone && needsParentSetup(student)) {
    return (
      <ParentSetupPage
        student={student}
        isArabic
        onLogout={logout}
        onSubmit={async (draft: ParentDraft) => {
          const result = await createParentInvite(student.id, draft);
          if (!result.ok || !result.code) return { ok: false, error: result.error || 'unknown' };
          setParentSetupDone(true);
          return { ok: true, code: result.code };
        }}
        onDone={() => {
          setParentSetupDone(false);
          router.replace('/student_dashboard');
        }}
      />
    );
  }

  return (
    <StudentDashboardView
      student={student}
      isArabic
      isAdmin={role !== 'student'}
      onGoToActivation={() => router.push('/activation_page')}
      onSwitchToAdmin={() => router.push('/students')}
      onLogout={logout}
      onPresence={updatePresence}
      onUpdateStudent={async updated => {
        const result = await upsertStudent(updated);
        if (!result.ok) toast(`ماقدرتش أحفظ التعديل: ${result.error}`);
      }}
      onSavePlan={async (plan, baseStudent) => {
        const result = await upsertStudent({ ...(baseStudent || student), generatedPlan: plan });
        toast(result.ok ? 'الخطة اتحفظت.' : `ماقدرتش أحفظ الخطة: ${result.error}`);
      }}
      onSaveSetup={async (profile, plan) => {
        const result = await upsertStudent({ ...student, studyProfile: profile, generatedPlan: plan });
        toast(result.ok ? 'الإعداد اتحفظ.' : `ماقدرتش أحفظ الإعداد: ${result.error}`);
      }}
    />
  );
}

export default function StudentDashboardPage() {
  return (
    <Suspense fallback={<p className="text-xs text-slate-500 px-1">بنجهّز صفحتك…</p>}>
      <Dashboard />
    </Suspense>
  );
}
