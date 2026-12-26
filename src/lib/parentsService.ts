/**
 * دعوة ولي الأمر على Firebase — الإنشاء، والاستخدام، والإلغاء.
 * =============================================================
 * الطالب بيعمل الدعوة، وولي الأمر هو اللي بيفتح الحساب بكلمة مروره هو.
 *
 * ليه نسخة تطبيق تانية (secondary app)؟ عشان `createUserWithEmailAndPassword`
 * بيسجّل دخول المستخدم الجديد على الجلسة الحالية. هنا اللي بيفتح الحساب هو ولي
 * الأمر نفسه، بس لو استخدمنا الجلسة الرئيسية ووقع أي خطأ بعد كده، بنلاقي نفسنا
 * داخلين بحساب نصه اتعمل. النسخة المنفصلة بتخلي العملية معزولة ونقدر ننضّفها.
 *
 * كلمة مرور ولي الأمر عمرها ما بتتخزن عندنا: بتتبعت لـ Firebase Auth مرة
 * واحدة وخلاص، ومفيش أي حقل ليها في Firestore.
 */
import { initializeApp, deleteApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut as fbSignOut,
  getAuth,
  type Auth
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  writeBatch
} from 'firebase/firestore';
import { auth, db, firebaseConfig, COLLECTIONS } from './firebase';
import type { ParentAccount, ParentInvite } from '../types';
import {
  INVITE_DAYS,
  cleanPhone,
  firstParentError,
  formatInviteCode,
  inviteExpired,
  normalizeInviteCode,
  parentInviteFrom,
  randomInviteBody,
  type ParentDraft
} from './parentAccount';

const PROVISIONER = 'ssp-parent-provisioner';
const DAY_MS = 24 * 3600 * 1000;

const errCode = (error: unknown): string => (error as { code?: string })?.code || String(error);

/** ١٦ بايت من مولّد الأرقام العشوائية في المتصفح (CSPRNG) */
const randomBytes = (size: number): Uint8Array => {
  const bytes = new Uint8Array(size);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
};

export const newInviteCode = (): string => formatInviteCode(randomInviteBody(randomBytes));

const withProvisioner = async <T>(run: (provisionerAuth: Auth) => Promise<T>): Promise<T> => {
  const existing: FirebaseApp | undefined = getApps().find(a => a.name === PROVISIONER);
  const provisioner = existing || initializeApp(firebaseConfig, PROVISIONER);
  try {
    return await run(getAuth(provisioner));
  } finally {
    await fbSignOut(getAuth(provisioner)).catch(() => {});
    await deleteApp(provisioner).catch(() => {});
  }
};

/* ------------------------------------------------------------------ */
/*  الطالب: إنشاء الدعوة                                              */
/* ------------------------------------------------------------------ */

export interface InviteResult {
  ok: boolean;
  error?: string;
  code?: string;
}

/**
 * بتعمل دعوة جديدة وبتخزّنها على ملف الطالب في نفس العملية.
 * وأي دعوة قديمة على نفس الملف بتتعلّم «ملغاة» في نفس العملية — عشان
 * إعادة إصدار الكود (إيميل غلط أو كود ضاع) تلغي القديم فعلاً. قبل كده كان
 * الكود القديم بيفضل ساري، فكان ينفع يلاقي كودين شغالين لنفس الطالب.
 */
