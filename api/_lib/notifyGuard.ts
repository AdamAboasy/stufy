/**
 * حارس إشعارات التسجيل — حدّ **موزّع** على كل نسخ السيرفر.
 *
 * المشكلة: على Vercel كل نسخة serverless شغّالة في process لوحدها، فالحد
 * اللي كان في الذاكرة (`Map`) بيقف مع أول نسخة. مهاجم بيعمل حسابات وبيطلب
 * الإشعار كان بيقدر يبعت آلاف الإيميلات لصندوق الإدارة ويحرق رصيد Resend،
 * وكمان بيخضّب فريق الدعم.
 *
 * الحل: التخزين في Firestore (حساب الخدمة متاح أصلاً في مسارات الـAPI):
 *  - **لكل حساب**: مستند `notifyGuard/uid-<hash>` بيتكتب مرة واحدة بإنشاء
 *    حصري (atomic create) — فالإشعار بيمشي مرة واحدة لكل تسجيل، ومفيش
 *    سباق بين نسختين.
 *  - **عام**: عدّاد `notifyGuard/budget` بيتحدّث بالمقارنة والتبادل
 *    (compare-and-swap) — لو حد زوّد العدّاد في نفس اللحظة بنعيد المحاولة.
 *    السقف الافتراضي ٦٠ إشعار في الساعة (بيتظبّط بـ `NOTIFY_HOURLY_CAP`).
 *
 * لو Firestore مش متاح (حساب الخدمة ناقص) بنرجع «مش مقيّد» بدل ما نمنع
 * الإشعار: الإشعار ملحق بحسابات التسجيل، وقفله أخطر من إشعار زيادة.
 */
import { createHash } from 'node:crypto';
import {
  createFirestoreDocument,
  deleteFirestoreDocument,
  fsNumber,
  getFirestoreDocument,
  patchFirestoreDocumentIfUnchanged
} from './firestore.ts';

export const NOTIFY_GUARD_COLLECTION = 'notifyGuard';
export const NOTIFY_HOURLY_CAP = 60;
const BUDGET_ID = 'budget';
/** أقصى عدد محاولات للمقارنة والتبادل قبل ما نستسلم */
const MAX_ATTEMPTS = 4;

/** بنخزّن hash مش الـuid نفسه — أقل سرّية في المستند */
const uidDocId = (uid: string): string =>
  `uid-${createHash('sha256').update(uid).digest('hex').slice(0, 40)}`;

export type NotifyDenyReason = 'duplicate' | 'budget' | 'unavailable';

/**
 * أي فشل في Firestore (خدمة معطّلة، حساب الخدمة ناقص، شبكة) = الحد مش
 * متاح. بنرجع `ok: false` بدل ما نرمي exception — عشان **التسجيل ما يتقفلش**
 * بسبب مشكلة في خدمة مش متعلقة بيه. الإشعار ملحق؛ الحد المدّعي أهم.
 *
 * لازم نفرق بين «الخدمة وقعت» و«المستند مش موجود» — التانية حالة طبيعية.
 */
const attempt = async <T>(
  fn: () => Promise<T>
): Promise<{ ok: true; value: T } | { ok: false }> => {
  try {
    return { ok: true, value: await fn() };
  } catch {
    return { ok: false };
  }
};

export interface NotifyReservation {
  /** يبقى الإشعار مسموح؟ */
  allowed: boolean;
  /** سبب المنع (للتسجيل/التشخيص) */
  reason?: NotifyDenyReason;
  /**
   * لو الإرسال فشل afterwards، ن releaser الـmarker عشان الطالب يقدر
   * يجرّب تانية (الإشعار ملحق، والطالب مش المفروض يدفع تمنه).
   */
  release?: () => Promise<void>;
}

/** الساعة الحالية بالـepoch — العدّاد بيتصفّر مع كل ساعة */
export const currentHour = (now: number = Date.now()): number => Math.floor(now / 3_600_000);

/**
 * يطلب «مكان» واحد للإشعار: إما مكان عام في الساعة دي، أو رفض.
 * الدالة **ذرّية**: إما بتاخد المكان أو لأ — من غير سباق بين نسخ السيرفر.
 */
export const reserveNotifySlot = async (
  uid: string,
  opts: { cap?: number; now?: number } = {}
): Promise<NotifyReservation> => {
  const cap = opts.cap ?? Number(process.env.NOTIFY_HOURLY_CAP ?? NOTIFY_HOURLY_CAP);
  const now = opts.now ?? Date.now();
  const hour = currentHour(now);

  // ١) حجز لكل حساب: مستند واحد بيتكتب مرة واحدة (إنشاء حصري).
  const perUidId = uidDocId(uid);
  const perUid = await attempt(() =>
    createFirestoreDocument(NOTIFY_GUARD_COLLECTION, perUidId, {
      hour: { integerValue: String(hour) },
      at: { stringValue: new Date(now).toISOString() }
    })
  );
  if (!perUid.ok) return { allowed: true, reason: 'unavailable' };
  if (perUid.value === false) return { allowed: false, reason: 'duplicate' };
  if (perUid.value === null) return { allowed: true, reason: 'unavailable' };

  const release = async (): Promise<void> => {
    await attempt(() => deleteFirestoreDocument(NOTIFY_GUARD_COLLECTION, perUidId));
  };

  // ٢) الحجز العام: عدّاد مشترك بيتحدّث بالمقارنة والتبادل.
  for (let round = 0; round < MAX_ATTEMPTS; round++) {
    const read = await attempt(() => getFirestoreDocument(NOTIFY_GUARD_COLLECTION, BUDGET_ID));
    if (!read.ok) return { allowed: true, reason: 'unavailable', release };
    const doc = read.value;
    if (!doc) {
      // أول واحد في الساعة دي: ننشئ العدّاد من الصفر.
      const created = await attempt(() =>
        createFirestoreDocument(NOTIFY_GUARD_COLLECTION, BUDGET_ID, {
          hour: { integerValue: String(hour) },
          count: { integerValue: '1' }
        })
      );
      if (!created.ok) return { allowed: true, reason: 'unavailable', release };
      if (created.value === true) return { allowed: true, release };
      if (created.value === null) return { allowed: true, reason: 'unavailable', release };
      continue; // حد تاني سبقنا ⇒ نقرأ تاني
    }

    const docHour = fsNumber(doc, 'hour') ?? -1;
    const count = fsNumber(doc, 'count') ?? 0;
    const sameHour = docHour === hour;
    if (sameHour && count >= cap) {
      // السقف اتبلّغ — منبع floods.
      await release();
      return { allowed: false, reason: 'budget' };
    }

    const updateTime = doc.updateTime;
    if (!updateTime) return { allowed: true, reason: 'unavailable', release };

    const patched = await attempt(() =>
      patchFirestoreDocumentIfUnchanged(
        NOTIFY_GUARD_COLLECTION,
        BUDGET_ID,
        sameHour
          ? { count: { integerValue: String(count + 1) } }
          : { hour: { integerValue: String(hour) }, count: { integerValue: '1' } },
        updateTime
      )
    );
    if (!patched.ok) return { allowed: true, reason: 'unavailable', release };
    if (patched.value === true) return { allowed: true, release };
    if (patched.value === null) return { allowed: true, reason: 'unavailable', release };
    // 412: حد تاني عدّل العدّاد — نقرأ تاني ونجرّب.
  }

  // بعد كل المحاولات: مش هنمنع تسجيل طالب عشان زحمة.
  return { allowed: true, reason: 'unavailable', release };
};
