'use client';

/**
 * لوحة الطالب.
 *
 * للطالب: مواد ودروسه بعد فلترة مرحلته ونظامه (الفلترة في `_lib/path-filter.ts`).
 * لغير الطالب: حالة فاضية نظيفة — مفيش بيانات وهمية.
 */
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { GraduationCap } from 'lucide-react';
import { useSession } from '../session';
import { StudentQuestionsList } from '../_lib/student-questions-list';
import { availableSystemsFor, type EducationSystemKey } from '../_lib/path-filter';


function Dashboard() {
  const { role } = useSession();
  const params = useSearchParams();
  // المرحلة والنظام بييجوا من جلسة الطالب. في وضع التطوير ينفع يتحددوا من العنوان للمعاينة.
  const stageId = params.get('stage') || 'sec-3';
  // النظام لازم يكون متاح للمرحلة: البكالوريا في تانية ثانوي بس.
  const systems = availableSystemsFor(stageId);
  const asked = params.get('system') as EducationSystemKey | null;
  const system: EducationSystemKey = asked && systems.includes(asked) ? asked : 'general';

  // اللغة التانية بتيجي من academicPath في جلسة الطالب؛ في التطوير من العنوان.
  const secondLanguage = params.get('lang') || undefined;
  if (role === 'student') {
    return <StudentQuestionsList stageId={stageId} system={system} secondLanguage={secondLanguage} />;
  }

  return (
    <div className="max-w-3xl mx-auto mt-6 rounded-2xl border border-line bg-surface-raised p-8 text-center space-y-3">
      <GraduationCap className="w-8 h-8 text-brand-blue mx-auto" aria-hidden="true" />
      <h1 className="text-sm font-black text-slate-900">لوحة الطالب</h1>
      <p className="text-xs text-slate-600 leading-relaxed max-w-md mx-auto">
        الشاشة دي بتقرا بيانات الطالب من جلسته. تطبيق Next لسه مالوش طبقة جلسة، فمفيش بيانات تتعرض هنا.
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

export default function StudentDashboardPage() {
  return (
    <Suspense fallback={<p className="text-xs text-slate-500 px-1">بنجهّز صفحتك…</p>}>
      <Dashboard />
    </Suspense>
  );
}
