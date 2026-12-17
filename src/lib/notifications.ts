/**
 * الجانب اللي في المتصفح من التذكيرات: الإذن، الاشتراك، وحفظ الاشتراك على حساب الطالب.
 *
 * كل دالة هنا بترجّع نتيجة مفهومة بدل ما تفشل في صمت، عشان الإعدادات تقدر
 * تقول للطالب الحقيقة: الإشعارات مرفوضة، أو المتصفح مش بيدعمها، أو على الآيفون
 * لازم يثبّت التطبيق الأول.
 */
import { getMessaging, getToken, isSupported as messagingSupported, onMessage } from 'firebase/messaging';
import { doc, serverTimestamp, setDoc, deleteDoc, collection, getDocs } from 'firebase/firestore';
import { app, db } from './firebase';

export type ReminderSupport = 'ok' | 'unsupported' | 'needs-install' | 'denied' | 'not-configured';

const isIos = (): boolean =>
  typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent);

/** على آيفون الإشعارات بتشتغل بس بعد تثبيت التطبيق على الشاشة الرئيسية */
const isInstalled = (): boolean =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true);

export const vapidKey = (): string =>
  (import.meta.env?.VITE_FIREBASE_VAPID_KEY as string | undefined) ||
  (typeof process !== 'undefined' ? process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY : '') || '';

/** حالة الدعم الحقيقية دلوقتي — بترجع سبب واضح، مش بوليَن */
export const reminderSupport = (): ReminderSupport => {
  if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
    return 'unsupported';
  }
  if (isIos() && !isInstalled()) return 'needs-install';
  if (Notification.permission === 'denied') return 'denied';
  if (!vapidKey()) return 'not-configured';
  return 'ok';
};

export const permissionState = (): NotificationPermission | 'unsupported' =>
  typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported';

/** طلب الإذن — بيتنادى بعد أول جلسة مكتملة، مش أول ما التطبيق يفتح */
export const requestReminderPermission = async (): Promise<NotificationPermission | 'unsupported'> => {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (Notification.permission !== 'default') return Notification.permission;
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
};

const swRegistration = async (): Promise<ServiceWorkerRegistration | undefined> => {
  if (!('serviceWorker' in navigator)) return undefined;
  return (await navigator.serviceWorker.getRegistration('/')) || (await navigator.serviceWorker.ready.catch(() => undefined));
};

/** اشتراك الجهاز ده في التذكيرات، وحفظه على مستند الطالب */
export const enableReminders = async (uid: string): Promise<{ ok: boolean; error?: ReminderSupport | 'token-failed' | 'save-failed' }> => {
  const support = reminderSupport();
  if (support !== 'ok') return { ok: false, error: support };
  if (permissionState() !== 'granted') return { ok: false, error: 'denied' };
  try {
    if (!(await messagingSupported())) return { ok: false, error: 'unsupported' };
    const registration = await swRegistration();
    const token = await getToken(getMessaging(app), {
      vapidKey: vapidKey(),
      ...(registration ? { serviceWorkerRegistration: registration } : {})
    });
    if (!token) return { ok: false, error: 'token-failed' };
    const id = token.slice(-24);
    await setDoc(doc(collection(db, 'students', uid, 'devices'), id), {
      token,
      platform: isIos() ? 'ios' : 'web',
      createdAt: serverTimestamp()
    });
    return { ok: true };
  } catch {
    return { ok: false, error: 'token-failed' };
  }
};

/** إيقاف التذكيرات: بيشيل اشتراك الجهاز، يعني وقف فعلي مش إيقاف مؤقت */
export const disableReminders = async (uid: string): Promise<{ ok: boolean }> => {
  try {
    const devices = await getDocs(collection(db, 'students', uid, 'devices'));
    await Promise.all(devices.docs.map(d => deleteDoc(d.ref)));
    return { ok: true };
  } catch {
    return { ok: false };
  }
};

/** إشعار التطبيق وهو مفتوح: نفس النص، عشان مايتوهش */
export const onForegroundReminder = (handler: (title: string, body: string) => void): (() => void) => {
  if (!vapidKey()) return () => undefined;
  try {
    return onMessage(getMessaging(app), payload => {
      const title = payload.notification?.title || '';
      const body = payload.notification?.body || '';
      if (title || body) handler(title, body);
    });
  } catch {
    return () => undefined;
  }
};