export const createParentInvite = async (
  studentId: string,
  draft: ParentDraft
): Promise<InviteResult> => {
  if (!studentId) return { ok: false, error: 'parent-not-elite' };
  const field = firstParentError(draft);
  if (field) return { ok: false, error: `field:${field}` };

  const code = newInviteCode();
  const studentInvite = parentInviteFrom(draft, code);
  const expiresAt = new Date(Date.now() + INVITE_DAYS * DAY_MS).toISOString();
  const studentUid = auth.currentUser?.uid || null;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, COLLECTIONS.parentInvites, code), {
      code,
      studentId,
      email: studentInvite.email,
      nameAr: studentInvite.nameAr,
      nameEn: studentInvite.nameEn,
      phone: studentInvite.phone,
      status: 'pending',
      createdByUid: studentUid,
      createdAt: serverTimestamp(),
      expiresAt
    });
    batch.set(doc(db, COLLECTIONS.students, studentId), { parentInvite: studentInvite }, { merge: true });
    // إلغاء الدعوة القديمة (إن وُجدت) في نفس العملية — «ملغي» مش «مستخدَم»,
    // عشان صاحبها يقدر يعمل كود جديد بدل ما يتقفل.
    const previousCode = await readPendingInviteCode(studentId, studentUid);
    if (previousCode && previousCode !== code) {
      batch.update(doc(db, COLLECTIONS.parentInvites, previousCode), { status: 'revoked' });
    }
    await batch.commit();
  } catch (error) {
    return { ok: false, error: errCode(error) };
  }

  return { ok: true, code };
};

/**
 * كود الدعوة الساري الحالي للطالب — بنقراه من **السيرفر** (مش من نسخة
 * الطالب المحلية) عشان نلغي بس كود لسه «مستني» فعلاً. لو الدعوة اتستخدمت
 * أو اتلغت قبل كده ما بنلمسهاش، عشان ما نكسرش عملية الإصدار.
 */
const readPendingInviteCode = async (
  studentId: string,
  studentUid: string | null
): Promise<string | null> => {
  try {
    const snap = await getDoc(doc(db, COLLECTIONS.students, studentId));
    if (!snap.exists()) return null;
    const invite = snap.data() as { parentInvite?: { code?: string } };
    const code = invite.parentInvite?.code;
    if (!code || typeof code !== 'string') return null;

    const inviteSnap = await getDoc(doc(db, COLLECTIONS.parentInvites, code));
    if (!inviteSnap.exists()) return null;
    const data = inviteSnap.data() as { status?: string; createdByUid?: string | null };
    if (data.status !== 'pending') return null;
    // بنلغي بس دعوة أنا صاحبها — غير كده الـbatch كله هيت رفض.
    if (!studentUid) return null;
    if (data.createdByUid && data.createdByUid !== studentUid) return null;
    return code;
  } catch {
    return null;
  }
};

/** إلغاء دعوة لسه ما اتستخدمتش (إيميل غلط، كود ضاع) */
export const revokeParentInvite = async (code: string, studentId: string): Promise<{ ok: boolean; error?: string }> => {
  try {
    const ref = doc(db, COLLECTIONS.parentInvites, code);
    const snap = await getDoc(ref);
    if (!snap.exists()) return { ok: false, error: 'invite-invalid' };
    const data = snap.data() as ParentInvite;
    if (data.studentId !== studentId) return { ok: false, error: 'permission-denied' };
    await setDoc(ref, { status: 'revoked' }, { merge: true });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errCode(error) };
  }
};

/** قراءة دعوة بالكود (قبل فتح الحساب — للتأكد إنها سارية) */
export const getParentInvite = async (rawCode: string): Promise<{ ok: boolean; invite?: ParentInvite; error?: string }> => {
  const code = normalizeInviteCode(rawCode);
  if (!code) return { ok: false, error: 'invite-invalid' };
  try {
    const snap = await getDoc(doc(db, COLLECTIONS.parentInvites, code));
    if (!snap.exists()) return { ok: false, error: 'invite-invalid' };
    const invite = { ...(snap.data() as ParentInvite), code };
    if (invite.status === 'redeemed') return { ok: false, error: 'invite-redeemed' };
    if (invite.status === 'revoked') return { ok: false, error: 'invite-revoked' };
    if (inviteExpired(invite.expiresAt)) return { ok: false, error: 'invite-expired' };
    return { ok: true, invite };
  } catch (error) {
    return { ok: false, error: errCode(error) };
  }
};

/* ------------------------------------------------------------------ */
/*  ولي الأمر: فتح الحساب                                             */
/* ------------------------------------------------------------------ */

