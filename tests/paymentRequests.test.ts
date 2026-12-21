import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validatePaymentRequest,
  requestLabel,
  describePaymentError,
  MAX_SCREENSHOT_CHARS,
  type PaymentRequestInput
} from '../src/lib/paymentRequests.ts';

const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

const base = (extra: Partial<PaymentRequestInput> = {}): PaymentRequestInput => ({
  studentId: 'stu1',
  studentName: 'يوسف',
  email: 'stu1@example.com',
  plan: 'Pro',
  months: 3,
  priceEgp: 90,
  wallet: 'فودافون كاش',
  screenshot: JPEG,
  ...extra
});

test('طلب صحيح بيعدّي بنفس السعر من الجدول', () => {
  const r = validatePaymentRequest(base());
  assert.equal(r.ok, true);
});

test('السعر لازم يطابق priceFor بالظبط', () => {
  const r = validatePaymentRequest(base({ priceEgp: 89 }));
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.error, 'price-mismatch');
});

test('الباقة المجانية وVIP الموقوفة مش للبيع', () => {
  for (const [plan, price] of [['Free', 0], ['Elite VIP', 120]] as const) {
    const r = validatePaymentRequest(base({ plan, priceEgp: price }));
    assert.equal(r.ok, false, plan);
    if (!r.ok) assert.equal(r.error, 'plan-not-sellable');
  }
});

test('مدة مش في جدول الأسعار مرفوضة كمشكلة مدة، مش باقة', () => {
  const r = validatePaymentRequest(base({ months: 7, priceEgp: 120 }));
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.error, 'months-invalid');
});

test('إيميل غلط أو فاضي مرفوض', () => {
  for (const email of ['', 'not-an-email', 'a@b']) {
    const r = validatePaymentRequest(base({ email }));
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.error, 'email-missing');
  }
});

test('محفظة فاضية مرفوضة', () => {
  const r = validatePaymentRequest(base({ wallet: '   ' }));
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.error, 'wallet-missing');
});

test('صورة مش JPEG أو كبيرة على السقف مرفوضة', () => {
  const png = validatePaymentRequest(base({ screenshot: 'data:image/png;base64,AAAA' }));
  assert.equal(png.ok, false);
  if (!png.ok) assert.equal(png.error, 'screenshot-format');

  const big = validatePaymentRequest(base({ screenshot: JPEG + 'x'.repeat(MAX_SCREENSHOT_CHARS) }));
  assert.equal(big.ok, false);
  if (!big.ok) assert.equal(big.error, 'screenshot-size');
});

test('رقم الطلب = أول ٦ حروف من المعرف بحروف كابيتال', () => {
  assert.equal(requestLabel('ab12CD34'), '#AB12CD');
});

test('كل رسالة خطأ ليها نص عربي وإنجليزي', () => {
  const errors = [
    'student-missing', 'email-missing', 'plan-not-sellable', 'months-invalid',
    'price-mismatch', 'wallet-missing', 'screenshot-format', 'screenshot-size'
  ] as const;
  for (const e of errors) {
    assert.ok(describePaymentError(e, true).length > 3, e);
    assert.ok(describePaymentError(e, false).length > 3, e);
  }
});
