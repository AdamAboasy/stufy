import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planRequestUrl, supportMailtoUrl, SUPPORT_EMAIL } from '../src/lib/plans.ts';

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('share metadata is Arabic and present in the static HTML', () => {
  const html = read('index.html');
  assert.match(html, /property="og:title" content="SSP \| منهجك متقسم على قد وقتك"/);
  assert.match(html, /property="og:description" content="[^"]*مراجعة بعد 3 أيام/);
  assert.match(html, /property="og:image" content="https:\/\/study-psi-ashen\.vercel\.app\/brand\/og-image\.png"/);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  assert.equal((html.match(/name="description"/g) || []).length, 1);
});

test('share image is generated at build time from the embedded copy', () => {
  // الصورة الثنائية مش في الريبو، فالبناء بيولّدها من نسخة base64 نصية.
  // الاختبار بيتحقق من النسخة وخطوة التوليد بدل وجود الملف نفسه،
  // عشان يعدي على CI في نسخة نضيفة قبل البناء.
  const b64 = read('scripts/og-image.base64.txt').replace(/\s+/g, '');
  const png = Buffer.from(b64, 'base64');
  assert.ok(png.length > 10000, 'embedded share image should decode to a real file');
  assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'embedded share image should be a PNG');
  const postbuild = read('scripts/postbuild.ts');
  assert.match(postbuild, /og-image\.base64\.txt/);
  assert.match(postbuild, /brand', 'og-image\.png'/);
});

test('landing hero explains value, guardian gating, FAQ and support email', () => {
  const hero = read('src/components/auth/LandingHero.tsx');
  assert.match(hero, /منهجك متقسم على قد وقتك/);
  assert.match(hero, /حساب ولي الأمر والتقارير في باقة البطل/);
  assert.match(hero, /محتاج مساعدة؟ كلّم تيم الدعم/);
  assert.match(hero, /supportMailtoUrl/);
  assert.match(hero, /SUPPORT_EMAIL/);
  assert.doesNotMatch(hero, /ولي الأمر يتلقى تقريره أسبوعيًا/);
});

test('support and plan emails open the project inbox with ready text', () => {
  const support = decodeURIComponent(supportMailtoUrl(true));
  assert.ok(support.startsWith(`mailto:${SUPPORT_EMAIL}?`));
  assert.match(support, /subject=طلب مساعدة - SSP/);
  assert.match(support, /الاسم:/);
  assert.match(support, /الصف:/);
  assert.match(support, /المشكلة:/);

  const plan = decodeURIComponent(planRequestUrl('subscribe', 'Elite', {}, true, { months: 1, price: 80, monthsLabel: 'شهر' }));
  assert.ok(plan.startsWith(`mailto:${SUPPORT_EMAIL}?`));
  assert.match(plan, /subject=عايز أشترك في باقة بطل - SSP/);
  assert.match(plan, /النظام \(عام\/أزهري\/بكالوريا\):/);
  assert.match(plan, /رقم الموبايل:/);
});
