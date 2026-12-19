'use client';

/** المدرسين (أدمن أعلى بس): دعوة مدرس بلينك، وإيقاف وتفعيل وتعديل المواد. */
import { TeacherInvites } from '../../../../src/components/admin/TeacherInvites';
import { RequireRole } from '../../guard';
import { useSession } from '../../session';

export default function TeachersPage() {
  const { session } = useSession();
  return (
    <RequireRole allow={['superadmin']} note="إدارة المدرسين للأدمن الأعلى بس.">
      <TeacherInvites
        isArabic
        adminUid={session?.uid || 'UNKNOWN-ADMIN'}
        adminName={session?.displayName || session?.email || 'Admin'}
      />
    </RequireRole>
  );
}
