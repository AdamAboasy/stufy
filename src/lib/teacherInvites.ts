/**
 * دعوات المدرسين.
 *
 * نفس مبدأ دعوة الإدارة العليا: الدعوة مستند في `teacherInvites/{token}`،
 * والتوكن نفسه هو اللي في اللينك، فاللي معاه اللينك بس هو اللي يقدر يستخدمها.
 * المدرس بيعمل حسابه بنفسه، وفي نفس العملية بيكتب ملفه في `teachers/{uid}`
 * ويعلّم الدعوة إنها اتستخدمت. القواعد بتتحقق من الاتنين مع بعض.
 *
 * إنشاء الدعوة للسوبر أدمن بس، فمحدش غير آدم يقدر يدخّل مدرس.
 */
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  updateDoc,
  writeBatch
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { isValidEmail } from './contact.ts';

export const TEACHER_INVITES = 'teacherInvites';
export const TEACHERS = 'teachers';
export const TEACHER_INVITE_PARAM = 'teacherInvite';

export type TeacherInviteStatus = 'pending' | 'redeemed' | 'revoked';

export interface TeacherInvite {
  token: string;
  email: string;
  status: TeacherInviteStatus;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  expiresAt: string;
  redeemedBy?: string;
  redeemedAt?: string;
}

const INVITE_DAYS = 7;

/** توكن عشوائي آمن (32 حرف hex) — هو نفسه مستند الدعوة */
const makeToken = (): string => {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
};

export const buildTeacherInviteLink = (token: string): string =>
  `${window.location.origin}/?${TEACHER_INVITE_PARAM}=${token}`;

/** توكن دعوة المدرس من اللينك اللي اتفتح، لو فيه */
export const getTeacherInviteTokenFromUrl = (): string | null => {
  try {
    const token = new URLSearchParams(window.location.search).get(TEACHER_INVITE_PARAM);
    return token && /^[a-f0-9]{32}$/.test(token) ? token : null;
  } catch {
    return null;
  }
};

export const createTeacherInvite = async (
  email: string,
  createdBy: string,
  createdByName: string
): Promise<{ ok: boolean; token?: string; error?: string }> => {
  const clean = email.trim().toLowerCase();
  if (!isValidEmail(clean)) return { ok: false, error: 'invalid-email' };
  const token = makeToken();
  const now = new Date();
  const expires = new Date(now.getTime() + INVITE_DAYS * 24 * 60 * 60 * 1000);
  try {
    await setDoc(doc(db, TEACHER_INVITES, token), {
      email: clean,
      status: 'pending',
      createdBy,
      createdByName,
      createdAt: now.toISOString(),
      expiresAt: expires.toISOString()
    });
    return { ok: true, token };
  } catch {
    return { ok: false, error: 'failed' };
  }
};

export const listTeacherInvites = async (): Promise<TeacherInvite[]> => {
  try {
    const snap = await getDocs(
      query(collection(db, TEACHER_INVITES), orderBy('createdAt', 'desc'), limit(50))
    );
    return snap.docs.map(d => ({ token: d.id, ...(d.data() as Omit<TeacherInvite, 'token'>) }));
  } catch {
    return [];
  }
};

export const revokeTeacherInvite = async (token: string): Promise<boolean> => {
  try {
    await updateDoc(doc(db, TEACHER_INVITES, token), { status: 'revoked' });
    return true;
  } catch {
    return false;
  }
};

export const getTeacherInvite = async (token: string): Promise<TeacherInvite | null> => {
  try {
    const snap = await getDoc(doc(db, TEACHER_INVITES, token));
    if (!snap.exists()) return null;
    return { token: snap.id, ...(snap.data() as Omit<TeacherInvite, 'token'>) };
  } catch {
    return null;
  }
};

/**
 * استخدام الدعوة: ملف المدرس + تعليم الدعوة، في نفس الـbatch، عشان القواعد
 * تشوف الاتنين مع بعض أو ترفض الاتنين.
 */
export const redeemTeacherInvite = async (
  token: string,
  subjects: string[],
  stages: string[],
  name: string
): Promise<{ ok: boolean; error?: string }> => {
  const user = auth.currentUser;
  if (!user || !user.email) return { ok: false, error: 'not-signed-in' };
  const cleanSubjects = subjects.map(subject => subject.trim()).filter(Boolean).slice(0, 6);
  const cleanStages = stages.map(stage => stage.trim()).filter(Boolean).slice(0, 6);
  if (cleanSubjects.length === 0) return { ok: false, error: 'no-subjects' };
  if (cleanStages.length === 0) return { ok: false, error: 'no-stages' };
  const email = user.email.toLowerCase();
  const now = new Date().toISOString();
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, TEACHERS, user.uid), {
      uid: user.uid,
      email,
      name: name.trim() || email,
      subjects: cleanSubjects,
      stages: cleanStages,
      status: 'active',
      inviteToken: token,
      createdAt: now,
      updatedAt: now
    });
    batch.update(doc(db, TEACHER_INVITES, token), {
      status: 'redeemed',
      redeemedBy: user.uid,
      redeemedAt: now
    });
    await batch.commit();
    return { ok: true };
  } catch {
    return { ok: false, error: 'rejected' };
  }
};
