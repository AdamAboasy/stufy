/**
 * عقد التحقق من بيانات التواصل + قواعد الموبايل.
 * ====================================================
 * الفكرة: أي حد بيدخل إيميل أو رقم تليفون لازم يمرّ على **نفس** التحقق،
 * في كل الشاشات (طالب/ولي أمر/مدرس/أدمن) وعلى السيرفر كمان. لو شاشة
 * كتبت لنفسها regex خاص، هتبقى القاعدة بتتغيّر من غير ما حد ياخد باله —
 * فبنقفل ده هنا.
 *
 * وقواعد الموبايل: مساحة لمس ٤٤px على الأقل، وحجم خط ١٦px على الموبايل
 * (عشان iOS ما يعملش زووم تلقائي لما تدوس الخانة).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const read = (file: string): string => readFileSync(file, 'utf8');

/** كل ملفات المكوّنات (tsx) */
const componentFiles = (): string[] => {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (name.endsWith('.tsx')) out.push(full);
    }
  };
  walk('src/components');
  return out;
};

test('كل خانة إيميل/تليفون في التطبيق بتستخدم الخانة المشتركة', () => {
  const offenders: string[] = [];
  for (const file of componentFiles()) {
    if (file.endsWith('src/components/ui/ContactField.tsx')) continue;
    const src = read(file);
    // الخانة الوحيدة المسموح بيها برّه المكوّن المشترك هي إيميل للعرض فقط
    const emailInputs = src.match(/type="email"/g) ?? [];
    const telInputs = src.match(/type="tel"/g) ?? [];
    if (emailInputs.length || telInputs.length) {
      const readOnly = /type="email"[\s\S]{0,200}readOnly/.test(src);
      if (!readOnly) offenders.push(`${file}: email=${emailInputs.length} tel=${telInputs.length}`);
    }
  }
  assert.deepEqual(offenders, [], 'حقول إيميل/تليفون برّه الخانة المشتركة');
});

test('مفيش شاشة بتعمل تحقق خاص بالإيميل/التليفون (regex محلية)', () => {
  const offenders: string[] = [];
  for (const file of [...componentFiles(), 'src/lib/registration.ts', 'src/lib/parentAccount.ts', 'src/lib/invites.ts', 'src/lib/teacherInvites.ts']) {
    const src = read(file);
    // regex فيها @ أو شرط أرقام — لازم تجيب من lib/contact
    if (/\\s\*@|@\[\\s@\]|\^\\d\{10|\+?\\d\{10,15\}/.test(src)) {
      offenders.push(file);
    }
  }
  assert.deepEqual(offenders, [], 'تحقق مكرر لازم يتشال من lib/contact');
});

test('التسجيل وطلب ولي الأمر بيستخدموا نفس قاعدة lib/contact', () => {
  const registration = read('src/lib/registration.ts');
  const parentAccount = read('src/lib/parentAccount.ts');
  assert.match(registration, /from '\.\/contact\.ts'/);
  assert.match(parentAccount, /from '\.\/contact\.ts'/);
  // الصفحة الأولى من lib/contact هي مصدر الحقيقة
  const contact = read('src/lib/contact.ts');
  assert.match(contact, /export const emailIssue/);
  assert.match(contact, /export const phoneIssue/);
});

test('الخانة المشتركة: تحقّق أثناء الكتابة + خطأ مقروء + مساحات لمس', () => {
  const src = read('src/components/ui/ContactField.tsx');
  assert.match(src, /onBlur=\{\(\) => setTouched\(true\)\}/, 'التحقق بيبدأ بعدBlur');
  assert.match(src, /aria-invalid/, 'aria-invalid');
  assert.match(src, /role="alert"/, 'الخطأ مقروء لقارئ الشاشة');
  assert.match(src, /aria-describedby/, 'الخطأ مربوط بالخانة');
  assert.match(src, /text-base sm:text-sm/, 'خط ١٦px على الموبايل');
  assert.match(src, /min-h-\[44px\]/, 'مساحة لمس ٤٤px لزرار التصحيح');
  assert.match(src, /emailIssue\(value\)/);
  assert.match(src, /phoneIssue\(value\)/);
});

test('شاشات البيانات على الموبايل: الحقول نص كبير والتبديل بين «الطالب/ولي الأمر» ٤٤px', () => {
  // كل خانة إيميل/تليفون لازم تاخد min-h-44 أو تاخده من الـCSS العام
  const css = read('src/index.css');
  assert.match(css, /input:not\(\[type='checkbox'\]\)[\s\S]*?min-height: 44px/);
  assert.match(css, /@media \(max-width: 767px\)[\s\S]*?font-size: 16px !important/);
  // مودال الرسائل: مبدّل المرسل ومبدّل الجنس مساحة لمس ٤٤px
  const modal = read('src/components/admin/SendMessageModal.tsx');
  const switches = modal.match(/min-h-\[44px\] px-3 text-xs font-bold transition-colors/g) ?? [];
  assert.ok(switches.length >= 4, 'مبدّلات المودال لازم ٤٤px');
});

test('شاشات ولي الأمر: أزرار الخروج مساحة لمس ٤٤px', () => {  for (const file of [
    'src/components/parent/ParentSetupPage.tsx',
    'src/components/parent/ParentInviteRedeemPage.tsx',
    'src/components/parent/ParentVerifyEmailPage.tsx'
  ]) {
    const src = read(file);
    assert.ok(
      !/inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-50/.test(src),
      `${file}: زر صغير`
    );
  }
});

test('قواعد Firestore: الإيميل/التليفون بيتشيكوا قبل ما يتخزّنوا', () => {
  const rules = read('firestore.rules');
  // دعوة ولي الأمر: إيميل بالشكل الصح + تليفون أرقام
  assert.match(rules, /request\.resource\.data\.email\.matches\('\^\[\^@ \]\+@\[\^@ \]\+\[\.\]\[\^@ \]\{2,\}\$'\)/);
  assert.match(rules, /request\.resource\.data\.phone\.matches\('\^\(\[\+\]\?\[0-9\]\{10,15\}\)\?\$'\)/);
  // ملف الطالب: رقم التليفون أرقام بس
  assert.match(rules, /request\.resource\.data\.phoneNumber\.matches/);
});
