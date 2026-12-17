'use client';

/**
 * عمليات الأدمن: نفس الخدمات اللي التطبيق الحالي بيستخدمها، وكل عملية
 * بتتسجل في سجل التدقيق بنفس الشكل. الحالة بتتحدث لوحدها من الاشتراك اللحظي.
 */
import { pushAuditLog } from '../../../src/lib/auditService';
import { forgetLocalStudent, removeStudent, upsertStudent, verifyDeleted } from '../../../src/lib/studentsService';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { COLLECTIONS, db } from '../../../src/lib/firebase';
import { revokeActivationCode, saveActivationCode } from '../../../src/lib/activationService';
import type { AuditLog, GeneratedActivationCode, Student } from '../../../src/types';

export interface Actor {
  uid: string;
  name: string;
}

type AuditEntry = Omit<AuditLog, 'id' | 'timestamp' | 'adminId' | 'adminName' | 'actionSource'>;

const newId = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

export const audit = (actor: Actor, entry: AuditEntry): AuditLog => {
  const log: AuditLog = {
    ...entry,
    id: newId('log'),
    adminId: actor.uid,
    adminName: actor.name,
    actionSource: 'ADMIN',
    timestamp: new Date().toISOString()
  };
  void pushAuditLog(log);
  return log;
};

export const deleteStudent = async (student: Student, actor: Actor): Promise<{ ok: boolean; error?: string }> => {
  const removed = await removeStudent(student);
  if (!removed.ok) return { ok: false, error: removed.error };

  const gone = await verifyDeleted(student.id);
  if (!gone) return { ok: false, error: 'السيرفر لسه بيرجّع الطالب بعد الحذف، راجع قواعد Firestore.' };

  forgetLocalStudent(student.id);
  audit(actor, {
    targetStudentId: student.studentId,
    studentName: student.fullName,
    changedField: 'accountDeletion',
    oldValue: `${student.fullNameAr || student.fullName} (${student.email})`,
    newValue: 'Account permanently deleted',
    reason: 'Super Admin deleted the student account from the monitoring dashboard'
  });
  return { ok: true };
};

export const toggleStudentAdmin = async (
  student: Student,
  actor: Actor
): Promise<{ ok: boolean; promoting: boolean; roleSynced: boolean; error?: string }> => {
  const promoting = !student.isAdmin;
  if (student.ownerUid && student.ownerUid !== student.id) {
    return { ok: false, promoting, roleSynced: false, error: 'student-account-not-linked' };
  }
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, COLLECTIONS.staff, student.id), {
      uid: student.id, email: student.email.toLowerCase(), studentId: student.id,
      role: promoting ? 'STUDENT_ADMIN' : 'STUDENT', updatedAt: serverTimestamp()
    }, { merge: true });
    batch.update(doc(db, COLLECTIONS.students, student.id), { isAdmin: promoting, updatedAt: serverTimestamp() });
    await batch.commit();
  } catch (error) {
    return { ok: false, promoting, roleSynced: false, error: (error as { code?: string })?.code || 'role-change-failed' };
  }

  audit(actor, {
    targetStudentId: student.studentId,
    studentName: student.fullName,
    changedField: 'role',
    oldValue: student.isAdmin ? 'STUDENT_ADMIN' : 'STUDENT',
    newValue: promoting ? 'STUDENT_ADMIN' : 'STUDENT',
    reason: promoting
      ? 'Super Admin granted admin panel access to this student'
      : 'Super Admin removed admin panel access from this student'
  });
  return { ok: true, promoting, roleSynced: true };
};

export const saveStudentEdits = async (
  updated: Student,
  generatedLogs: Omit<AuditLog, 'id' | 'timestamp'>[],
  actor: Actor
): Promise<{ ok: boolean; error?: string }> => {
  const saved = await upsertStudent(updated);
  if (!saved.ok) return { ok: false, error: saved.error };

  generatedLogs.forEach(entry => {
    const log: AuditLog = { ...entry, id: newId('log'), adminId: actor.uid, adminName: actor.name, timestamp: new Date().toISOString() };
    void pushAuditLog(log);
  });
  return { ok: true };
};

export const revokeDevice = async (student: Student, deviceId: string, actor: Actor): Promise<{ ok: boolean; error?: string }> => {
  const device = student.registeredDevices.find(d => d.id === deviceId);
  const updated: Student = {
    ...student,
    registeredDevices: student.registeredDevices.filter(d => d.id !== deviceId)
  };
  const saved = await upsertStudent(updated);
  if (!saved.ok) return { ok: false, error: saved.error };

  audit(actor, {
    targetStudentId: student.studentId,
    studentName: student.fullName,
    changedField: 'registeredDevices (Revocation)',
    oldValue: `${device?.deviceName || 'Device'} (Linked)`,
    newValue: 'Device Revoked & Session Terminated',
    reason: 'Admin revoked unauthorized/inactive device session to enforce device concurrency limit'
  });
  return { ok: true };
};

export const generateCode = async (
  code: GeneratedActivationCode,
  actor: Actor
): Promise<{ ok: boolean; error?: string }> => {
  const saved = await saveActivationCode(code);
  if (!saved.ok) return { ok: false, error: saved.error };

  audit(actor, {
    targetStudentId: code.assignedStudentId || 'GENERAL-VOUCHER',
    studentName: code.assignedStudentName || 'Unassigned Voucher',
    changedField: 'activationCodeGenerated',
    oldValue: 'None',
    newValue: `Generated Code: ${code.code} (${code.plan} - ${code.durationMonths} Mo)`,
    reason: code.notes || 'Super Admin generated new activation voucher code'
  });
  return { ok: true };
};

export const revokeCode = async (code: string, actor: Actor, studentName?: string): Promise<{ ok: boolean; error?: string }> => {
  const result = await revokeActivationCode(code);
  if (!result.ok) return { ok: false, error: result.error };

  audit(actor, {
    targetStudentId: studentName || 'GENERAL-VOUCHER',
    studentName: studentName || 'Unassigned Voucher',
    changedField: 'activationCodeRevoked',
    oldValue: `Code ${code} active`,
    newValue: 'Revoked',
    reason: 'Admin revoked an activation code'
  });
  return { ok: true };
};

export const logPasswordReset = (studentId: string, studentName: string, actor: Actor): void => {
  audit(actor, {
    targetStudentId: studentId,
    studentName,
    changedField: 'passwordReset',
    oldValue: 'Unknown password',
    newValue: 'Reset email sent by Firebase',
    reason: 'Admin triggered a password reset link to the student email'
  });
};
