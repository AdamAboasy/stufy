import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createVerify } from 'node:crypto';
import { PRICES as SERVER_PRICES, DURATIONS as SERVER_DURATIONS, priceFor as serverPrice } from '../api/_lib/pricing.mjs';
import { computeHmac, verifyHmac, hmacString, isGoodPayment, refFromCallback } from '../api/_lib/paymob.mjs';
import { buildFulfilWrites, makeCode } from '../api/_lib/fulfil.mjs';
import { signJwt, enc, dec, encFields, decFields } from '../api/_lib/google.mjs';
import { PRICES, DURATIONS, priceFor, savingsPercent, isEgyptianMobile, monthLabel } from '../src/lib/pricing.ts';

const txn = (over: Record<string, unknown> = {}) => ({
  amount_cents: 2000, created_at: '2026-12-14T10:00:00', currency: 'EGP', error_occured: false, has_parent_transaction: false,
  id: 555, integration_id: 7, is_3d_secure: false, is_auth: false, is_capture: false, is_refunded: false, is_standalone_payment: true,
  is_voided: false, order: { id: 99, merchant_order_id: 'a'.repeat(24) }, owner: 1, pending: false,
  source_data: { pan: '01012345678', sub_type: 'WALLET', type: 'wallet' }, success: true, ...over
});

test('prices: client table equals server table and matches the agreed list', () => {
  assert.deepEqual(DURATIONS, SERVER_DURATIONS);
  assert.deepEqual(PRICES, SERVER_PRICES);
  assert.equal(priceFor('Basic', 1), 20);
  assert.equal(priceFor('Pro', 12), 365);
  assert.equal(priceFor('Elite VIP', 6), 270);
  assert.equal(priceFor('Elite', 10), 750);
  assert.equal(priceFor('Free', 1), null);
  assert.equal(serverPrice('Basic', 2), null);
  assert.equal(serverPrice('constructor', 1), null);
  assert.equal(serverPrice('Basic', 'toString' as unknown as number), null);
});

test('a longer period never costs less in total, and always beats paying monthly', () => {
  for (const plan of Object.keys(PRICES) as (keyof typeof PRICES)[]) {
    let prev = 0;
    for (const m of DURATIONS) {
      assert.ok(PRICES[plan][m] > prev, `${plan} ${m} total`);
      if (m > 1) assert.ok(PRICES[plan][m] < PRICES[plan][1] * m, `${plan} ${m} discount`);
      prev = PRICES[plan][m];
    }
  }
  assert.equal(savingsPercent('Basic', 12), Math.round((1 - 220 / (20 * 12)) * 100));
  assert.equal(savingsPercent('Basic', 1), 0);
});

test('Egyptian wallet numbers', () => {
  assert.ok(isEgyptianMobile('01012345678') && isEgyptianMobile('010 1234 5678'));
  assert.ok(!isEgyptianMobile('0131234567') && !isEgyptianMobile('+201012345678') && !isEgyptianMobile('1012345678'));
  assert.equal(monthLabel(12, true), 'سنة');
});

test('paymob hmac: computed over the documented field order and verified in constant time', () => {
  const secret = 'top-secret';
  const t = txn();
  assert.equal(hmacString(t).startsWith('2000'), true);
  assert.ok(hmacString(t).includes('falsefalse') && hmacString(t).endsWith('true'));
  const good = computeHmac(t, secret);
  assert.equal(good.length, 128);
  assert.equal(verifyHmac(t, good, secret), true);
  assert.equal(verifyHmac(t, good, 'other'), false);
  assert.equal(verifyHmac(txn({ amount_cents: 1 }), good, secret), false);
  assert.equal(verifyHmac(t, '', secret), false);
  assert.equal(verifyHmac(t, 'zz', secret), false);
  assert.equal(verifyHmac(t, good, ''), false);
});

test('payment validation: success, amount, currency, refunds', () => {
  assert.equal(isGoodPayment(txn(), 20), true);
  assert.equal(isGoodPayment(txn(), 21), false);
  assert.equal(isGoodPayment(txn({ success: false }), 20), false);
  assert.equal(isGoodPayment(txn({ pending: true }), 20), false);
  assert.equal(isGoodPayment(txn({ is_refunded: true }), 20), false);
  assert.equal(isGoodPayment(txn({ currency: 'USD' }), 20), false);
  assert.equal(refFromCallback(txn()), 'a'.repeat(24));
  assert.equal(refFromCallback({ payment_key_claims: { extra: { ref: 'b'.repeat(24) } } }), 'b'.repeat(24));
});

test('fulfil: a good payment creates exactly one activation code, repeats do nothing', () => {
  const ref = 'a'.repeat(24);
  const name = (p: string) => `projects/x/databases/(default)/documents/${p}`;
  const order = { status: 'pending', plan: 'Pro', months: 6, amountEgp: 20 };
  const now = new Date('2026-12-14T10:00:00Z');
  const w = buildFulfilWrites({ order, txn: txn(), ref, name, now, code: 'SSP-PRO-2026-AAAA-BBBB-CCCC' });
  assert.equal(w.length, 2);
  assert.equal(w[0].currentDocument.exists, true);
  assert.equal(w[1].currentDocument.exists, false);
  const codeDoc = decFields(w[1].update.fields);
  assert.equal(codeDoc.plan, 'Pro');
  assert.equal(codeDoc.durationMonths, 6);
  assert.equal(codeDoc.status, 'Active');
  assert.equal(codeDoc.maxDevices, 2);
  assert.equal(w[1].update.name, name('activationCodes/SSP-PRO-2026-AAAA-BBBB-CCCC'));
  assert.equal(decFields(w[0].update.fields).status, 'paid');
  // اتنفّذ قبل كده / دفع غلط / طلب مش موجود
  assert.deepEqual(buildFulfilWrites({ order: { ...order, status: 'paid' }, txn: txn(), ref, name }), []);
  assert.deepEqual(buildFulfilWrites({ order, txn: txn({ success: false }), ref, name }), []);
  assert.deepEqual(buildFulfilWrites({ order, txn: txn({ amount_cents: 100 }), ref, name }), []);
  assert.deepEqual(buildFulfilWrites({ order: null, txn: txn(), ref, name }), []);
});

test('generated code format matches the admin generator', () => {
  assert.match(makeCode('Pro', 2026), /^SSP-PRO-2026-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  assert.match(makeCode('Elite VIP', 2026), /^SSP-ELITE-2026-/);
  assert.notEqual(makeCode('Basic'), makeCode('Basic'));
});

test('service-account JWT is a valid RS256 token', () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const sa = { client_email: 'svc@p.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string, project_id: 'p' };
  const jwt = signJwt(sa, 1000);
  const [h, c, s] = jwt.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(h, 'base64url').toString()), { alg: 'RS256', typ: 'JWT' });
  const claims = JSON.parse(Buffer.from(c, 'base64url').toString());
  assert.equal(claims.iss, sa.client_email);
  assert.equal(claims.exp, 4600);
  assert.ok(createVerify('RSA-SHA256').update(`${h}.${c}`).verify(publicKey, Buffer.from(s, 'base64url')));
});

test('firestore value encoding round-trips', () => {
  const o = { a: 'x', b: 3, c: true, d: null };
  assert.deepEqual(decFields(encFields(o)), o);
  assert.deepEqual(enc(2.5), { doubleValue: 2.5 });
  assert.equal(dec({ integerValue: '7' }), 7);
});
