'use client';

/**
 * وضع الدعم (أدمن): شاشة الطالب كاملة بصلاحية الأدمن، مع خروج واضح.
 * مسار منفصل بدل تبديل تبويب زي Vite — نفس المكوّن المشترك.
 */
import { useParams, useRouter } from 'next/navigation';
import { StudentSupportMode } from '../../../../../src/components/admin/StudentSupportMode';
import { useStudents } from '../../../_lib/live';
import { SyncBanner } from '../../../_lib/sync-banner';

export default function SupportModePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { students, sync, loaded } = useStudents();
  const id = typeof params.id === 'string' ? params.id : '';
  const student = students.find(entry => entry.id === id) || null;

  if (loaded && !student) {
    return (
      <div className="space-y-3">
        <SyncBanner sync={sync} />
        <div className="rounded-2xl border border-line bg-surface-raised p-6 text-center space-y-2">
          <p className="text-xs font-bold text-slate-800">مفيش طالب بالمعرّف ده.</p>
          <button type="button" onClick={() => router.push('/students')} className="min-h-[44px] px-4 rounded-xl bg-brand-blue text-white text-xs font-bold">
            رجوع للطلاب
          </button>
        </div>
      </div>
    );
  }

  if (!student) return <SyncBanner sync={sync} />;

  return <StudentSupportMode student={student} isArabic onExitSupportMode={() => router.push(`/students/${student.id}`)} />;
}
