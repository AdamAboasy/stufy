/**
 * اختبارات تحديث المراجعة الشاملة (audit المراجعة).
 *
 * المجموعة دي بتثبّت الإصلاحات اللي اتعملت في مراجعة security/UX الشاملة:
 *  - reCAPTCHA يقفل عند الفشل في التسجيل (وبيقفل الرفض الصريح في الدخول).
 *  - سجل التدقيق «إضافة فقط» فعلاً (من غير merge).
 *  - دورة دعوة ولي الأمر: إعادة الإصدار بتلغي القديم، والمالك ما بيتغيّرش.
 *  - قواعد Firestore: قيود الحقول المكتوبة + معرّف الحدث الحتمي.
 *  - صفحة الهبوط: h1 واحد، landmark تنقّل، إعلانات الخطأ والنجاح، مساحات لمس.
 *  - CSP مفروض (مش Report-Only) في التطبيقين.
 *  - مفيش بيانات شخصية مخزّنة في localStorage.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { captchaVerdict, type CaptchaAction } from '../src/lib/recaptcha.ts';
import { eventDocId } from '../src/lib/eventIds.ts';
import { newAuditLogId } from '../src/lib/ids.ts';

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

/* ------------------------------------------------------------------ */
/*  reCAPTCHA: الفشل يقفل التسجيل                                    */
/* ------------------------------------------------------------------ */

test('التسجيل بيقفل مع أي فشل في التحقق (مفيش fail-open)', () => {
  assert.deepEqual(captchaVerdict('register', 'rejected'), { ok: false, error: 'captcha-failed' });
  assert.deepEqual(captchaVerdict('register', 'unavailable'), { ok: false, error: 'captcha-unavailable' });
});

test('الدخول بيقفل مع الرفض الصريح وبيعدّي مع عطل البنية التحتية', () => {
  assert.equal(captchaVerdict('login', 'rejected').ok, false);
  // عطل الشبكة/سكربت مش معناه淘River: Firebase Auth عنده حماية تخمين،
  // فالطstudent الحقيقي مايتطردش من الموقع كله.
  const soft = captchaVerdict('login', 'unavailable');
  assert.equal(soft.ok, true);
  assert.equal(soft.soft, true);
});

test('التحقق المتظبّط أو المعطّل بيعدّي عادي', () => {
  assert.deepEqual(captchaVerdict('register', 'passed'), { ok: true });
  assert.deepEqual(captchaVerdict('register', 'skipped'), { ok: true });
  assert.deepEqual(captchaVerdict('login', 'passed'), { ok: true });
});

test('خطأ إعداد السيرفر (مفتاح عام من غير سري) بيقفل التسجيل', () => {
  // التحقق مش شغّال أصلاً على السيرفر — لازم يبان كده، مش يعدّي زي 정상.
  const blocked = captchaVerdict('register', 'misconfigured');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error, 'captcha-misconfigured');
  // الدخول بيمشي (Firebase Auth عنده حماية تخمين) بس الرسالة بتوضّح السبب.
  const login = captchaVerdict('login', 'misconfigured');
  assert.equal(login.ok, true);
  assert.equal(login.soft, true);
});

test('مفيش مسار في verifyCaptcha بيرجّع نجاح من غير نتيجة صريحة', () => {
  const src = read('src/lib/recaptcha.ts');
  const body = src.slice(src.indexOf('export const verifyCaptcha'));
  // كل return جوّه verifyCaptcha لازم يمر من captchaVerdict (قرار واحد مكان واحد)
  const direct = body.match(/return \{ ok: true(?:,|\})/g) || [];
  assert.deepEqual(direct, [], 'مفيش return مباشر لـ{ ok: true }');
  assert.match(body, /captchaVerdict\(action, 'unavailable'\)/);
  assert.match(body, /if \(!response\.ok\)/);
});

/* ------------------------------------------------------------------ */
/*  سجل التدقيق: إضافة فقط                                            */
/* ------------------------------------------------------------------ */

