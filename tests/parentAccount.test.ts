import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  INVITE_DAYS,
  cleanPhone,
  emptyParentDraft,
  firstParentError,
  formatInviteCode,
  inviteExpired,
  inviteMessage,
  invitePending,
  isArabicName,
  isLatinName,
  isValidEmail,
  isValidPhone,
  needsParentSetup,
  normalizeInviteCode,
  parentAuthErrorText,
  parentDisplayName,
  parentInviteFrom,
  randomInviteBody,
  whatsappShareUrl,
  type ParentDraft
} from '../src/lib/parentAccount.ts';
import type { Student } from '../src/types/index.ts';

const DAY = 24 * 3600 * 1000;
const now = new Date('2026-12-18T10:00:00Z').getTime();
const iso = (offsetDays: number) => new Date(now + offsetDays * DAY).toISOString();

const good: ParentDraft = {
  nameAr: 'محمد أحمد علي',
  nameEn: 'Mohamed Ahmed Ali',
  phone: '010 1234 5678',
  email: 'Parent@Example.COM'
};

const student = (extra: Partial<Student> = {}): Student =>
  ({ id: 'stu1', subscriptionPlan: 'Elite', subscriptionExpiryDate: iso(20), activationHistory: [], ...extra } as Student);

const invite = (extra = {}) => ({
  code: 'PAR-AAAA-BBBB-CCCC-DDDD',
  email: 'parent@example.com',
  nameAr: 'محمد',
  nameEn: 'Mohamed',
  phone: '01012345678',
  status: 'pending' as const,
  createdAt: iso(0),
  ...extra
});

/* ---------------- validation ---------------- */

test('a complete parent form passes — and it carries no password at all', () => {
  assert.equal(firstParentError(good), null);
  assert.deepEqual(Object.keys(emptyParentDraft()).sort(), ['email', 'nameAr', 'nameEn', 'phone']);
});

test('Arabic name field only accepts Arabic letters, English field only Latin', () => {
  assert.equal(isArabicName('محمد أحمد'), true);
  assert.equal(isArabicName('Mohamed'), false);
  assert.equal(isArabicName('محمد Ahmed'), false);
  assert.equal(isLatinName('Mohamed Ahmed'), true);
  assert.equal(isLatinName('محمد'), false);
  assert.equal(firstParentError({ ...good, nameAr: 'Mohamed' }), 'nameAr');
  assert.equal(firstParentError({ ...good, nameEn: 'محمد' }), 'nameEn');
  assert.equal(firstParentError({ ...good, nameAr: '   ' }), 'nameAr');
});

test('phone and email follow the same rules as student registration', () => {
  assert.equal(isValidPhone('01012345678'), true);
  assert.equal(isValidPhone('+201012345678'), true);
  assert.equal(isValidPhone('010 1234 5678'), true);
  assert.equal(cleanPhone('010 1234-5678'), '01012345678');
  assert.equal(isValidPhone('12345'), false);
  assert.equal(isValidPhone('0101234567890123456'), false);
  assert.equal(isValidEmail('parent@example.com'), true);
  assert.equal(isValidEmail('parent@example'), false);
  assert.equal(firstParentError({ ...good, phone: '123' }), 'phone');
  assert.equal(firstParentError({ ...good, email: 'nope' }), 'email');
});

test('an empty draft reports the first missing field, in form order', () => {
  assert.equal(firstParentError(emptyParentDraft()), 'nameAr');
});

/* ---------------- invite code ---------------- */

