/**
 * المصادقة الحقيقية على Firebase Auth
 * =====================================
 * - كلمة السر مش موجودة في الكود نهائياً (بتتخزن مشفّرة في Firebase).
 * - الأدوار بتتقرأ من مستند الموظف `staff/{uid}`: SUPER_ADMIN / STUDENT_ADMIN / STUDENT.
 * - أول SUPER_ADMIN بيتعمل يدوياً من Firebase Console (FIREBASE_SETUP.md) —
 *   قواعد الأمان بترفض إنشاء أي أدمن من المتصفح.
 * - الطلبة كمان عندهم حساب Firebase Auth حقيقي (إيميل + كلمة سر).
 *
 * All authentication is real Firebase Auth. Roles live in `staff/{uid}`.
 * Passwords never exist in the client bundle.
 */
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut as fbSignOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  updateProfile,
  type User as FirebaseUser
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp
} from 'firebase/firestore';
import { auth, db, COLLECTIONS } from './firebase';
import { getParentAccount } from './parentsService';
import { getTeacherProfile } from './teachersService';
import { UserRole } from '../types';

export interface AppSession {
  uid: string;
  email: string;
  role: UserRole;
  displayName?: string;
  /** معرّف طالب لو الدور طالب/أدمن طالب */
  studentId?: string;
  /** الإيميل متأكد منه Firebase — شرط لوصول ولي الأمر (وقواعد Firestore بتتحقق منه كمان) */
  emailVerified?: boolean;
}

const ADMIN_ROLES: UserRole[] = ['SUPER_ADMIN', 'STUDENT_ADMIN'];

export const isAdminRole = (role?: UserRole | null): boolean =>
  !!role && ADMIN_ROLES.includes(role);

/** رسائل الأخطاء ثنائية اللغة (بتظهر للمستخدم زي ما هي) */
export const mapAuthError = (code: string, isArabic: boolean): string => {
  const ar: Record<string, string> = {
    'auth/invalid-credential': 'البريد أو كلمة المرور غير صحيحة.',
    'auth/wrong-password': 'كلمة المرور غير صحيحة.',
    'auth/user-not-found': 'لا يوجد حساب بهذا البريد.',
    'auth/email-already-in-use': 'هذا البريد مسجّل بالفعل، جرّب تسجيل الدخول.',
    'auth/weak-password': 'كلمة المرور ضعيفة (٦ أحرف على الأقل).',
    'auth/invalid-email': 'صيغة البريد الإلكتروني غير صحيحة.',
    'auth/too-many-requests': 'محاولات كثيرة، جرّب بعد شوية.',
    'auth/network-request-failed': 'مشكلة في الشبكة.',
    'auth/operation-not-allowed':
      'تسجيل الدخول بالإيميل/الباسورد غير مُفعّل في Firebase Auth (فعّله من Console → Authentication → Sign-in method).',
    'auth/admin-restricted-operation': 'العملية مقفولة من إعدادات Firebase.',
    'auth/requires-recent-login': 'سجّل الخروج والدخول تاني لإتمام العملية.',
    'permission-denied':
      'القواعد منعت العملية (permission-denied). راجع قواعد Firestore في Console.'
  };
  const en: Record<string, string> = {
    'auth/invalid-credential': 'Wrong email or password.',
    'auth/wrong-password': 'Wrong password.',
    'auth/user-not-found': 'No account found for this email.',
    'auth/email-already-in-use': 'This email is already registered — try signing in.',
    'auth/weak-password': 'Password is too weak (6+ characters).',
    'auth/invalid-email': 'Invalid email address.',
    'auth/too-many-requests': 'Too many attempts — try again shortly.',
    'auth/network-request-failed': 'Network error.',
    'auth/operation-not-allowed':
      'Email/password sign-in is disabled in Firebase Auth (enable it in Console → Authentication → Sign-in method).',
    'auth/requires-recent-login': 'Sign out and in again to finish this action.',
    'permission-denied': 'Blocked by security rules (permission-denied). Check your Firestore rules.'
  };
  const table = isArabic ? ar : en;
  return table[code] || code;
};

const errCode = (error: unknown) => (error as { code?: string })?.code || String(error);

/* ------------------------------------------------------------------ */
/*  Staff roles                                                       */
/* ------------------------------------------------------------------ */

