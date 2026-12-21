/**
 * Firebase bootstrap (Firestore + Auth + Analytics — بدون Storage)
 * ----------------------------------------------------
 * الإعدادات بتُقرأ من متغيّرات البيئة (VITE_FIREBASE_*) مع fallback
 * على إعدادات المشروع الرسمية، فالتطبيق بيشتغل بدون أي خطوة إعداد.
 *
 * The config is read from VITE_FIREBASE_* env vars with a fallback to the
 * official project config, so the app works out of the box.
 */
import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore, connectFirestoreEmulator
} from 'firebase/firestore';
import { getAuth, type Auth, connectAuthEmulator
} from 'firebase/auth';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import type { Analytics } from 'firebase/analytics';

/**
 * الإعدادات بتتقرا من البيئة، والملف ده بيشتغل في مكانين:
 *
 *   1) التطبيق الحالي (Vite): `import.meta.env.VITE_*` هو المصدر.
 *   2) تطبيق Next (`next-app/`): `import.meta.env` مش موجود فيه، فالمصدر
 *      `process.env.NEXT_PUBLIC_*`.
 *
 * مفاتيح Next لازم تتكتب بالاسم الحرفي هنا: Next بيعمل inline لـ
 * `process.env.NEXT_PUBLIC_X` وقت البناء، وقراءة ديناميكية (`process.env[key]`)
 * بترجع undefined في المتصفح.
 */
const viteEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
const nextEnv: Record<string, string | undefined> =
  typeof process !== 'undefined' && process.env
    ? {
        VITE_FIREBASE_API_KEY: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
        VITE_FIREBASE_AUTH_DOMAIN: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
        VITE_FIREBASE_DATABASE_URL: process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL,
        VITE_FIREBASE_PROJECT_ID: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
        VITE_FIREBASE_MESSAGING_SENDER_ID: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
        VITE_FIREBASE_APP_ID: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
        VITE_FIREBASE_MEASUREMENT_ID: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID
      }
    : {};

const env = { ...nextEnv, ...viteEnv } as Record<string, string | undefined>;

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || 'AIzaSyBTCE6LNQSjCm9-K31iR-SDguJI1ytDkK8',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'study-managment-45332.firebaseapp.com',
  databaseURL: env.VITE_FIREBASE_DATABASE_URL || 'https://study-managment-45332-default-rtdb.firebaseio.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'study-managment-45332',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '823484662664',
  appId: env.VITE_FIREBASE_APP_ID || '1:823484662664:web:424b2c3c15a0cc6a5bb03d',
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID || 'G-JZHNEJF9RG'
};

export const app: FirebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);

/**
 * App Check (reCAPTCHA v3): بيثبت إن الطلبات جاية من موقعنا الحقيقي مش من سكريبت.
 * بيشتغل بس لما VITE_APPCHECK_SITE_KEY يتحط في Vercel — من غيره مفيش أي تأثير.
 * ⚠️ فعّل «Enforce» في Console بعد ما تتأكد إن المفتاح اتنشر (راجع docs/SECURITY_CHECKLIST.md).
 */
const appCheckSiteKey = env.VITE_APPCHECK_SITE_KEY;
if (appCheckSiteKey && typeof window !== 'undefined') {
  try {
    if (!env.PROD) {
      (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
    }
    initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(appCheckSiteKey),
      isTokenAutoRefreshEnabled: true
    });
  } catch (error) {
    console.warn('App Check initialisation skipped:', error);
  }
}

/**
 * Firestore with an IndexedDB persistent cache:
 * - يعرض البيانات المحفوظة فوراً عند إعادة التحميل (بدون انتظار الشبكة)
 * - يشتغل أوفلاين ويكمّل المزامنة لما الاتصال يرجع
 */
export const db: Firestore = (() => {
  try {
    return initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      experimentalAutoDetectLongPolling: true,
      // Firestore بيرفض أي حقل قيمته undefined ويرجّع invalid-argument.
      // الخيار ده بيشيل الحقول الفاضية بدل ما العملية تفشل كلها.
      ignoreUndefinedProperties: true
    });
  } catch {
    // لو تمت التهيئة مسبقاً (HMR) أو فشل الـ IndexedDB
    return initializeFirestore(app, {
      experimentalAutoDetectLongPolling: true,
      ignoreUndefinedProperties: true
    });
  }
})();

/** Firebase Auth — تسجيل دخول حقيقي (كلمة السر مش في الكود) */
export const auth: Auth = getAuth(app);

/**
 * محاكيات Firebase للتطوير فقط — البوابة مزدوجة:
 *   1) `import.meta.env.DEV` (Vite بيحطها false في أي بناء إنتاج، ومينفعش تتغيّر من env)
 *   2) `VITE_FIREBASE_EMULATOR === '1'` (لازم تتحدد صراحةً)
 * فحتى لو العلم اتحدد بالغلط في الإنتاج، الشرط الأول بيمنعه.
 */
if (import.meta.env.DEV && import.meta.env.VITE_FIREBASE_EMULATOR === '1') {
  try {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8085);
  } catch {
    /* HMR: الاتصال اتعمل قبل كده */
  }
}

/** Analytics is optional (unsupported in some browsers / SSR previews). */
let analyticsInstance: Analytics | null = null;
export const initAnalytics = async (): Promise<Analytics | null> => {
  if (analyticsInstance) return analyticsInstance;
  try {
    // Analytics بيتحمّل ديناميكيًا: القياس مش لازم يوزن على أول رسم للشاشة،
    // وكل اللي بينادي initAnalytics أصلًا async وبيتحمّل غيابه.
    const { getAnalytics, isSupported } = await import('firebase/analytics');
    if (await isSupported()) {
      analyticsInstance = getAnalytics(app);
    }
  } catch {
    /* ignore - analytics must never break the app */
  }
  return analyticsInstance;
};

/** Collection names used across the app */
export const COLLECTIONS = {
  students: 'students',
  auditLogs: 'auditLogs',
  activationCodes: 'activationCodes',
  /** بقايا قديمة من زمن رفع الملفات — بتتمسح في «حذف كل البيانات» بس */
  bookFiles: 'bookFiles',
  staff: 'staff',
  meta: 'appMeta',
  /** حسابات أولياء الأمور — المفتاح = uid حساب ولي الأمر في Firebase Auth */
  parents: 'parents',
  /** دعوات ولي الأمر — المفتاح = كود الدعوة نفسه */
  parentInvites: 'parentInvites',
  /** طلبات الاشتراك «حوّل وارفع الإثبات» (الفجوة 3) */
  paymentRequests: 'paymentRequests'
} as const;
/*
 * ملاحظة: Firebase Storage **مش مستخدم خالص** (بفلوس وبدون Blaze).
 * مفيش أي import لـ firebase/storage في المشروع، و`storage.rules` بيقفل كل المسارات.
 */
