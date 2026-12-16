/**
 * دعوات الإدارة العليا
 * - الدعوة مستند في `adminInvites/{token}`، والتوكن نفسه هو اللي في اللينك،
 *   عشان اللي معاه اللينك بس هو اللي يقدر يستخدمها (مش مجرد معرفة الإيميل).
 * - المدعو بيعمل حسابه بنفسه، وفي نفس العملية بيكتب ملفه في `staff/{uid}`
 *   بدور SUPER_ADMIN ويعلّم الدعوة إنها اتستخدمت. قواعد الأمان هي اللي
 *   بتضمن الاتنين مع بعض (get + getAfter)، فمفيش حاجة بتعدي من غير دعوة سارية.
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

export const ADMIN_INVITES = 'adminInvites';
export const ADMIN_INVITE_PARAM = 'adminInvite';

export type AdminInviteStatus = 'pending' | 'redeemed' | 'revoked';

export interface AdminInvite {
  token: string;
  email: string;
  role: 'SUPER_ADMIN';
  status: AdminInviteStatus;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  expiresAt: string;
  redeemedBy?: string;
  redeemedAt?: string;
}

/** توكن عشوائي آمن (32 حرف hex) — هو نفسه مستند الدعوة */
const makeToken = (): string => {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
};

const inviteDoc = (token: string) => doc(db, ADMIN_INVITES, token);

/**
 * اللينك اللي الأدمن بيبعته للمدعو.
 * مسار ثابت `/invite` عشان نفس اللينك يشتغل في التطبيقين: نسخة Vite بتعمل
 * rewrite لكل المسارات على index.html، ونسخة Next عندها `app/invite/page.tsx`.
 */
export const buildInviteLink = (token: string): string =>
  `${window.location.origin}/invite?${ADMIN_INVITE_PARAM}=${token}`;

/** توكن الدعوة من اللينك اللي اتفتح، لو فيه */
export const getInviteTokenFromUrl = (): string | null => {
  try {
    const token = new URLSearchParams(window.location.search).get(ADMIN_INVITE_PARAM);
    return token && /^[a-f0-9]{32}$/.test(token) ? token : null;
  } catch {
    return null;
  }
};

const INVITE_DAYS = 7;

export const createAdminInvite = async (
  email: string,
  createdBy: string,
  createdByName: string
): Promise<{ ok: boolean; token?: string; error?: string }> => {
  const clean = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return { ok: false, error: 'invalid-email' };
  const token = makeToken();
  const now = new Date();
  const expires = new Date(now.getTime() + INVITE_DAYS * 24 * 60 * 60 * 1000);
  try {
    await setDoc(inviteDoc(token), {
      email: clean,
      role: 'SUPER_ADMIN',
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

export const listAdminInvites = async (): Promise<AdminInvite[]> => {
  try {
    const snap = await getDocs(
      query(collection(db, ADMIN_INVITES), orderBy('createdAt', 'desc'), limit(50))
    );
    return snap.docs.map(d => ({ token: d.id, ...(d.data() as Omit<AdminInvite, 'token'>) }));
  } catch {
    return [];
  }
};

export const revokeAdminInvite = async (token: string): Promise<boolean> => {
  try {
    await updateDoc(inviteDoc(token), { status: 'revoked' });
    return true;
  } catch {
    return false;
  }
};

/** المدعو بيدور على دعوته بالتوكن بعد ما سجّل دخوله */
export const getAdminInvite = async (token: string): Promise<AdminInvite | null> => {
  try {
    const snap = await getDoc(inviteDoc(token));
    if (!snap.exists()) return null;
    return { token: snap.id, ...(snap.data() as Omit<AdminInvite, 'token'>) };
  } catch {
    return null;
  }
};

/**
 * استخدام الدعوة: ملف الموظف + تعليم الدعوة، في نفس الـbatch،
 * عشان قواعد الأمان تشوف الاتنين مع بعض أو ترفض الاتنين.
 */
export const redeemAdminInvite = async (token: string): Promise<{ ok: boolean; error?: string }> => {
  const user = auth.currentUser;
  if (!user || !user.email) return { ok: false, error: 'not-signed-in' };
  const email = user.email.toLowerCase();
  const now = new Date().toISOString();
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'staff', user.uid), {
      uid: user.uid,
      email,
      role: 'SUPER_ADMIN',
      inviteToken: token,
      updatedAt: now
    });
    batch.update(inviteDoc(token), { status: 'redeemed', redeemedBy: user.uid, redeemedAt: now });
    await batch.commit();
    return { ok: true };
  } catch {
    return { ok: false, error: 'rejected' };
  }
};
