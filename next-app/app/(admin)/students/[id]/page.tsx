'use client';

/** ملف طالب واحد: نفس قائمة الطلاب + نافذة الملف مفتوحة على المسار. */
import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { StudentMonitoring } from '../../../../../src/components/admin/StudentMonitoring';
import { StudentProfileModal } from '../../../../../src/components/admin/StudentProfileModal';
import { AdminEditModal } from '../../../../../src/components/admin/AdminEditModal';
import { PasswordResetModal } from '../../../../../src/components/admin/PasswordResetModal';
import { Button } from '../../../../../src/components/ui/button';
import { useStudents } from '../../../_lib/live';
import { useSession } from '../../../session';
import { useToast } from '../../../_lib/toast';
import { SyncBanner } from '../../../_lib/sync-banner';
import { deleteStudent, logPasswordReset, revokeDevice, saveStudentEdits, toggleStudentAdmin, type Actor } from '../../../_lib/actions';
import type { Student } from '../../../../../src/types';

export default function StudentDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { session, role } = useSession();
  const { students, sync, loaded } = useStudents();
  const [editing, setEditing] = useState<Student | null>(null);
  const [resetFor, setResetFor] = useState<Student | null>(null);

  const id = typeof params.id === 'string' ? params.id : '';
  const student = students.find(entry => entry.id === id) || null;

  const actor: Actor = {
    uid: session?.uid || 'UNKNOWN-ADMIN',
    name: session?.displayName || session?.email || 'Admin'
  };

  const close = () => router.push('/students');

  return (
    <div className="space-y-3">
      <SyncBanner sync={sync} />

      {loaded && !student && (
        <div className="rounded-2xl border border-line bg-surface-raised p-6 text-center space-y-2">
          <p className="text-xs font-bold text-slate-800">مفيش طالب بالمعرّف ده في قاعدة البيانات.</p>
          <Button onClick={close}>رجوع لقائمة الطلاب</Button>
        </div>
      )}

      <StudentMonitoring
        students={students}
        isArabic
        canDelete={role === 'superadmin'}
        onSelectStudent={(next: Student) => router.push(`/students/${next.id}`)}
        onEditStudent={(next: Student) => setEditing(next)}
        onResetPassword={(next: Student) => setResetFor(next)}
        onDeleteStudent={async (target: Student) => {
          const result = await deleteStudent(target, actor);
          if (result.ok) {
            toast('الطالب اتحذف من قاعدة البيانات.');
            close();
          } else {
            toast(`ماقدرتش أحذف: ${result.error}`);
          }
        }}
        onToggleStudentAdmin={role === 'superadmin' ? async (target: Student) => {
          const result = await toggleStudentAdmin(target, actor);
          toast(result.ok ? (result.promoting ? 'الطالب بقى أدمن.' : 'صلاحية الأدمن اتشالت.') : `فشل: ${result.error}`);
        } : undefined}
      />

      {student && (
        <StudentProfileModal
          student={student}
          isOpen
          isArabic
          onClose={close}
          onEdit={(next: Student) => setEditing(next)}
          onLaunchSupportMode={(next: Student) => router.push(`/support/${next.id}`)}
          onRevokeDevice={async (studentId: string, deviceId: string) => {
            const target = students.find(entry => entry.id === studentId);
            if (!target) return;
            const result = await revokeDevice(target, deviceId, actor);
            toast(result.ok ? 'الجهاز اتفصل من الحساب.' : `فشل: ${result.error}`);
          }}
          onGeneratePasswordReset={(next: Student) => setResetFor(next)}
          onDeleteStudent={role === 'superadmin' ? async (target: Student) => {
            const result = await deleteStudent(target, actor);
            if (result.ok) {
              toast('الطالب اتحذف من قاعدة البيانات.');
              close();
            } else {
              toast(`ماقدرتش أحذف: ${result.error}`);
            }
          } : undefined}
          onToggleStudentAdmin={role === 'superadmin' ? async (target: Student) => {
            const result = await toggleStudentAdmin(target, actor);
            toast(result.ok ? (result.promoting ? 'الطالب بقى أدمن.' : 'صلاحية الأدمن اتشالت.') : `فشل: ${result.error}`);
          } : undefined}
        />
      )}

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