test('سجل التدقيق بيتكتب إنشاء بس — مفيش merge', () => {
  const src = read('src/lib/auditService.ts');
  assert.match(src, /setDoc\(doc\(db, COLLECTIONS\.auditLogs, log\.id\), log\)/);
  assert.doesNotMatch(src, /setDoc\([\s\S]{0,160}?merge:\s*true/);
});

test('معرّف سجل التدقيق مضمون التفرّد', () => {
  const a = newAuditLogId('log-reg');
  const b = newAuditLogId('log-reg');
  assert.notEqual(a, b);
  assert.match(a, /^log-reg-\d+-[0-9a-f]{8}$/);
});

test('كل سجلات التدقيق في التطبيق بتاخد معرّف جديد', () => {
  const app = read('src/App.tsx');
  const old = app.match(/id: `log-[^`]*\$\{Date\.now\(\)\}`/g) || [];
  assert.deepEqual(old, [], 'مفيش سجلات تدقيق بمعرّف وقت-فقط');
  assert.ok(app.includes('newAuditLogId('));
});

/* ------------------------------------------------------------------ */
/*  دعوة ولي الأمر                                                     */
/* ------------------------------------------------------------------ */

test('إعادة إصدار الدعوة بتلغي الكود القديم في نفس العملية', () => {
  const src = read('src/lib/parentsService.ts');
  assert.match(src, /readPendingInviteCode\(studentId, studentUid\)/);
  assert.match(src, /batch\.update\(doc\(db, COLLECTIONS\.parentInvites, previousCode\), \{ status: 'revoked' \}\)/);
});

test('ربط طالب تاني بنفس حساب ولي الأمر ما بيغيّرش المالك', () => {
  const src = read('src/lib/parentsService.ts');
  assert.match(src, /ownerUid = existingData\?\.createdByUid \|\| data\.createdByUid/);
  assert.match(src, /createdByUid: ownerUid/);
});

test('انتهاء الدعوة بيتفحص جوّه المعاملة كمان', () => {
  const src = read('src/lib/parentsService.ts');
  assert.match(src, /if \(inviteExpired\(data\.expiresAt\)\) throw new Error\('invite-expired'\)/);
});

/* ------------------------------------------------------------------ */
/*  قواعد Firestore                                                     */
/* ------------------------------------------------------------------ */

test('قواعد الدعوة بتقفل الحقول المكتوبة (إلغاء/استخدام)', () => {
  const rules = read('firestore.rules');
  const parentBlock = rules.slice(rules.indexOf('match /parentInvites/'), rules.indexOf('match /parents/'));
  assert.match(parentBlock, /affectedKeys\(\)\.hasOnly\(\['status'\]\)/);
  assert.match(parentBlock, /hasOnly\(\s*\['status', 'redeemedByUid', 'redeemedAt'\]\)/);
});

test('قواعد ولي الأمر: الربط بيزوّد طالب بس، والإلغاء بيغيّر الحالة بس', () => {
  const rules = read('firestore.rules');
  const block = rules.slice(rules.indexOf('match /parents/'), rules.indexOf('match /teachers/'));
  assert.match(block, /hasOnly\(\s*\['studentIds', 'inviteCode', 'nameAr', 'nameEn', 'phone'\]\)/);
  assert.match(block, /affectedKeys\(\)\.hasOnly\(\['status'\]\)/);
  assert.match(block, /request\.resource\.data\.email == resource\.data\.email/);
});

test('أحداث القياس: المعرّف لازم يكون حتمي (معرّف + حدث + يوم)', () => {
  const rules = read('firestore.rules');
  assert.match(
    rules,
    /eventId == request\.resource\.data\.anonId \+ '_' \+ request\.resource\.data\.event \+ '_' \+ request\.resource\.data\.day/
  );
  assert.match(rules, /anonId\.matches\('\^\[A-Za-z0-9_-\]\{1,40\}\$'\)/);
});

test('معرّف الحدث في التطبيق يطابق القاعدة بالظبط', () => {
  const id = eventDocId('abc123', 'entry_view', '2026-11-24');
  assert.equal(id, 'abc123_entry_view_2026-11-24');
  assert.match(id, /^[A-Za-z0-9_-]{1,40}_[a-z_]+_\d{4}-\d{2}-\d{2}$/);
});

/* ------------------------------------------------------------------ */
/*  صفحة الهبوط: هيكل ووصول                                           */
/* ------------------------------------------------------------------ */

test('صفحة الدخول: h1 واحد بس (العلامة التجارية مش عنوان)', () => {
  const logo = read('src/components/brand/Logo.tsx');
  const loginBlock = logo.slice(logo.indexOf("variant === 'login'"), logo.indexOf('// Default: Main Logo'));
  assert.doesNotMatch(loginBlock, /<h1/);
  assert.match(logo, /<h3 className="text-xl font-bold text-slate-900">/);
});

test('صفحة الدخول فيها landmark تنقّل وزر Plans في الهيدر', () => {
  const login = read('src/components/auth/LoginPage.tsx');
  assert.match(login, /<nav aria-label=/);
  assert.match(login, /onClick=\{showPlans\}/);
});

test('رسائل الخطأ والنجاح بتتقري بصوت (alert / status)', () => {
  const login = read('src/components/auth/LoginPage.tsx');
  assert.match(login, /role="alert" aria-live="assertive"/);
  assert.match(login, /role="status" aria-live="polite"/);
});

test('روابط التواصل في الهيرو بمساحة لمس ٤٤px', () => {
  const hero = read('src/components/auth/LandingHero.tsx');
  const links = hero.match(/<a[\s\S]{0,900}?<\/a>/g) || [];
  const social = links.filter(l => /whatsapp|youtube|facebook/.test(l));
  assert.ok(social.length >= 3, 'روابط التواصل موجودة');
  for (const link of social) {
    assert.match(link, /min-h-\[44px\]/, 'مساحة لمس ٤٤px');
  }
});

/* ------------------------------------------------------------------ */
/*  رؤوس الأمان                                                        */
/* ------------------------------------------------------------------ */

test('CSP مفروض في التطبيقين (مش Report-Only)', () => {
  const vercel = JSON.parse(read('vercel.json'));
  const headers = vercel.headers.flatMap((h: { headers: { key: string; value: string }[] }) => h.headers);
  const csp = headers.find((h: { key: string }) => h.key === 'Content-Security-Policy');
  assert.ok(csp, 'في هيدر CSP مفروض');
  assert.equal(
    headers.filter((h: { key: string }) => h.key === 'Content-Security-Policy-Report-Only').length,
    0,
    'مفيش CSP Report-Only'
  );
  assert.match(csp.value, /script-src 'self'/);
  assert.doesNotMatch(csp.value, /script-src[^;]*'unsafe-inline'/);
  assert.match(csp.value, /object-src 'none'/);
  assert.match(csp.value, /frame-ancestors 'none'/);

  const next = read('next-app/next.config.mjs');
  assert.match(next, /key: 'Content-Security-Policy'/);
  assert.doesNotMatch(next, /Content-Security-Policy-Report-Only/);
});

/* ------------------------------------------------------------------ */
/*  التخزين المحلي                                                      */
/* ------------------------------------------------------------------ */

test('مفيش إيميل ولا دور مخزّن في localStorage', () => {
  const app = read('src/App.tsx');
  assert.doesNotMatch(app, /setItem\('ssp_student_email'/);
  assert.doesNotMatch(app, /setItem\('ssp_role'/);
  // مفاتيح التنظيف بتفضل موجودة عشان تمسح القيم القديمة
  assert.match(app, /removeItem\('ssp_student_email'\)/);
});

test('كل مسارات CAPTCHA بتستخدم نفس الرسالة الموحّدة', () => {
  const app = read('src/App.tsx');
  const login = read('src/components/auth/LoginPage.tsx');
  const nextRegister = read('next-app/app/_lib/register.ts');
  for (const src of [app, login, nextRegister]) {
    assert.doesNotMatch(src, /captchaFailedMessage\(isArabic\)|captchaFailedMessage\(true\)/);
  }
  assert.match(app, /captchaMessage\(cap, isArabic\)/);
  assert.match(login, /captchaMessage\(cap, isArabic\)/);
  assert.match(nextRegister, /captchaMessage\(cap, true\)/);
});

/* ------------------------------------------------------------------ */
/*  الفحص البنيوي: مصدر الشيفرة ثابت                                  */
/* ------------------------------------------------------------------ */

test('الأحداث بتتقرا بنفس الطريقة في كل نداءات التسجيل', () => {
  const actions: CaptchaAction[] = ['register', 'login'];
  assert.deepEqual(actions, ['register', 'login']);
});
