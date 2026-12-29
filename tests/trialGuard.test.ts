/**
 * تجربة واحدة لكل رقم — الحارس اللي على السيرفر.
 * =============================================
 * الرقم بيتكتب في التسجيل بأشكال مختلفة (`01012345678`، `+201012345678`،
 * أرقام عربية)، فلازم المقارنة تبقى على شكل واحد. والاختبار بيثبت إن الرقم
 * اللي أخد تجربة بيتقفل، وإن حساب مدفوع بكود مش بيقفل الرقم.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { isTrialStudentDoc, phoneKey, phoneVariants, trialUsedBy } from '../api/_lib/trialGuard.ts';

test('الرقم المصري بيتوحد مهما اتكتب بأي شكل', () => {
  const same = ['01012345678', '0101 234 5678', '+201012345678', '00201012345678', '201012345678', '٠١٠١٢٣٤٥٦٧٨'];
  const keys = new Set(same.map(phoneKey));
  assert.deepEqual([...keys], ['01012345678']);
});

test('رقم دولي بيتساب بأرقامه من غير +', () => {
  assert.equal(phoneKey('+44 7700 900123'), '447700900123');
  assert.equal(phoneKey(''), '');
});

test('أشكال الاستعلام: الرقم زي ما هو + الشكل الموحد + صيغة ٢٠', () => {
  const variants = phoneVariants('01012345678');
  assert.ok(variants.includes('01012345678'));
  assert.ok(variants.includes('+201012345678'));
  assert.ok(variants.includes('201012345678'));
});

test('مستند تجربة بيتقفل، ومستند مدفوع بكود ما بيتقفلش', () => {
  const trial = { phoneNumber: '01012345678', activationHistory: [{ isTrial: true, code: 'TRIAL' }] };
  const paid = { phoneNumber: '01012345678', activationHistory: [{ isTrial: false, code: 'ABC123' }] };
  assert.equal(isTrialStudentDoc(trial), true);
  assert.equal(isTrialStudentDoc(paid), false);
  assert.equal(isTrialStudentDoc({}), false);
  assert.equal(isTrialStudentDoc(null), false);

  assert.equal(trialUsedBy([paid, trial], '+201012345678'), true);
  assert.equal(trialUsedBy([paid], '+201012345678'), false);
  assert.equal(trialUsedBy([trial], ''), false);
});

test('رقم تاني بنفس الأرقام بس مش نفس الرقم ما بيتقفلش', () => {
  const trial = { phoneNumber: '01012345678', activationHistory: [{ isTrial: true }] };
  assert.equal(trialUsedBy([trial], '01098765432'), false);
});
