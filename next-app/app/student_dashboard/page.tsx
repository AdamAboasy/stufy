'use client';

/**
 * لوحة الطالب.
 *
 * مفيش طبقة جلسة في next-app لسه، فالشاشة الحقيقية مش بتترندر ببيانات مؤقتة:
 * بنعرض حالة فاضية واضحة بدالها. أول ما الجلسة تتحول، السطر اللي بيرندر
 * StudentDashboardView بيتفتح.
 */
import Link from 'next/link';
import { GraduationCap } from 'lucide-react';

export default function StudentDashboardPage() {
  return (
    <div className="max-w-3xl mx-auto mt-6 rounded-2xl border border-line bg-surface-raised p-8 text-center space-y-3">
      <GraduationCap className="w-8 h-8 text-brand-blue mx-auto" aria-hidden="true" />
      <h1 className="text-sm font-black text-slate-900">لوحة الطالب</h1>
      <p className="text-xs text-slate-600 leading-relaxed max-w-md mx-auto">
        الشاشة دي بتقرا بيانات الطالب من جلسته. تطبيق Next لسه مالوش طبقة جلسة، فمفيش بيانات تتعرض هنا.
      </p>
      <Link
        href="/questions"
        className="inline-flex min-h-[44px] items-center px-4 rounded-xl bg-brand-blue text-white text-xs font-bold"
      >
        روح لأسئلتي
      </Link>
    </div>
  );
}
