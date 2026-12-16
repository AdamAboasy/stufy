'use client';

/** حذف الطلاب (أدمن أعلى بس): حذف حساب طالب أو تصفير كل البيانات. */
import { StudentDeletionPanel } from '../../../../src/components/admin/StudentDeletionPanel';
import { RequireRole } from '../../guard';
import { useStudents } from '../../_lib/live';
import { useSession } from '../../session';
import { useToast } from '../../_lib/toast';
import { SyncBanner } from '../../_lib/sync-banner';
import { deleteStudent, type Actor } from '../../_lib/actions';
import { wipeAllAppData } from '../../../../src/lib/wipeService';
import type { Student } from '../../../../src/types';

export default function DeleteStudentsPage() {
  const toast = useToast();
  const { session } = useSession();
  const { students, sync } = useStudents();

  const actor: Actor = {
    uid: session?.uid || 'UNKNOWN-ADMIN',
    name: session?.displayName || session?.email || 'Admin'
  };

  return (
    <RequireRole allow={['superadmin']} note="حذف الحسابات للأدمن الأعلى بس.">
      <div className="space-y-3">
        <SyncBanner sync={sync} />
        <StudentDeletionPanel
          students={students}
          isArabic
          cloudConnected={sync.status === 'online'}
          cloudError={sync.error || null}
          onDeleteStudent={async (student: Student) => {
            const result = await deleteStudent(student, actor);
            if (!result.ok) toast(`ماقدرتش أحذف: ${result.error}`);
            return result;
          }}
          onResetAllData={async () => {
            const report = await wipeAllAppData();
            const total = Object.values(report.deleted).reduce((sum, count) => sum + count, 0);
            return {
              ok: report.ok,
              summary: `اتحذف ${total} مستند. حساب الإدارة باقي زي ما هو.`,
              errors: report.errors
            };
          }}
        />
      </div>
    </RequireRole>
  );
}
