'use client';

/**
 * صفحة قبول دعوة الإدارة العليا (Next): نفس شاشة القبول المشتركة، بس بمسار
 * ثابت `/invite` عشان لينك الدعوة يشتغل في التطبيقين بنفس الشكل.
 * اللينك اللي بيتولّد من `buildInviteLink` هو `<origin>/invite?adminInvite=<token>`.
 */
import { Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import { AdminInviteAccept } from '../../../src/components/auth/AdminInviteAccept';

const TOKEN_RE = /^[a-f0-9]{32}$/;

function InviteScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const token = (params.get('adminInvite') || params.get('token') || '').trim();

  if (!TOKEN_RE.test(token)) {
    return (
      <div className="mx-auto mt-10 max-w-lg rounded-2xl border border-line bg-surface-raised p-6 text-center space-y-3">
        <ShieldCheck className="mx-auto h-8 w-8 text-brand-blue" aria-hidden="true" />
        <h1 className="text-sm font-black text-ink">لينك الدعوة مش مظبوط</h1>
        <p className="text-xs leading-relaxed text-slate-600">
          اللينك ناقص أو متعدّل. اطلب من الإدارة العليا دعوة جديدة، وخُد اللينك كامل زي ما اتبعت.
        </p>
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center rounded-xl border border-line bg-surface px-4 text-xs font-bold text-ink"
        >
          رجوع لصفحة الدخول
        </Link>
      </div>
    );
  }

  return <AdminInviteAccept token={token} isArabic onAccepted={() => router.push('/')} />;
}

export default function InvitePage() {
  return (
    <Suspense fallback={<p className="px-1 text-xs text-slate-500">بنجهّز الدعوة…</p>}>
      <InviteScreen />
    </Suspense>
  );
}