test('the code reads as PAR-XXXX-XXXX-XXXX-XXXX with no look-alike characters', () => {
  const body = randomInviteBody(size => new Uint8Array(size).fill(3));
  const code = formatInviteCode(body);
  assert.match(code, /^PAR-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.equal(/[01OI]/.test(code.slice(4)), false);
});

test('a code typed by hand, pasted with spaces, or lower case all normalise the same', () => {
  const canonical = 'PAR-ABCD-EFGH-JKLM-NPQR';
  assert.equal(normalizeInviteCode('par-abcd-efgh-jklm-npqr'), canonical);
  assert.equal(normalizeInviteCode('  PAR ABCD EFGH JKLM NPQR '), canonical);
  assert.equal(normalizeInviteCode('ABCDEFGHJKLMNPQR'), canonical);
  assert.equal(normalizeInviteCode('PAR-ABCD'), null);
  assert.equal(normalizeInviteCode(''), null);
});

test('a random body is 16 characters drawn from the alphabet', () => {
  const bytes = new Uint8Array(16).map((_, i) => i * 7 + 1);
  const body = randomInviteBody(() => bytes);
  assert.equal(body.length, 16);
  assert.match(body, /^[A-Z0-9]{16}$/);
});

/* ---------------- the link written to the student doc ---------------- */

test('the stored invite carries the code and parent details, never a password', () => {
  const stored = parentInviteFrom(good, 'PAR-AAAA-BBBB-CCCC-DDDD', new Date('2026-12-18T10:00:00Z'));
  assert.deepEqual(stored, {
    code: 'PAR-AAAA-BBBB-CCCC-DDDD',
    email: 'parent@example.com',
    nameAr: 'محمد أحمد علي',
    nameEn: 'Mohamed Ahmed Ali',
    phone: '01012345678',
    status: 'pending',
    createdAt: '2026-12-18T10:00:00.000Z'
  });
  assert.equal(Object.keys(stored).some(k => /pass/i.test(k)), false);
});

test('parent display name follows the app language, with a fallback', () => {
  assert.equal(parentDisplayName('محمد', 'Mohamed', true), 'محمد');
  assert.equal(parentDisplayName('محمد', 'Mohamed', false), 'Mohamed');
  assert.equal(parentDisplayName('محمد', '', false), 'محمد');
});

/* ---------------- the gate ---------------- */

test('only a live Elite student without an invite needs the page', () => {
  assert.equal(needsParentSetup(student(), now), true);
  assert.equal(needsParentSetup(student({ parentInvite: null }), now), true);
  assert.equal(needsParentSetup(student({ parentInvite: invite() }), now), false);
});

test('the invite stays «done» even if the parent never accepts', () => {
  // الحالة pending معناها ولي الأمر لسه ما فتحش حسابه — والطالب مكمّل عادي
  assert.equal(needsParentSetup(student({ parentInvite: invite({ status: 'pending' }) }), now), false);
});

test('students on other plans never see the page, and an expired Elite is treated as Free', () => {
  assert.equal(needsParentSetup(student({ subscriptionPlan: 'Pro' }), now), false);
  assert.equal(needsParentSetup(student({ subscriptionPlan: 'Elite VIP' }), now), false);
  assert.equal(needsParentSetup(student({ subscriptionPlan: 'Free' }), now), false);
  assert.equal(needsParentSetup(student({ subscriptionExpiryDate: iso(-1) }), now), false);
  assert.equal(needsParentSetup(null, now), false);
});

test('showing the gate never changes the plan or the profile', () => {
  const before = student();
  needsParentSetup(before, now);
  assert.equal(before.subscriptionPlan, 'Elite');
  assert.equal(before.parentInvite, undefined);
});

/* ---------------- invite state ---------------- */

test('only a pending invite still needs the parent', () => {
  assert.equal(invitePending({ status: 'pending' }), true);
  assert.equal(invitePending({}), true);
  assert.equal(invitePending({ status: 'redeemed' }), false);
  assert.equal(invitePending({ status: 'revoked' }), false);
  assert.equal(invitePending(null), false);
});

test('an invite expires after the documented window', () => {
  assert.equal(inviteExpired(iso(1), now), false);
  assert.equal(inviteExpired(iso(-1), now), true);
  assert.equal(inviteExpired(undefined, now), false);
  assert.equal(INVITE_DAYS, 30);
});

/* ---------------- delivery ---------------- */

test('the WhatsApp message carries the code and tells the parent to set their own password', () => {
  const ar = inviteMessage('PAR-AAAA-BBBB-CCCC-DDDD', 'يوسف', 'محمد', true);
  assert.match(ar, /PAR-AAAA-BBBB-CCCC-DDDD/);
  assert.match(ar, /يوسف/);
  assert.match(ar, /كلمة مرورك/);
  const en = inviteMessage('PAR-AAAA-BBBB-CCCC-DDDD', 'Youssef', 'Mohamed', false);
  assert.match(en, /PAR-AAAA-BBBB-CCCC-DDDD/);
  assert.match(en, /your own password/);
});

test('the share link is a plain WhatsApp share with an encoded body', () => {
  const url = whatsappShareUrl('كود PAR-AAAA');
  assert.match(url, /^https:\/\/wa\.me\/\?text=/);
  assert.equal(decodeURIComponent(url.split('text=')[1]), 'كود PAR-AAAA');
});

/* ---------------- error text ---------------- */

test('invite errors are readable in both languages', () => {
  assert.match(parentAuthErrorText('invite-invalid', true), /الكود/);
  assert.match(parentAuthErrorText('invite-invalid', false), /code/i);
  assert.match(parentAuthErrorText('invite-redeemed', true), /اتستخدم/);
  assert.match(parentAuthErrorText('permission-denied', true), /قواعد/);
  assert.equal(parentAuthErrorText('auth/weird-thing', true), 'auth/weird-thing');
});