/**
 * قراءة دور المستخدم. الخطأ المؤقت (شبكة/توكن لسه ما جهزش) بيتحاول تاني ثم
 * بيترمي — مش بيتحوّل لـ «طالب» بصمت (ده كان بيطرد الأدمن للصفحة الأولى).
 * مستند مش موجود ⇒ null.
 */
export const getStaffRole = async (
  uid: string
): Promise<{ role: UserRole; studentId?: string } | null> => {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const snap = await getDoc(doc(db, COLLECTIONS.staff, uid));
      if (!snap.exists()) return null;
      const data = snap.data() as { role?: UserRole; studentId?: string };
      if (!data.role) return null;
      return { role: data.role, studentId: data.studentId };
    } catch (error) {
      lastError = error;
      await new Promise(resolve => setTimeout(resolve, 400 * (attempt + 1)));
    }
  }
  throw lastError;
};

const saveStaffRole = async (
  uid: string,
  email: string,
  role: UserRole,
  studentId?: string
): Promise<void> => {
  await setDoc(
    doc(db, COLLECTIONS.staff, uid),
    {
      uid,
      email: email.toLowerCase(),
      role,
      studentId: studentId || null,
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );
};

export const setStaffRole = async (
  uid: string,
  email: string,
  role: UserRole,
  studentId?: string
): Promise<boolean> => {
  try {
    await saveStaffRole(uid, email, role, studentId);
    return true;
  } catch {
    return false;
  }
};

/* ------------------------------------------------------------------ */
/*  Session                                                           */
/* ------------------------------------------------------------------ */

const resolveSession = async (user: FirebaseUser): Promise<AppSession> => {
  const staff = await getStaffRole(user.uid);
  const email = (user.email || '').toLowerCase();
  if (staff?.role) {
    return {
      uid: user.uid,
      email,
      role: staff.role,
      displayName: user.displayName || undefined,
      studentId: staff.studentId,
      emailVerified: user.emailVerified
    };
  }

  // مفيش دور في `staff` ⇒ يمكن يكون ولي أمر. حساب ولي الأمر مش في `staff`
  // خالص عن قصد: ماينفعش يظهر في قوايم الإدارة ولا في صلاحياتها.
  const parent = await getParentAccount(user.uid);
  const parentStudentId = parent?.studentIds?.[0];
  if (parentStudentId) {
    return {
      uid: user.uid,
      email,
      role: 'PARENT',
      displayName: parent.nameAr || parent.nameEn || user.displayName || undefined,
      studentId: parentStudentId,
      emailVerified: user.emailVerified
    };
  }

  // مدرس: ملفه في `teachers` مش في `staff`، عشان ما ياخدش أي صلاحية إدارية.
  const teacher = await getTeacherProfile(user.uid);
  if (teacher) {
    return {
      uid: user.uid,
      email,
      role: 'TEACHER',
      displayName: teacher.name || user.displayName || undefined,
      emailVerified: user.emailVerified
    };
  }

  return {
    uid: user.uid,
    email,
    // مفيش دور مسجّل ⇒ أقل صلاحية ممكنة (طالب)، مش أدمن
    role: 'STUDENT',
    displayName: user.displayName || undefined,
    emailVerified: user.emailVerified
  };
};

/** مهلة لقراءة الجلسة الواحدة — من غيرها getDoc بيعتّر على النت المقطوع */
const SESSION_ATTEMPT_MS = 4_000;
const SESSION_RETRIES = 2;

const withTimeout = <T,>(promise: Promise<T>, ms: number): Promise<T> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('session-timeout')), ms);
    promise.then(
      value => {
        clearTimeout(timer);
        resolve(value);
      },
      error => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });

/** قراءة الدور مع مهلة وإعادة محاولة — الريفريش المتقطع بيقطع تجديد التوكن */
const resolveWithRetry = async (user: FirebaseUser): Promise<AppSession | null> => {
  for (let attempt = 0; attempt < SESSION_RETRIES; attempt++) {
    try {
      return await withTimeout(resolveSession(user), SESSION_ATTEMPT_MS);
    } catch (error) {
      console.warn('[auth] session resolve attempt failed', error);
      if (attempt < SESSION_RETRIES - 1) await new Promise(resolve => setTimeout(resolve, 1_000));
    }
  }
  return null;
};

