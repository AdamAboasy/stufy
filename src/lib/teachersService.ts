/**
 * ملفات المدرسين.
 *
 * المدرس مش في `staff` عن قصد: `staff` للأدوار الإدارية بس، والمدرس مالوش
 * أي وصول لشاشات الإدارة. ملفه في `teachers/{uid}` وبيقرا منه شاشته هو،
 * والقواعد بتقرا منه المواد المسموحة له.
 */
import { collection, doc, getDoc, getDocs, limit, query, setDoc, updateDoc } from 'firebase/firestore';
import { db } from './firebase';
import { TEACHERS } from './teacherInvites';

/**
 * `pending`: سجّل من لينك الدعوة ومستني موافقة الإدارة (مش بيدخل حاجة).
 * `active`: متقبل. `stopped`: الإدارة وقفته. `rejected`: الإدارة رفضت طلبه.
 */
export type TeacherStatus = 'pending' | 'active' | 'stopped' | 'rejected';

export interface TeacherProfile {
  uid: string;
  email: string;
  name: string;
  subjects: string[];
  /** المراحل اللي بيدرّسها. الفاضي معناه كل المراحل (للمدرسين القدام) */
  stages?: string[];
  status: TeacherStatus;
  inviteToken?: string;
  createdAt: string;
  updatedAt: string;
}

export const getTeacherProfile = async (uid: string): Promise<TeacherProfile | null> => {
  try {
    const snap = await getDoc(doc(db, TEACHERS, uid));
    if (!snap.exists()) return null;
    return { ...(snap.data() as TeacherProfile), uid: snap.id };
  } catch {
    return null;
  }
};

export const listTeachers = async (): Promise<TeacherProfile[]> => {
  try {
    const snap = await getDocs(query(collection(db, TEACHERS), limit(200)));
    return snap.docs
      .map(entry => ({ ...(entry.data() as TeacherProfile), uid: entry.id }))
      .sort((a, b) => a.email.localeCompare(b.email));
  } catch {
    return [];
  }
};

export const setTeacherStatus = async (uid: string, status: TeacherStatus): Promise<boolean> => {
  try {
    await updateDoc(doc(db, TEACHERS, uid), { status, updatedAt: new Date().toISOString() });
    return true;
  } catch {
    return false;
  }
};

/** المادة والمراحل مع بعض: التعديل من لوحة الإدارة بيغيّر الاتنين في كتابة واحدة */
export const setTeacherScope = async (
  uid: string,
  subjects: string[],
  stages: string[]
): Promise<boolean> => {
  const cleanSubjects = subjects.map(subject => subject.trim()).filter(Boolean).slice(0, 6);
  const cleanStages = stages.map(stage => stage.trim()).filter(Boolean).slice(0, 6);
  if (cleanSubjects.length === 0 || cleanStages.length === 0) return false;
  try {
    await updateDoc(doc(db, TEACHERS, uid), {
      subjects: cleanSubjects,
      stages: cleanStages,
      updatedAt: new Date().toISOString()
    });
    return true;
  } catch {
    return false;
  }
};

export const setTeacherSubjects = async (uid: string, subjects: string[]): Promise<boolean> => {
  const clean = subjects.map(subject => subject.trim()).filter(Boolean).slice(0, 6);
  if (clean.length === 0) return false;
  try {
    await updateDoc(doc(db, TEACHERS, uid), { subjects: clean, updatedAt: new Date().toISOString() });
    return true;
  } catch {
    return false;
  }
};

/** أول مرة المدرس بيفتح شاشته: بيكتب اسمه لو مش موجود */
export const renameTeacher = async (uid: string, name: string): Promise<boolean> => {
  try {
    await setDoc(doc(db, TEACHERS, uid), { name, updatedAt: new Date().toISOString() }, { merge: true });
    return true;
  } catch {
    return false;
  }
};