export interface RedeemInput {
  code: string;
  password: string;
  nameAr: string;
  nameEn: string;
  phone: string;
}

/**
 * ولي الأمر بيستخدم الكود وبيختار كلمة مروره بنفسه.
 * الترتيب: التأكد من الكود ← حساب Auth (بإيميل الدعوة بالظبط) ← ربط الحساب
 * بالطالب في عملية واحدة (الدعوة بتتعلّم redeemed + مستند parents/{uid}).
 */
export const redeemParentInvite = async (input: RedeemInput): Promise<{ ok: boolean; error?: string; uid?: string }> => {
  const found = await getParentInvite(input.code);
  if (!found.ok || !found.invite) return { ok: false, error: found.error || 'invite-invalid' };
  const invite = found.invite;
  const code = invite.code;

  const email = invite.email.trim().toLowerCase();
  const currentUser = auth.currentUser;
  const currentEmail = (currentUser?.email || '').trim().toLowerCase();

  // حد داخل بحساب تاني (طالب على جهازه، أو ولي أمر تاني): منعملش الحساب أصلاً
  // ومنلمسش جلسته — الخروج قراره هو، والرسالة بتقوله يعمل إيه.
  if (currentUser && currentEmail !== email) {
    return { ok: false, error: 'parent-session-active' };
  }

  // نفس الحساب داخل بالفعل (محاولة سابقة وقفت بعد إنشاء الحساب): منعيدش إنشاءه
  let uid: string | null = currentUser ? currentUser.uid : null;
  let created = false;

  if (!uid) {
    try {
      uid = await withProvisioner(async provisionerAuth => {
        const credential = await createUserWithEmailAndPassword(provisionerAuth, email, input.password);
        // تأكيد الإيميل من Firebase نفسه — مش محتاج أي خدمة بريد عندنا.
        // الوصول بيتطلب تأكيد، فاللي معاه الكود بس مش كفاية لو مش صاحب الإيميل.
        await sendEmailVerification(credential.user).catch(() => {});
        return credential.user.uid;
      });
      created = true;
    } catch (error) {
      const code2 = errCode(error);
      if (code2 === 'auth/email-already-in-use') return { ok: false, error: 'parent-email-taken' };
      return { ok: false, error: code2 };
    }

    if (!uid) return { ok: false, error: 'parent-email-taken' };

    // القواعد بتسمح لصاحب المستند نفسه بس بقراءة وكتابة `parents/{uid}`، والمعاملة
    // بتشتغل بجلسة المتصفح الحالية. قبل كده كنا بنعمل الحساب على نسخة منفصلة
    // وبنكتب المعاملة بجلسة الزائر، فـ`tx.get(parentRef)` بترجع permission-denied
    // والدعوة بتفضل معلّقة من غير أي سبب ظاهر. الحل: نفتح جلسة ولي الأمر هنا.
    try {
      await signInWithEmailAndPassword(auth, email, input.password);
    } catch (error) {
      // الحساب اتعمل بس الجلسة مشتغلتش: بنشيله عشان المحاولة الجاية تبقى نضيفة
      if (created) await discardProvisionedAccount(email, input.password);
      return { ok: false, error: 'parent-signin-failed' };
    }
  }

  try {
    await runTransaction(db, async tx => {
      const inviteRef = doc(db, COLLECTIONS.parentInvites, code);
      const fresh = await tx.get(inviteRef);
      if (!fresh.exists()) throw new Error('invite-invalid');
      const data = fresh.data() as ParentInvite;
      if (data.status !== 'pending') throw new Error(`invite-${data.status}`);
      // إعادة فحص الانتهاء جوّه المعاملة: الفحص الأول كان برّه المعاملة
      // (getParentInvite)، فكان ممكن الكود يخلص بين الفحصين.
      if (inviteExpired(data.expiresAt)) throw new Error('invite-expired');

      const parentRef = doc(db, COLLECTIONS.parents, uid!);
      const existing = await tx.get(parentRef);
      const existingData = existing.exists() ? (existing.data() as ParentAccount) : null;
      const studentIds = existingData
        ? Array.from(new Set([...(existingData.studentIds || []), data.studentId]))
        : [data.studentId];
      // مالك الحساب (صاحب أول دعوة) ما بيتغيّرش لما حد تاني يتربط بالحساب
      // نفسه (أخ/أخت) — القواعد بتقفل `createdByUid` فماينفعش يتغيّر.
      const ownerUid = existingData?.createdByUid || data.createdByUid;

      tx.set(parentRef, {
        uid,
        email,
        nameAr: (input.nameAr || data.nameAr).trim(),
        nameEn: (input.nameEn || data.nameEn).trim(),
        phone: cleanPhone(input.phone || data.phone),
        studentIds,
        createdByUid: ownerUid,
        inviteCode: code,
        status: 'active',
        ...(existingData ? {} : { createdAt: serverTimestamp() })
      }, { merge: true });

      tx.set(inviteRef, {
        status: 'redeemed',
        redeemedByUid: uid,
        redeemedAt: new Date().toISOString()
      }, { merge: true });
    });
  } catch (error) {
    const message = (error as Error)?.message || errCode(error);
    if (created) {
      await discardProvisionedAccount(email, input.password);
      // الحساب اتشال، فالجلسة اللي فتحناها فوق بقت لحساب مش موجود
      await fbSignOut(auth).catch(() => {});
    }
    return { ok: false, error: message };
  }

  return { ok: true, uid };
};

