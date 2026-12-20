/**
 * كتابة وقراءة طلبات الدفع في Firestore — الجزء اللي بيحتاج Firebase.
 * المنطق النقي (التحقق ورقم الطلب) في `paymentRequests.ts` بيتدبّر من غيره.
 */
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  setDoc,
  type Unsubscribe
} from 'firebase/firestore';
import { db } from './firebase';
import {
  type PaymentRequest,
  type PaymentRequestInput,
  type PaymentRequestError,
  validatePaymentRequest,
  PAYMENT_REQUESTS_COLLECTION,
  MAX_SCREENSHOT_CHARS
} from './paymentRequests';

export type { PaymentRequest, PaymentRequestInput, PaymentRequestError };
export { PAYMENT_REQUESTS_COLLECTION, MAX_SCREENSHOT_CHARS, validatePaymentRequest };

const requestsCol = () => collection(db, PAYMENT_REQUESTS_COLLECTION);

const toRequest = (id: string, data: Record<string, unknown>): PaymentRequest =>
  ({ ...(data as unknown as PaymentRequest), id });

/** إنشاء طلب بعد تحقق نقي — بيرجع معرف الطلب (رقم الطلب) */
export const createPaymentRequest = async (
  input: PaymentRequestInput
): Promise<{ ok: true; id: string } | { ok: false; error: PaymentRequestError }> => {
  const checked = validatePaymentRequest(input);
  if (!checked.ok) return { ok: false, error: checked.error };
  const ref = doc(requestsCol());
  const payload: PaymentRequest = {
    id: ref.id,
    ...checked.data,
    note: checked.data.note || undefined,
    status: 'pending',
    createdAt: new Date().toISOString()
  };
  await setDoc(ref, payload);
  return { ok: true, id: ref.id };
};

/** متابعة طلب واحد حيّ (pending ← قرار) — الطالب بيعرف حالة طلبه لحظياً */
export const subscribePaymentRequest = (
  id: string,
  onData: (request: PaymentRequest | null) => void,
  onError?: (error: unknown) => void
): Unsubscribe =>
  onSnapshot(
    doc(requestsCol(), id),
    snap => onData(snap.exists() ? toRequest(snap.id, snap.data() as Record<string, unknown>) : null),
    error => onError?.(error)
  );

/** نفس آخر الطلبات بس حيّة (onSnapshot) — تاب الأدمن بيتحدث لوحده. */
export const subscribeRecentPaymentRequests = (
  cap: number,
  onData: (rows: PaymentRequest[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe =>
  onSnapshot(
    query(requestsCol(), orderBy('createdAt', 'desc'), limit(cap)),
    snap => onData(snap.docs.map(entry => toRequest(entry.id, entry.data() as Record<string, unknown>))),
    error => onError?.(error)
  );

/** آخر الطلبات (للإدارة: الأحدث أولاً) — القراءة كلها للمدير من القواعد */
export const fetchRecentPaymentRequests = async (cap = 50): Promise<PaymentRequest[]> => {
  const snap = await getDocs(query(requestsCol(), orderBy('createdAt', 'desc'), limit(cap)));
  return snap.docs.map(entry => toRequest(entry.id, entry.data() as Record<string, unknown>));
};

export interface PaymentDecision {
  status: 'approved' | 'rejected';
  decidedBy: string;
  /** إلزامي عند الموافقة: الكود اللي هيوصل للطالب */
  code?: string;
  decisionNote?: string;
}

/** قرار واحد لكل طلب: pending ← approved | rejected (القواعد بتشترط كده) */
export const decidePaymentRequest = async (
  id: string,
  decision: PaymentDecision
): Promise<{ ok: true } | { ok: false; error: string }> => {
  if (decision.status === 'approved' && !decision.code?.trim()) {
    return { ok: false, error: 'code-required' };
  }
  try {
    await updateDoc(doc(requestsCol(), id), {
      status: decision.status,
      decidedAt: new Date().toISOString(),
      decidedBy: decision.decidedBy,
      ...(decision.decisionNote ? { decisionNote: decision.decisionNote } : {}),
      ...(decision.code ? { code: decision.code.trim().toUpperCase() } : {})
    });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: String((error as { code?: string }).code || error) };
  }
};

/**
 * ضغط صورة الإثبات في المتصفح: أقصى ضلع + JPEG بجودة معقولة.
 * الهدف ≈ أقل من 200KB base64 عشان المستند يفضل صغير في Firestore.
 */
export const compressImageFile = (file: File, maxDim = 1000, quality = 0.6): Promise<string> =>
  new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('not-an-image'));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('canvas-unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('image-load-failed'));
    };
    img.src = url;
  });
