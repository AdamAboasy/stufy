import type { SubscriptionPlan } from '../types/index.ts';

export interface CreateOrderInput {
  plan: SubscriptionPlan;
  months: number;
  phone: string;
  name?: string;
  email?: string;
}

export type PaymentErrorCode = 'bad-phone' | 'bad-plan' | 'not-configured' | 'gateway' | 'server' | 'network';

const errorFrom = (status: number, body: { error?: string } | null): PaymentErrorCode => {
  const e = body?.error;
  if (e === 'bad-phone' || e === 'bad-plan' || e === 'not-configured' || e === 'gateway') return e;
  return status >= 500 ? 'server' : 'bad-plan';
};

/** بيعمل طلب دفع ويرجّع رابط صفحة الدفع (فودافون كاش) */
export const createPaymentOrder = async (
  input: CreateOrderInput
): Promise<{ ok: true; url: string } | { ok: false; error: PaymentErrorCode }> => {
  try {
    const res = await fetch('/api/pay/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input)
    });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.url) return { ok: false, error: errorFrom(res.status, body) };
    return { ok: true, url: String(body.url) };
  } catch {
    return { ok: false, error: 'network' };
  }
};

export interface PaymentStatus {
  status: 'pending' | 'paid';
  plan: SubscriptionPlan;
  months: number;
  amount: number;
  code?: string;
}

export const fetchPaymentStatus = async (ref: string, secret: string): Promise<PaymentStatus | null> => {
  try {
    const res = await fetch(`/api/pay/status?ref=${encodeURIComponent(ref)}&s=${encodeURIComponent(secret)}`, { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as PaymentStatus;
  } catch {
    return null;
  }
};

export const paymentErrorMessage = (code: PaymentErrorCode, isArabic: boolean): string => {
  const ar: Record<PaymentErrorCode, string> = {
    'bad-phone': 'اكتب رقم فودافون كاش صحيح (مثال: 01012345678).',
    'bad-plan': 'الباقة أو المدة مش صحيحة. جرّب تاني.',
    'not-configured': 'الدفع الأونلاين لسه مش متفعّل. تواصل معانا على واتساب.',
    gateway: 'بوابة الدفع مش متاحة دلوقتي. جرّب بعد شوية.',
    server: 'حصلت مشكلة عندنا. جرّب تاني أو كلّمنا على واتساب.',
    network: 'مفيش اتصال بالإنترنت. اتأكد وجرّب تاني.'
  };
  const en: Record<PaymentErrorCode, string> = {
    'bad-phone': 'Enter a valid Vodafone Cash number (e.g. 01012345678).',
    'bad-plan': 'Invalid plan or duration. Try again.',
    'not-configured': 'Online payment is not enabled yet. Contact us on WhatsApp.',
    gateway: 'The payment gateway is unavailable. Try again shortly.',
    server: 'Something went wrong on our side. Try again or message us on WhatsApp.',
    network: 'No connection. Check your internet and try again.'
  };
  return (isArabic ? ar : en)[code];
};
