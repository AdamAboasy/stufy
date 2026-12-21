/**
 * طلبات الدفع «حوّل وارفع الإثبات» — الفجوة 3 من خطة التنفيذ (ديسمبر 2026).
 * ================================================================
 * الطالب يختار الباقة، يحوّل على المحفظة، ويرفع صورة الإثبات جوّه التطبيق
 * (من غير واتساب ولا إيميل بره). الأدمن يشوف الطلب في تاب واحد، يضغط
 * «موافق» فيتولد كود التفعيل ويوصل لإيميل الطالب — الوقت بينزل من ساعات
 * لدقائق.
 *
 * القواعد:
 * - السعر لازم يطابق `priceFor(plan, months)` — مفيش سعر مكتوب بإيد.
 * - الصورة مضغوطة كـ JPEG base64 ومتحطّة في Firestore مباشرة (Firebase
 *   Storage مقفول في المشروع — شوف الملاحظة في `firebase.ts`).
 * - قرار واحد لكل طلب: pending ← approved | rejected.
 * - رقم الطلب = معرف المستند (عشوائي، من غير عدّاد يحتاج ترانساكشن).
 */
import { priceFor } from './pricing';
import { SELLABLE_PLANS } from './plans';
import type { SubscriptionPlan } from '../types/index.ts';

/** الباقة لازم تكون في قائمة اللي بتتباع فعلاً (Free مش للبيع وElite VIP اتشالت) */
const sellablePlan = (plan: SubscriptionPlan): boolean => SELLABLE_PLANS.some(p => p.id === plan);

export const PAYMENT_REQUESTS_COLLECTION = 'paymentRequests';

/** سقف الصورة بعد الضغط — أقل من مегابايت واحد حد Firestore مع مساحة لباقي الحقول */
export const MAX_SCREENSHOT_CHARS = 700_000;

export type PaymentRequestStatus = 'pending' | 'approved' | 'rejected';

export interface PaymentRequest {
  id: string;
  studentId: string;
  studentName: string;
  email: string;
  plan: SubscriptionPlan;
  months: number;
  priceEgp: number;
  /** اسم المحفظة/الطريقة زي ما كتبها صاحب البيزنس في إعدادات البيئة */
  wallet: string;
  /** dataURL: `data:image/jpeg;base64,…` */
  screenshot: string;
  note?: string;
  status: PaymentRequestStatus;
  createdAt: string;
  decidedAt?: string;
  decidedBy?: string;
  decisionNote?: string;
  /** كود التفعيل المتولد عند الموافقة */
  code?: string;
}

export interface PaymentRequestInput {
  studentId: string;
  studentName: string;
  email: string;
  plan: SubscriptionPlan;
  months: number;
  priceEgp: number;
  wallet: string;
  screenshot: string;
  note?: string;
}

export type ValidationResult =
  | { ok: true; data: PaymentRequestInput }
  | { ok: false; error: PaymentRequestError };

export type PaymentRequestError =
  | 'student-missing'
  | 'email-missing'
  | 'plan-not-sellable'
  | 'months-invalid'
  | 'price-mismatch'
  | 'wallet-missing'
  | 'screenshot-format'
  | 'screenshot-size';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const JPEG_PREFIX = 'data:image/jpeg;base64,';

/**
 * تحقق نقي من الطلب قبل الكتابة (بيتختبر من غير Firebase).
 * السعر بيتحسب من نفس الجدول اللي بيعرضه الواجهة — أي فرق = رفض.
 */
export const MAX_NOTE_CHARS = 500;

export const validatePaymentRequest = (input: PaymentRequestInput): ValidationResult => {
  if (!input.studentId.trim() || !input.studentName.trim()) return { ok: false, error: 'student-missing' };
  if (!EMAIL_RE.test(input.email.trim())) return { ok: false, error: 'email-missing' };
  if (!sellablePlan(input.plan)) return { ok: false, error: 'plan-not-sellable' };
  // المدة الأول: مدة مش بتتباع هي مشكلة مدة، مش مشكلة باقة
  if (!Number.isInteger(input.months) || input.months <= 0) return { ok: false, error: 'months-invalid' };
  const expected = priceFor(input.plan, input.months);
  // Free في كتالوج البيع شكلياً بس مالهاش سعر: دي مشكلة باقة، والمدة
  // اللي مش في الجدول مشكلة مدة.
  if (expected === null) return { ok: false, error: input.plan === 'Free' ? 'plan-not-sellable' : 'months-invalid' };
  if (input.priceEgp !== expected) return { ok: false, error: 'price-mismatch' };
  if (!input.wallet.trim()) return { ok: false, error: 'wallet-missing' };
  if (!input.screenshot.startsWith(JPEG_PREFIX)) return { ok: false, error: 'screenshot-format' };
  if (input.screenshot.length > MAX_SCREENSHOT_CHARS) return { ok: false, error: 'screenshot-size' };
  // البادئة لوحدها مش صورة: لازم حمولة base64 حقيقية بعدها
  const payload = input.screenshot.slice(JPEG_PREFIX.length);
  if (!payload || !/^[A-Za-z0-9+/]+={0,2}$/.test(payload)) return { ok: false, error: 'screenshot-format' };
  return {
    ok: true,
    data: { ...input, note: input.note?.trim().slice(0, MAX_NOTE_CHARS) || undefined }
  };
};

/** رقم الطلب اللي بيشوفه الطالب والأدمن — أحرف أولى من معرف المستند */
export const requestLabel = (id: string): string => `#${id.slice(0, 6).toUpperCase()}`;

/** نص الخطأ الجاهز للعرض (نفس أسلوب `describeDataError`) */
export const describePaymentError = (error: PaymentRequestError, isArabic: boolean): string => {
  const table: Record<PaymentRequestError, { ar: string; en: string }> = {
    'student-missing': { ar: 'الحساب مش مرتبط بطالب.', en: 'No student account linked.' },
    'email-missing': { ar: 'الإيميل ناقص أو مش صحيح.', en: 'The email is missing or invalid.' },
    'plan-not-sellable': { ar: 'الباقة دي مش للبيع.', en: 'That plan is not for sale.' },
    'months-invalid': { ar: 'المدة مش صحيحة.', en: 'Invalid duration.' },
    'price-mismatch': { ar: 'السعر المعروض مختلف عن سعر الباقة.', en: 'The price does not match the plan price.' },
    'wallet-missing': { ar: 'اختار المحفظة اللي حوّلت عليها.', en: 'Pick the wallet you sent to.' },
    'screenshot-format': { ar: 'الصورة لازم تكون JPEG.', en: 'The image must be a JPEG.' },
    'screenshot-size': { ar: 'الصورة كبيرة — اصوّر بجودة أقل.', en: 'The image is too large — use a lower quality.' }
  };
  const t = table[error];
  return isArabic ? t.ar : t.en;
};
