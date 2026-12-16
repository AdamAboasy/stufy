'use client';

/** الإدارة (أدمن أعلى بس): دعوات الأدمنز. */
import { AdminInvites } from '../../../../src/components/admin/AdminInvites';
import { RequireRole } from '../../guard';
import { useSession } from '../../session';

export default function AdminsPage() {
  const { session } = useSession();
  return (
    <RequireRole allow={['superadmin']} note="إدارة الأدمنز للأدمن الأعلى بس.">
      <AdminInvites
        isArabic
        adminUid={session?.uid || 'UNKNOWN-ADMIN'}
        adminName={session?.displayName || session?.email || 'Admin'}
      />
    </RequireRole>
  );
}
