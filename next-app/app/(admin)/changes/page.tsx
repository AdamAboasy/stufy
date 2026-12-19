'use client';

/** «اللي اتغير»: كل تعديلات المدرسين من أول النهاردة، مع زرار رجوع. */
import { QuestionChanges } from '../../../../src/components/admin/QuestionChanges';
import { useSession } from '../../session';

export default function ChangesPage() {
  const { session } = useSession();
  return (
    <QuestionChanges
      isArabic
      adminUid={session?.uid || 'UNKNOWN-ADMIN'}
      adminName={session?.displayName || session?.email || 'Admin'}
    />
  );
}
