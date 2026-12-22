import test from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore — ملفات api/_lib زي ما هي (نفس أسلوب tests/api.test.ts)
import {
  sanitizeMessage,
  sanitizeTo,
  isEmail,
  escapeHtml,
  buildStudentMessage,
  buildParentMessage
} from '../api/_lib/message.ts';
import { whatsappIntlPhone, whatsappChatUrl, whatsappCanChat } from '../src/lib/whatsapp';

// محارف مبنية بـfromCharCode عشان الملف يفضل نص ASCII نظيف من غير
// escapes ممكن تتحول لمحارف خام في الكتابة
const NL = String.fromCharCode(10);
const TAB = String.fromCharCode(9);
const BEL = String.fromCharCode(7);
const RLE = String.fromCharCode(0x202b);

test('sanitizeMessage: نظيف وضمن حدود 2000 حرف', () => {
  assert.equal(sanitizeMessage('  مرحبا بك  '), 'مرحبا بك');
  // سطور وتبويب مسموحين
  assert.equal(sanitizeMessage(`سطر1${NL}سطر2${TAB}منطقي`), `سطر1${NL}سطر2${TAB}منطقي`);
  // محارف تحكم (BEL) واتجاهات مخفية (RLE) بتتشال
  assert.equal(sanitizeMessage(`أب${BEL}ك`), 'أبك');
  assert.equal(sanitizeMessage(`أ${RLE}ب ك`), 'أب ك');
  // فاضي أو مسافات بس → null
  assert.equal(sanitizeMessage(''), null);
  assert.equal(sanitizeMessage(`   ${NL}  `), null);
  assert.equal(sanitizeMessage(null), null);
  assert.equal(sanitizeMessage(undefined), null);
  // فوق الحد → null، وعند الحد بالظبط → مقبول
  assert.equal(sanitizeMessage('x'.repeat(2001)), null);
  assert.equal(sanitizeMessage('x'.repeat(2000))?.length, 2000);
  // أرقام غريبة → نص
  assert.equal(sanitizeMessage(123), '123');
});

test('sanitizeTo: قيم مغلقة بس', () => {
  assert.equal(sanitizeTo('student'), 'student');
  assert.equal(sanitizeTo('parent'), 'parent');
  assert.equal(sanitizeTo('admin'), null);
  assert.equal(sanitizeTo(''), null);
  assert.equal(sanitizeTo(null), null);
  assert.equal(sanitizeTo(['student']), null);
});

test('isEmail: شكل الإيميل', () => {
  assert.equal(isEmail('a@x.com'), true);
  assert.equal(isEmail('student.name+tag@mail.example.co'), true);
  assert.equal(isEmail('nope'), false);
  assert.equal(isEmail('a@b'), false);
  assert.equal(isEmail('a b@c.com'), false);
  assert.equal(isEmail(`a@${'x'.repeat(250)}.com`), false);
});

test('escapeHtml: بيقيس أي HTML في نص الرسالة', () => {
  assert.equal(escapeHtml('<b>&"x"</b>'), '&lt;b&gt;&amp;&quot;x&quot;&lt;/b&gt;');
  assert.equal(escapeHtml("ali's"), 'ali&#39;s');
});

test('buildStudentMessage: تحية بالاسم والنص زي ما هو + ترميز HTML', () => {
  const body = `عنوان <مهم>${NL}سطر تاني`;
  const m = buildStudentMessage('أحمد', body);
  assert.ok(m.subject.includes('SSP'));
  assert.ok(m.text.includes('أهلاً أحمد،'));
  assert.ok(m.text.includes(body));
  assert.ok(m.html.includes('أهلاً أحمد،'));
  assert.ok(m.html.includes(`عنوان &lt;مهم&gt;<br/>سطر تاني`));
  assert.ok(!m.html.includes('<مهم>'));
  // من غير اسم → تحية عامة
  assert.ok(buildStudentMessage('', 'رسالة').text.includes('أهلاً بك،'));
});

test('buildParentMessage: تحية ولي الأمر', () => {
  const m = buildParentMessage('رسالة الاختبارات');
  assert.ok(m.text.includes('عزيزي ولي الأمر،'));
  assert.ok(m.text.includes('رسالة الاختبارات'));
  assert.ok(m.html.includes('عزيزي ولي الأمر،'));
  assert.ok(m.html.includes('فريق SSP'));
});

test('whatsappIntlPhone: صيغة wa.me من أرقام مصرية ودولية', () => {
  assert.equal(whatsappIntlPhone('01012345678'), '201012345678');
  assert.equal(whatsappIntlPhone('+20 100 123 4567'), '201001234567');
  assert.equal(whatsappIntlPhone('00201001234567'), '201001234567');
  assert.equal(whatsappIntlPhone('1012345678'), '201012345678');
  assert.equal(whatsappIntlPhone('+2011234567890'), '2011234567890');
  // رقم أجنبي محفوظ بـ+ → أرقامه زي ما هي
  assert.equal(whatsappIntlPhone('+447911123456'), '447911123456');
  // أرقام عربية (٠١٢…) ومسافات/شرطات — تنظيف زي حفظ التسجيل
  assert.equal(whatsappIntlPhone('٠١٠١٢٣٤٥٦٧٨'), '201012345678');
  assert.equal(whatsappIntlPhone('010 123-4567'), '20101234567');
  // فاضي/غريب → فاضي (ماينكسرش) — ورقم قصير مايتفتحش (canChat بيرفضه)
  assert.equal(whatsappIntlPhone(''), '');
  assert.equal(whatsappIntlPhone('abc'), '');
  assert.equal(whatsappCanChat('٠١٢'), false);
});

test('whatsappChatUrl وwhatsappCanChat', () => {
  const url = whatsappChatUrl('01012345678', 'أهلاً، كيفك؟');
  assert.ok(url.startsWith('https://wa.me/201012345678?text='));
  assert.ok(url.includes(encodeURIComponent('أهلاً، كيفك؟')));
  assert.equal(whatsappCanChat('01012345678'), true);
  assert.equal(whatsappCanChat(''), false);
  assert.equal(whatsappCanChat('12345'), false);
});
