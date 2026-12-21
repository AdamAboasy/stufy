import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  STUDENT_DEEP_LINKS,
  deepLinkSubTab,
  parseStudentDeepLink,
  stripStudentDeepLinkParam,
  studentDeepLinkUrl
} from '../src/lib/deepLinks.ts';

test('valid shortcuts map to student sub-tabs, focus highlights on home', () => {
  assert.deepEqual(parseStudentDeepLink('?tab=today'), { tab: 'today', subTab: 'home', highlightFocus: false });
  assert.deepEqual(parseStudentDeepLink('?tab=focus'), { tab: 'focus', subTab: 'home', highlightFocus: true });
  assert.deepEqual(parseStudentDeepLink('?tab=plan'), { tab: 'plan', subTab: 'plan', highlightFocus: false });
  assert.deepEqual(parseStudentDeepLink('?tab=questions'), { tab: 'questions', subTab: 'questions', highlightFocus: false });
  // من غير ؟، وكـURLSearchParams، وجنب باراميترات تانية
  assert.equal(parseStudentDeepLink('tab=plan')?.tab, 'plan');
  assert.equal(parseStudentDeepLink(new URLSearchParams('tab=questions'))?.tab, 'questions');
  assert.equal(parseStudentDeepLink('?step=2&tab=today')?.tab, 'today');
  assert.equal(deepLinkSubTab('focus'), 'home');
  assert.equal(deepLinkSubTab(null), null);
  assert.equal(studentDeepLinkUrl('plan'), '/?tab=plan');
});

test('anything outside the allowlist is ignored, including other real tabs', () => {
  const invalid = [
    '', '?', '?tab=', '?foo=today',
    // شاشات حقيقية بس مش من اختصارات الطالب: التفعيل ليه رابطه القديم،
    // والإدارة/الإعدادات ما تتفتحش من رابط عميق
    '?tab=activation_page', '?tab=students', '?tab=settings',
    '?tab=curriculum', '?tab=exam', '?tab=devices', '?tab=home',
    '?tab=login', '?tab=parent_dashboard',
    // مطابقة حرفية: مفيش تطبيع بيوسّع القائمة
    '?tab=TODAY', '?tab=Today', '?tab=%20today', '?tab=today%20', '?tab=today+',
    // قيم عربية: الاختصار بيكتب الإنجليزي بس
    '?tab=النهاردة', '?tab=%D8%A7%D9%84%D8%AE%D8%B7%D8%A9',
    // شبه حقن/توجيه
    '?tab=../plan', '?tab=today/plan', '?tab=today%00plan',
    '?tab=javascript:alert(1)', '?tab=%2F%2Fevil.example', '?tab=today%26step%3D4',
    `?tab=${'t'.repeat(500)}`
  ];
  for (const search of invalid) {
    assert.equal(parseStudentDeepLink(search), null, search);
  }
  assert.equal(parseStudentDeepLink(null), null);
  assert.equal(parseStudentDeepLink(undefined), null);
});

test('duplicate tab: same value is fine, conflicting values are ambiguous and ignored', () => {
  assert.equal(parseStudentDeepLink('?tab=plan&tab=plan')?.tab, 'plan');
  assert.equal(parseStudentDeepLink('?tab=plan&tab=today'), null);
  assert.equal(parseStudentDeepLink('?tab=today&tab=activation_page'), null);
  assert.equal(parseStudentDeepLink('?tab=activation_page&tab=today'), null);
});

test('stripping removes only a consumed student tab and keeps other params', () => {
  assert.equal(stripStudentDeepLinkParam('?tab=plan'), '');
  assert.equal(stripStudentDeepLinkParam('?tab=plan&tab=plan'), '');
  // خطوة التسجيل والدعوات ما بتتلمسش
  assert.equal(stripStudentDeepLinkParam('?step=2&tab=focus'), '?step=2');
  assert.equal(
    stripStudentDeepLinkParam('?teacher=1&tab=today&step=4'),
    '?teacher=1&step=4'
  );
  // رابط التفعيل والقيم الغلط بيفضلوا زي ما هما بالحرف
  assert.equal(stripStudentDeepLinkParam('?tab=activation_page'), '?tab=activation_page');
  assert.equal(stripStudentDeepLinkParam('?tab=evil&step=1'), '?tab=evil&step=1');
  assert.equal(stripStudentDeepLinkParam('?tab=plan&tab=today'), '?tab=plan&tab=today');
  assert.equal(stripStudentDeepLinkParam(''), '');
});

test('manifest shortcuts stay in sync with the allowlist and use existing icons', () => {
  const manifest = JSON.parse(
    readFileSync(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8')
  ) as {
    shortcuts?: {
      name?: string;
      short_name?: string;
      description?: string;
      url?: string;
      icons?: { src?: string; sizes?: string; type?: string }[];
    }[];
  };
  assert.ok(Array.isArray(manifest.shortcuts), 'manifest has shortcuts');
  assert.deepEqual(
    manifest.shortcuts.map(s => s.url).sort(),
    STUDENT_DEEP_LINKS.map(studentDeepLinkUrl).sort()
  );
  for (const shortcut of manifest.shortcuts) {
    // كل رابط اختصار لازم يعدّي على نفس قائمة السماح
    assert.ok(parseStudentDeepLink(shortcut.url?.slice(1)), shortcut.url);
    assert.match(shortcut.name ?? '', /[؀-ۿ]/, 'Arabic name');
    assert.match(shortcut.short_name ?? '', /[؀-ۿ]/, 'Arabic short name');
    assert.match(shortcut.description ?? '', /[؀-ۿ]/, 'Arabic description');
    assert.ok(shortcut.icons?.length, 'shortcut icon');
    for (const icon of shortcut.icons ?? []) {
      assert.equal(icon.type, 'image/png');
      assert.ok(
        existsSync(new URL(`../public${icon.src}`, import.meta.url)),
        `icon exists: ${icon.src}`
      );
    }
  }
});