export const watchSession = (
  onSession: (session: AppSession | null) => void
): (() => void) => {
  let last: AppSession | null = null;

  // لو كل المحاولات فشلت، بنرجّع حالة مؤقتة + نعيد المحاولة بعد شوية:
  // من غير الإعادة كان المستخدم — وهو مسجّل دخوله — بيفضل واقف على صفحة
  // الدخول («طالب من غير ملف») لحد ما يدخل بنفسه. الإعادة بتصلح لوحدها.
  const scheduleSelfHeal = (user: FirebaseUser): void => {
    for (const delay of [4_000, 12_000, 25_000]) {
      setTimeout(() => {
        if (auth.currentUser?.uid !== user.uid) return;
        void resolveWithRetry(user).then(recovered => {
          if (recovered && auth.currentUser?.uid === user.uid) {
            last = recovered;
            onSession(recovered);
          }
        });
      }, delay);
    }
  };

  return onAuthStateChanged(auth, async user => {
    if (!user) {
      last = null;
      onSession(null);
      return;
    }
    const resolved = await resolveWithRetry(user);
    if (resolved) {
      last = resolved;
      onSession(resolved);
      return;
    }
    // فشل القراءة ≠ «مش أدمن»: لو عندنا جلسة سابقة لنفس المستخدم نسيبها
    if (last && last.uid === user.uid) {
      onSession(last);
      return;
    }
    console.warn('[auth] could not read role — temporary student view until retry');
    onSession({ uid: user.uid, email: (user.email || '').toLowerCase(), role: 'STUDENT' });
    scheduleSelfHeal(user);
  });
};

export const getCurrentAuthUser = (): FirebaseUser | null => auth.currentUser;

/* ------------------------------------------------------------------ */
/*  Admin                                                             */
/* ------------------------------------------------------------------ */

export const adminSignIn = async (
  email: string,
  password: string,
  isArabic: boolean
): Promise<{ ok: boolean; session?: AppSession; error?: string }> => {
  try {
    const credential = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
    const session = await resolveSession(credential.user);

    if (!isAdminRole(session.role)) {
      await fbSignOut(auth);
      return {
        ok: false,
        error: isArabic
          ? 'هذا الحساب لا يملك صلاحية دخول لوحة الإدارة.'
          : 'This account has no admin access.'
      };
    }
    return { ok: true, session };
  } catch (error) {
    return { ok: false, error: mapAuthError(errCode(error), isArabic) };
  }
};

export const adminSignOut = async (): Promise<void> => {
  try {
    await fbSignOut(auth);
  } catch {
    /* ignore */
  }
};

export const sendAdminPasswordReset = async (
  email: string,
  isArabic: boolean
): Promise<{ ok: boolean; error?: string }> => {
  try {
    await sendPasswordResetEmail(auth, email.trim().toLowerCase());
    return { ok: true };
  } catch (error) {
    return { ok: false, error: mapAuthError(errCode(error), isArabic) };
  }
};

/* ------------------------------------------------------------------ */
/*  Students (نفس Firebase Auth — أدوار أقل)                          */
/* ------------------------------------------------------------------ */

/**
 * بيضمن وجود حساب Auth للطالب:
 * - لو الحساب موجود بالفعل (تسجيل سابق ناقص) بيسجّل الدخول بيه.
 * - لو جديد بينشئه.
 */
export const studentEnsureAccount = async (
  email: string,
  password: string,
  isArabic: boolean,
  /**
   * لو الإيميل مسجّل بالفعل: نسجّل الدخول ونكمّل (السلوك القديم)، ولا نرجّع خطأ واضح.
   * التسجيل بتجربة ٣ أيام لازم يستخدم false: حساب موجود يعني إن الطالب عنده ملف
   * بالفعل، وتسجيل الدخول في نص التسجيل كان بيقلب حالة الدخول ويعيد رسم الشاشة،
   * فالطالب كان بيرجع لخطوة ١ من غير أي رسالة.
   */
  resumeExisting = true
): Promise<{ ok: boolean; uid?: string; created?: boolean; error?: string }> => {
  const clean = email.trim().toLowerCase();
  const isTaken = (code: string) =>
    code === 'auth/email-already-in-use' || code === 'permission-denied';

  try {
    const credential = await createUserWithEmailAndPassword(auth, clean, password);
    // created=true ⇒ الحساب اتعمل للتو — لو أي خطوة بعدها فشلت نمسحه
    // عشان منسيبش حساب Auth يتيم من غير ملف طالب.
    return { ok: true, uid: credential.user.uid, created: true };
  } catch (error) {
    if (isTaken(errCode(error))) {
      if (!resumeExisting) {
        return {
          ok: false,
          error: isArabic
            ? '❌ البريد الإلكتروني ده عليه حساب بالفعل. سجّل دخولك من الشاشة الأولى، أو استخدم بريد تاني.'
            : '❌ This email already has an account. Sign in from the first screen, or use another email.'
        };
      }
      try {
        const credential = await signInWithEmailAndPassword(auth, clean, password);
        return { ok: true, uid: credential.user.uid, created: false };
      } catch (signInError) {
        const signInCode = errCode(signInError);
        return {
          ok: false,
          error:
            signInCode === 'auth/invalid-credential' || signInCode === 'auth/wrong-password'
              ? isArabic
                ? '❌ البريد الإلكتروني ده مسجّل بالفعل. سجّل الدخول بنفس البريد وكلمة المرور من صفحة الدخول.'
                : '❌ This email is already registered. Sign in with the same email and password from the login page.'
              : mapAuthError(signInCode, isArabic)
        };
      }
    }
    return { ok: false, error: mapAuthError(errCode(error), isArabic) };
  }
};

