import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyDraft, firstStepError, isValidPhone, isValidEmail } from '../src/lib/registration.ts';
import { STUDY_HOUR_OPTIONS } from '../src/lib/studyHours.ts';

test('hours options are 1..10', () => {
  assert.deepEqual([...STUDY_HOUR_OPTIONS], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test('step validation walks through the wizard', () => {
  const d = emptyDraft();
  assert.equal(firstStepError(1, d), 'stage');
  d.stage = 'sec-3';
  assert.equal(firstStepError(1, d), null);
  assert.equal(firstStepError(2, d), 'hours');
  d.hours = 11;
  assert.equal(firstStepError(2, d), 'hours');
  d.hours = 5;
  assert.equal(firstStepError(2, d), null);
  assert.equal(firstStepError(3, d), 'plan');
  d.plan = 'Pro';
  assert.equal(firstStepError(3, d), null);
  assert.equal(firstStepError(4, d), 'nameAr');
  d.nameAr = 'Ahmed';
  assert.equal(firstStepError(4, d), 'nameAr');
  d.nameAr = 'أحمد علي';
  assert.equal(firstStepError(4, d), 'nameEn');
  d.nameEn = 'أحمد';
  assert.equal(firstStepError(4, d), 'nameEn');
  d.nameEn = 'Ahmed Ali';
  assert.equal(firstStepError(4, d), 'gender');
  d.gender = 'male';
  assert.equal(firstStepError(4, d), 'phone');
  d.phone = '0101 234 5678';
  assert.equal(firstStepError(4, d), 'email');
  d.email = 'a@x.com';
  assert.equal(firstStepError(4, d), 'password');
  d.password = 'Str0ng!Passw0rd';
  d.password2 = 'other';
  assert.equal(firstStepError(4, d), 'password2');
  d.password2 = d.password;
  assert.equal(firstStepError(4, d), null);
});

test('phone and email validators', () => {
  assert.equal(isValidPhone('01012345678'), true);
  assert.equal(isValidPhone('+201012345678'), true);
  assert.equal(isValidPhone('123'), false);
  assert.equal(isValidEmail('a@b.co'), true);
  assert.equal(isValidEmail('a@b'), false);
});

test('الباقة المجانية بتعدّي خطوة الباقة زي المدفوعة', () => {
  const base = { ...emptyDraft(), stage: 'sec-2', hours: 3 };
  assert.equal(firstStepError(3, { ...base, plan: '' }), 'plan');
  assert.equal(firstStepError(3, { ...base, plan: 'Free' }), null);
  assert.equal(firstStepError(3, { ...base, plan: 'Basic', months: 3 }), null);
});
