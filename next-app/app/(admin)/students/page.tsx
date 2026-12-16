'use client';

/**
 * الطلاب (أدمن): قائمة حقيقية من قاعدة البيانات المشتركة.
 * اختيار طالب بيفتح مساره `/students/[id]` (نفس نافذة الملف الشخصي).
 */
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { StudentMonitoring } from '../../../../src/components/admin/StudentMonitoring';
import { AdminEditModal } from '../../../../src/components/admin/AdminEditModal';
import { PasswordResetModal } from '../../../../src/components/admin/PasswordResetModal';
import { useStudents } from '../../_lib/live';
import { useSession } from '../../session';
import { useToast } from '../../_lib/toast';
import { SyncBanner } from '../../_lib/sync-banner';
import { deleteStudent, logPasswordReset, saveStudentEdits, toggleStudentAdmin, type Actor } from '../../_lib/actions';
import type { Student } from '../../../../src/types';

export default function StudentsPage() {
  const router = useRouter();
  const toast = useToast();
  const { session, role } = useSession();
  const { students, sync, loaded } = useStudents();
  const [editing, setEditing] = useState<Student | null>(null);
  const [resetFor, setResetFor] = useState<Student | null>(null);

  const actor: Actor = {
    uid: session?.uid || 'UNKNOWN-ADMIN',
    name: session?.displayName || session?.email || 'Admin'
  };

  return (
    <div className="space-y-3">
      <SyncBanner sync={sync} />

      {loaded && students.length === 0 && sync.status === 'online' && (
        <p className="text-xs text-slate-500 px-1">مفيش طلاب مسجّلين في قاعدة البيانات لحد الآن.</p>
      )}

      <StudentMonitoring
        students={students}
        isArabic
        canDelete={role === 'superadmin'}
        onSelectStudent={(student: Student) => router.push(`/students/${student.id}`)}
        onEditStudent={(student: Student) => setEditing(student)}
        onResetPassword={(student: Student) => setResetFor(student)}
        onDeleteStudent={async (student: Student) => {
          const result = await deleteStudent(student, actor);
          toast(result.ok ? 'الطالب اتحذف من قاعدة البيانات.' : `ماقدرتش أحذف: ${result.error}`);
        }}
        onToggleStudentAdmin={async (student: Student) => {
          const result = await toggleStudentAdmin(student, actor);
          if (!result.ok) {
            toast(`ماقدرتش أغيّر الصلاحية: ${result.error}`);
            return;
          }
          toast(result.promoting ? 'الطالب بقى أدمن.' : 'صلاحية الأدمن اتشالت.');
        }}
      />

      {editing && (
        <AdminEditModal
          student={editing}
          isOpen
          isArabic
          onClose={() => setEditing(null)}
          onSave={async (updated, generatedLogs) => {
            const result = await saveStudentEdits(updated, generatedLogs, actor);
            if (!result.ok) return { success: false, error: result.error };
            setEditing(null);
            toast('التعديلات اتحفظت.');
            return { success: true };
          }}
        />
      )}

      {resetFor && (
        <PasswordResetModal
          student={resetFor}
          isOpen
          isArabic
          onClose={() => setResetFor(null)}
          onLogResetAction={(studentId, studentName) => logPasswordReset(studentId, studentName, actor)}
        />
      )}
    </div>
  );
}
