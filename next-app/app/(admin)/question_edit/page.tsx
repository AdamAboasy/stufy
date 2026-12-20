'use client';

/** تعديل الأسئلة (أدمن أعلى بس): نفس شاشة المدرس، بكل المواد ومفيش ملف مدرس. */
import { TeacherWorkspace } from '../../../../src/components/teacher/TeacherWorkspace';
import { RequireRole } from '../../guard';
import { useSession } from '../../session';

export default function QuestionEditPage() {
  const { session } = useSession();
  return (
    <RequireRole allow={['superadmin']} note="تعديل الأسئلة للأدمن الأعلى بس.">
      <TeacherWorkspace
        isArabic
        uid={session?.uid || 'UNKNOWN-ADMIN'}
        displayName={session?.displayName || session?.email || 'Admin'}
        adminMode
        onLogout={() => undefined}
      />
    </RequireRole>
  );
}