/** ربط حساب Auth بمستند الطالب (الدور STUDENT + معرّف الطالب) */
export const linkStudentAccount = async (
  uid: string,
  email: string,
  studentId: string
): Promise<{ ok: boolean; error?: string }> => {
  try {
    await saveStaffRole(uid, email, 'STUDENT', studentId);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errCode(error) };
  }
};

/**
 * حذف الحساب الحالي من Auth — بيستخدم بعد التسجيل لو أي خطوة بعدها فشلت
 * والحساب اتعمل للتو (لمسحه فوراً مفيش مشكلة recent-login).
 */
export const deleteCurrentAuthUser = async (): Promise<void> => {
  try {
    await auth.currentUser?.delete();
  } catch {
    /* نتجاهل — الحساب اليدوي بيتشال من Console لو لزم */
  }
};

/**
 * رفع الطالب لأدمن طالب أو إلغاء الصلاحية (بيتطلب جلسة سوبر أدمن).
 * معرّف مستند الطالب = uid بتاع Auth، فمفيش بحث بالإيميل ولا حد أقصى 200.
 */
export const setStudentAdminRole = async (
  email: string,
  studentId: string,
  promote: boolean
): Promise<boolean> => {
  try {
    await saveStaffRole(studentId, email, promote ? 'STUDENT_ADMIN' : 'STUDENT', studentId);
    return true;
  } catch {
    return false;
  }
};

/** دخول الطالب الحقيقي (إيميل + كلمة سر) */
export const studentSignIn = async (
  email: string,
  password: string,
  isArabic: boolean
): Promise<{ ok: boolean; session?: AppSession; error?: string }> => {
  try {
    const credential = await signInWithEmailAndPassword(
      auth,
      email.trim().toLowerCase(),
      password
    );
    const session = await resolveSession(credential.user);
    return { ok: true, session };
  } catch (error) {
    return { ok: false, error: mapAuthError(errCode(error), isArabic) };
  }
};

/* ------------------------------------------------------------------ */
/*  تأكيد إيميل ولي الأمر                                             */
/* ------------------------------------------------------------------ */

/** إعادة إرسال رسالة تأكيد البريد للحساب الحالي */
export const resendOwnVerification = async (): Promise<{ ok: boolean; error?: string }> => {
  try {
    const user = auth.currentUser;
    if (!user) return { ok: false, error: 'no-user' };
    await sendEmailVerification(user);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errCode(error) };
  }
};

/**
 * بعد ما ولي الأمر يدوس الرابط: بنقرا الحساب من جديد وبناخد توكن جديد.
 * القواعد بتقرا `email_verified` من التوكن، فمن غير التوكن الجديد تفضل مرفوضة.
 */
export const refreshOwnVerification = async (): Promise<boolean> => {
  try {
    const user = auth.currentUser;
    if (!user) return false;
    await user.reload();
    if (!user.emailVerified) return false;
    await user.getIdToken(true);
    return true;
  } catch {
    return false;
  }
};

/** ID token للمستخدم الحالي (بيتبعت لدوال الخادم عشان تتأكد إنه هو) */
export const getCurrentIdToken = async (): Promise<string | null> => {
  try {
    return (await auth.currentUser?.getIdToken()) || null;
  } catch {
    return null;
  }
};