/** مسح حساب لسه اتعمل وربطه فشل — عشان إعادة المحاولة تشتغل */
const discardProvisionedAccount = async (email: string, password: string): Promise<void> => {
  await withProvisioner(async provisionerAuth => {
    try {
      const credential = await signInWithEmailAndPassword(provisionerAuth, email, password);
      await credential.user.delete();
    } catch {
      /* الحساب اليتيم بيتشال من Console لو لزم */
    }
  }).catch(() => {});
};

/* ------------------------------------------------------------------ */
/*  القراءة                                                           */
/* ------------------------------------------------------------------ */

export const getParentAccount = async (uid: string): Promise<ParentAccount | null> => {
  try {
    const snap = await getDoc(doc(db, COLLECTIONS.parents, uid));
    return snap.exists() ? ({ ...(snap.data() as ParentAccount), uid }) : null;
  } catch {
    return null;
  }
};

export const subscribeParentAccount = (
  uid: string,
  onData: (parent: ParentAccount | null) => void,
  onError?: (error: unknown) => void
): (() => void) =>
  onSnapshot(
    doc(db, COLLECTIONS.parents, uid),
    snapshot => {
      onData(snapshot.exists() ? ({ ...(snapshot.data() as ParentAccount), uid }) : null);
    },
    error => onError?.(error)
  );

/** الطالب بيلغي وصول ولي الأمر (إيميل غلط، أو حد استخدم الكود بالغلط) */
export const revokeParentAccess = async (
  parentUid: string,
  studentId: string
): Promise<{ ok: boolean; error?: string }> => {
  try {
    const ref = doc(db, COLLECTIONS.parents, parentUid);
    const snap = await getDoc(ref);
    if (!snap.exists()) return { ok: false, error: 'invite-invalid' };
    const data = snap.data() as ParentAccount;
    if (data.createdByUid !== studentId) return { ok: false, error: 'permission-denied' };
    await setDoc(ref, { status: 'revoked' }, { merge: true });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errCode(error) };
  }
};

/** حالة الدعوة كما هي في السيرفر — الطالب بيستخدمها يعرف ولي أمره فتح حسابه ولا لسه */
export const watchInvite = (
  code: string,
  onData: (invite: ParentInvite | null) => void
): (() => void) =>
  onSnapshot(
    doc(db, COLLECTIONS.parentInvites, code),
    snapshot => onData(snapshot.exists() ? ({ ...(snapshot.data() as ParentInvite), code }) : null),
    () => onData(null)
  );
