import { randomInt } from 'node:crypto';
import { encFields } from './google.mjs';
import { isGoodPayment } from './paymob.mjs';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const part = n => Array.from({ length: n }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

/** نفس صيغة كود الأدمن: SSP-<PLAN>-YYYY-XXXX-XXXX-XXXX */
export const makeCode = (plan, year = new Date().getFullYear()) => {
  const p = plan === 'Elite VIP' || plan === 'Elite' ? 'ELITE' : plan.toUpperCase().replace(/\s+/g, '');
  return `SSP-${p}-${year}-${part(4)}-${part(4)}-${part(4)}`;
};

const CODE_VALID_DAYS = 90; // مهلة استخدام الكود بعد الدفع (مش مدة الاشتراك)

/**
 * بتحدد اللي يتكتب بعد نجاح الدفع. نقية (من غير شبكة) علشان تتختبر.
 * بترجّع [] لو مفيش حاجة تتعمل (طلب مش موجود/اتنفّذ قبل كده/دفعة مش سليمة).
 */
export const buildFulfilWrites = ({ order, txn, ref, name, now = new Date(), code = makeCode(order?.plan || 'Basic', now.getFullYear()) }) => {
  if (!order || order.status === 'paid') return [];
  if (!isGoodPayment(txn, order.amountEgp)) return [];
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + CODE_VALID_DAYS * 24 * 3600 * 1000).toISOString();
  const orderPatch = { status: 'paid', code, paidAt: nowIso, paymobTxnId: String(txn.id ?? '') };
  return [
    {
      update: { name: name(`paymentOrders/${ref}`), fields: encFields(orderPatch) },
      updateMask: { fieldPaths: Object.keys(orderPatch) },
      currentDocument: { exists: true }
    },
    {
      update: {
        name: name(`activationCodes/${code}`),
        fields: encFields({
          id: code,
          code,
          plan: order.plan,
          durationMonths: order.months,
          maxDevices: 2,
          status: 'Active',
          createdAt: nowIso,
          expiresAt,
          createdByName: 'Paymob (auto)',
          createdByUid: null,
          notes: `Paymob order ${ref} • txn ${txn.id} • ${order.amountEgp} EGP`,
          source: 'paymob',
          paymentRef: ref
        })
      },
      currentDocument: { exists: false }
    }
  ];
};
