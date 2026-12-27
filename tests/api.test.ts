import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createSign } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-ignore — ملفات .mjs بتاعة Vercel
import { evaluateCaptcha, verifyCaptchaToken } from '../api/_lib/captcha.ts';
// @ts-ignore
import { sanitizeRegistration, buildRegistrationEmail } from '../api/_lib/notify.ts';
// @ts-ignore
import { verifyIdToken } from '../api/_lib/idtoken.ts';

test('evaluateCaptcha needs success, same action and score >= 0.5', () => {
  assert.equal(evaluateCaptcha({ success: true, score: 0.9, action: 'login' }, { action: 'login' }), true);
  assert.equal(evaluateCaptcha({ success: true, score: 0.3, action: 'login' }, { action: 'login' }), false);
  assert.equal(evaluateCaptcha({ success: true, score: 0.9, action: 'register' }, { action: 'login' }), false);
  assert.equal(evaluateCaptcha({ success: false }, { action: 'login' }), false);
  assert.equal(evaluateCaptcha(null, {}), false);
});

test('verifyCaptchaToken skips without a secret and rejects without a token', async () => {
  assert.deepEqual(await verifyCaptchaToken('x', 'login', {}), { ok: true, skipped: true });
  assert.equal((await verifyCaptchaToken('', 'login', { RECAPTCHA_SECRET_KEY: 's' })).ok, false);
  const fake = async () => ({ json: async () => ({ success: true, score: 0.9, action: 'login' }) });
  assert.equal((await verifyCaptchaToken('tok', 'login', { RECAPTCHA_SECRET_KEY: 's' }, fake as never)).ok, true);
});

test('في الإنتاج: مفتاح عام من غير سري = يفشل (مش يعدّي من غير تحقق)', async () => {
  // نشر production فيه المفتاح العام بس ناقصه السري: ده أخطر من إن CAPTCHA
  // مش متظبّط أصلاً، فالنظام لازم يرجّع «مش مظبوط» بدل ما يعدّي.
  const prod = { VERCEL_ENV: 'production', VITE_RECAPTCHA_SITE_KEY: 'site-key' };
  assert.deepEqual(await verifyCaptchaToken('tok', 'register', prod), {
    ok: false,
    error: 'captcha-not-configured'
  });
  // من غير مفتاح عام خالص: النشر مش بيستخدم CAPTCHA أصلاً — بنعدّي زي الأول.
  assert.deepEqual(
    await verifyCaptchaToken('tok', 'register', { VERCEL_ENV: 'production' }),
    { ok: true, skipped: true }
  );
  // الـpreview ما بيقفش بسبب خطأ إعداد في الإنتاج.
  assert.deepEqual(
    await verifyCaptchaToken('tok', 'register', { VERCEL_ENV: 'preview', VITE_RECAPTCHA_SITE_KEY: 'site-key' }),
    { ok: true, skipped: true }
  );
});

const good = {
  nameAr: 'أحمد علي', nameEn: 'Ahmed Ali', gender: 'male', phone: '01012345678', email: 'A@x.com',
  stageLabel: 'تالتة ثانوي', pathLabel: 'علمي علوم', hours: 4, plan: 'Pro', months: 3, price: 90
};

test('sanitizeRegistration validates and cleans', () => {
  const r = sanitizeRegistration(good);
  assert.equal(r.email, 'a@x.com');
  assert.equal(sanitizeRegistration({ ...good, phone: '12' }), null);
  assert.equal(sanitizeRegistration({ ...good, hours: 11 }), null);
  assert.equal(sanitizeRegistration({ ...good, plan: 'Gold' }), null);
  assert.equal(sanitizeRegistration({ ...good, nameEn: '' }), null);
  assert.equal(sanitizeRegistration({ ...good, nameAr: 'x\ny'.repeat(100) }).nameAr.includes('\n'), false);
  // الإيميل/التليفون: نفس قاعدة الشاشات (نطاق غلط أو رقم غلط ⇒ 400)
  assert.equal(sanitizeRegistration({ ...good, email: 'a@gmial.com' }), null);
  assert.equal(sanitizeRegistration({ ...good, email: 'no-at-sign.com' }), null);
  assert.equal(sanitizeRegistration({ ...good, phone: '07012345678' }), null);
  assert.equal(sanitizeRegistration({ ...good, phone: '+201012345678' })?.phone, '+201012345678');
});

test('registration email lists every detail', () => {
  const m = buildRegistrationEmail(sanitizeRegistration(good));
  for (const s of ['أحمد علي', 'Ahmed Ali', '01012345678', 'a@x.com', 'تالتة ثانوي', 'علمي علوم', 'Pro', '90']) {
    assert.ok(m.text.includes(s), s);
  }
  assert.ok(m.subject.includes('Pro'));
});

test('verifyIdToken accepts a valid signature and rejects tampering', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'idt-'));
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(dir, 'k.pem'), '-out', join(dir, 'c.pem'), '-subj', '/CN=t', '-days', '2'], { stdio: 'ignore' });
  } catch {
    return; // openssl مش موجود — نتخطى
  }
  const key = readFileSync(join(dir, 'k.pem'), 'utf8');
  const cert = readFileSync(join(dir, 'c.pem'), 'utf8');
  const now = Date.now();
  const sec = Math.floor(now / 1000);
  const mk = (over: Record<string, unknown> = {}) => {
    const h = Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'k1' })).toString('base64url');
    const p = Buffer.from(JSON.stringify({ aud: 'proj', iss: 'https://securetoken.google.com/proj', sub: 'u1', email: 'a@x.com', iat: sec - 10, exp: sec + 3000, ...over })).toString('base64url');
    const sig = createSign('RSA-SHA256').update(`${h}.${p}`).sign(key).toString('base64url');
    return `${h}.${p}.${sig}`;
  };
  const fakeFetch = async () => ({ ok: true, json: async () => ({ k1: cert }) });
  const ok = await verifyIdToken(mk(), 'proj', fakeFetch, now);
  assert.deepEqual(ok, { ok: true, uid: 'u1', email: 'a@x.com' });
  assert.equal((await verifyIdToken(mk({ aud: 'other' }), 'proj', fakeFetch, now)).ok, false);
  assert.equal((await verifyIdToken(mk({ exp: sec - 5 }), 'proj', fakeFetch, now)).ok, false);
  const t = mk();
  const tampered = t.replace(/\.[^.]+\./, '.' + Buffer.from(JSON.stringify({ aud: 'proj', iss: 'https://securetoken.google.com/proj', sub: 'evil', exp: sec + 3000, iat: sec })).toString('base64url') + '.');
  assert.equal((await verifyIdToken(tampered, 'proj', fakeFetch, now)).ok, false);
  assert.equal((await verifyIdToken('abc', 'proj', fakeFetch, now)).ok, false);
});
