/**
 * اختبارات التحقق من الإيميل والتليفون (src/lib/contact.ts).
 *
 * الفكرة: أي حد بيدخل إيميل أو تليفون لازم نعرف إنه صح **قبل** ما
 * نقبله — إيميل غلط = الحساب مش بيوصله ولا رسالة، ورقم غلط = زرار
 * الواتساب بيفتح محادثة حد تاني.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  contactError,
  emailIssue,
  emailTypoSuggestion,
  isValidEmail,
  isValidPhone,
  normalizeEmail,
  normalizePhone,
  phoneIssue,
  toLatinDigits
} from '../src/lib/contact';
import { isValidEmail as regEmail, isValidPhone as regPhone } from '../src/lib/registration';
import { isValidEmail as parentEmail, isValidPhone as parentPhone } from '../src/lib/parentAccount';

test('الإيميل: الصيغ الصحيحة بتتقبل', () => {
  for (const ok of [
    'student@example.com',
    'a@b.co',
    'first.last+tag@gmail.com',
    'name_1@sub.domain.co.eg',
    "o'brien@example.org"
  ]) {
    assert.equal(emailIssue(ok), null, ok);
    assert.equal(isValidEmail(ok), true, ok);
  }
});

test('الإيميل: الصيغ الغلط بترفض بسبب واضح', () => {
  assert.equal(emailIssue(''), 'empty');
  assert.equal(emailIssue('   '), 'empty');
  assert.equal(emailIssue('student'), 'format');
  assert.equal(emailIssue('student@example'), 'domain');
  assert.equal(emailIssue('student@'), 'format');
  assert.equal(emailIssue('@example.com'), 'format');
  assert.equal(emailIssue('stu dent@example.com'), 'format');
  assert.equal(emailIssue('.student@example.com'), 'format');
  assert.equal(emailIssue('student..x@example.com'), 'format');
  
  assert.equal(emailIssue('student@-example.com'), 'domain');
  assert.equal(emailIssue('student@example.c'), 'domain');   // امتداد حرف واحد
  assert.equal(emailIssue('student@example.123'), 'domain'); // امتداد أرقام
  assert.equal(emailIssue('student@example..com'), 'domain'); // نقطة فاضية في النطاق
  assert.equal(isValidEmail('student@example'), false);
});

test('الإيميل: الغلط المشهور بيتكشف و بيتقترح تصحيحه', () => {
  assert.equal(emailIssue('student@gmial.com'), 'typo');
  assert.equal(emailTypoSuggestion('student@gmial.com'), 'student@gmail.com');
  assert.equal(emailTypoSuggestion('a@gnail.com'), 'a@gmail.com');
  assert.equal(emailTypoSuggestion('a@hotmial.com'), 'a@hotmail.com');
  assert.equal(emailTypoSuggestion('a@yaho.com'), 'a@yahoo.com');
  assert.equal(emailTypoSuggestion('a@outloook.com'), 'a@outlook.com');
  assert.equal(emailTypoSuggestion('a@example.cmo'), 'a@example.com');
  assert.equal(emailTypoSuggestion('a@gmail.com'), null);
  assert.equal(emailTypoSuggestion('a@example.com'), null);
  // النطاق متبقاش مقترح (مفيش غلط)
  assert.equal(emailIssue('student@example.com'), null);
});

test('الإيميل: التنضيف (trim + حروف صغيرة)', () => {
  assert.equal(normalizeEmail('  Student@Example.COM '), 'student@example.com');
});

test('التليفون: أرقام مصر (موبايل + أرضي) بتتقبل', () => {
  for (const ok of [
    '01012345678',
    '01112345678',
    '01212345678',
    '01512345678',
    '010 1234 5678',
    '010-1234-5678',
    '+201012345678',
    '00201012345678',
    '201012345678',
    '0223456789',
    '01012345678'
  ]) {
    assert.equal(phoneIssue(ok), null, ok);
    assert.equal(isValidPhone(ok), true, ok);
  }
});

test('التليفون: الأرقام الغلط بترفض بسبب واضح', () => {
  assert.equal(phoneIssue(''), 'empty');
  assert.equal(phoneIssue('12345'), 'length');
  assert.equal(phoneIssue('0101234567890123456'), 'length');
  assert.equal(phoneIssue('010abc45678'), 'format');
  assert.equal(phoneIssue('0101234567'), 'length');     // ناقص رقم
  assert.equal(phoneIssue('010123456789'), 'length');   // زيادة رقم
  assert.equal(phoneIssue('01912345678'), 'prefix');    // بادئة مش موجودة في مصر
  assert.equal(phoneIssue('07012345678'), 'prefix');    // مش موبايل مصري
  assert.equal(phoneIssue('+0123456789'), 'prefix');    // كود دولة بيبدأ بصفر
  assert.equal(isValidPhone('0101234567890123456'), false);
});

test('التليفون: الأرقام العربية (٠١٢) بتتحول وتقبل', () => {
  assert.equal(toLatinDigits('٠١٢٣٤٥٦٧٨٩'), '0123456789');
  assert.equal(toLatinDigits('۰۱۲۳۴۵۶۷۸۹'), '0123456789'); // أرقام فارسية
  assert.equal(normalizePhone('٠١٠١٢٣٤٥٦٧٨'), '01012345678');
  assert.equal(phoneIssue('٠١٠١٢٣٤٥٦٧٨'), null);
  assert.equal(normalizePhone('0020 10 1234 5678'), '+201012345678');
});

test('رسائل الخطأ: عربي/إنجليزي + اقتراح التصحيح', () => {
  const typo = contactError('typo', 'email', true, 'student@gmial.com');
  assert.match(typo.text, /gmail\.com/);
  assert.equal(typo.suggestion, 'student@gmail.com');

  const typoEn = contactError('typo', 'email', false, 'student@gmial.com');
  assert.match(typoEn.text, /gmail\.com/);

  const phone = contactError('prefix', 'phone', true, '07012345678');
  assert.match(phone.text, /010/);
  assert.equal(phone.suggestion, null);

  const empty = contactError('empty', 'email', true, '');
  assert.match(empty.text, /البريد/);
});

test('كل الشاشات بتستخدم نفس القاعدة (مفيش نسختين مختلفتين)', () => {
  const samples = [
    'student@example.com',
    'student@gmial.com',
    'student@example',
    'a@b.co'
  ];
  for (const s of samples) {
    assert.equal(regEmail(s), isValidEmail(s), `registration vs contact: ${s}`);
    assert.equal(parentEmail(s), isValidEmail(s), `parentAccount vs contact: ${s}`);
  }
  const phones = ['01012345678', '+201012345678', '12345', '07012345678'];
  for (const p of phones) {
    assert.equal(regPhone(p), isValidPhone(p), `registration vs contact: ${p}`);
    assert.equal(parentPhone(p), isValidPhone(p), `parentAccount vs contact: ${p}`);
  }
});
