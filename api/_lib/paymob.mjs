import { createHmac, timingSafeEqual } from 'node:crypto';

// ترتيب الحقول المعتمد من Paymob لحساب HMAC في Transaction Processed callback
export const HMAC_FIELDS = [
  'amount_cents', 'created_at', 'currency', 'error_occured', 'has_parent_transaction', 'id', 'integration_id',
  'is_3d_secure', 'is_auth', 'is_capture', 'is_refunded', 'is_standalone_payment', 'is_voided', 'order.id',
  'owner', 'pending', 'source_data.pan', 'source_data.sub_type', 'source_data.type', 'success'
];

const pick = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);

/** القيم بتتحوّل لنص (true/false بحروف صغيرة) ويتجمعوا بالترتيب */
export const hmacString = obj => HMAC_FIELDS.map(f => {
  const v = pick(obj, f);
  return v === undefined || v === null ? '' : String(v);
}).join('');

export const computeHmac = (obj, secret) => createHmac('sha512', secret).update(hmacString(obj)).digest('hex');

export const verifyHmac = (obj, received, secret) => {
  if (!secret || typeof received !== 'string' || received.length === 0) return false;
  const a = Buffer.from(computeHmac(obj, secret), 'hex');
  let b;
  try { b = Buffer.from(received, 'hex'); } catch { return false; }
  return a.length === b.length && timingSafeEqual(a, b);
};

/** الدفعة تعتبر ناجحة فعلاً؟ (نجاح + مش معلّقة + مش مسترجعة + المبلغ والعملة مطابقين للطلب) */
export const isGoodPayment = (obj, expectedAmountEgp) =>
  obj?.success === true &&
  obj?.pending !== true &&
  obj?.is_refunded !== true &&
  obj?.is_voided !== true &&
  obj?.error_occured !== true &&
  obj?.currency === 'EGP' &&
  Number(obj?.amount_cents) === Math.round(expectedAmountEgp * 100);

/** رقم الطلب عندنا (ref) من بيانات الـcallback */
export const refFromCallback = obj =>
  obj?.order?.merchant_order_id || obj?.payment_key_claims?.extra?.ref || null;
