import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nextFocusIndex } from '../src/lib/useDialogFocus.ts';

/**
 * فحوصات إمكانية وصول ثابتة (static) لشاشات الطالب والواجهات الجديدة:
 * مفيش متصفح في الاختبارات، فبنثبّت القواعد اللي اتصلحت الليلة في
 * المصدر نفسه (تباين، لمس ٤٤px، حوارات، labels) عشان ما ترجعش تتكسر.
 * لفّة Tab نفسها منطق نقي ومتغطية باختبارات وحدة تحت.
 */

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const STUDENT_AND_NEW = [
  'src/components/student/TodayScreen.tsx',
  'src/components/student/PlanScreen.tsx',
  'src/components/student/StudentDashboardView.tsx',
  'src/components/student/FocusCard.tsx',
  'src/components/student/WeekRhythm.tsx',
  'src/components/student/StudentQuestions.tsx',
  'src/components/student/LessonQuiz.tsx',
  'src/components/student/StudentSettings.tsx',
  'src/components/student/StudySetupWizard.tsx',
  'src/components/student/SessionSourceRow.tsx',
  'src/components/student/RescuePlanCard.tsx',
  'src/components/student/ExamCountdownCard.tsx',
  'src/components/student/PrintableWeek.tsx',
  'src/components/EarlyWarningCard.tsx',
  'src/components/LessonWeaknessCard.tsx',
  'src/components/OfflineBanner.tsx',
  'src/components/InstallPrompt.tsx'
];

test('nextFocusIndex wraps Tab inside the dialog both ways', () => {
  assert.equal(nextFocusIndex(0, 3, false), 1);
  assert.equal(nextFocusIndex(2, 3, false), 0);
  assert.equal(nextFocusIndex(0, 3, true), 2);
  assert.equal(nextFocusIndex(1, 3, true), 0);
  // التركيز بره النافذة (لسه ما دخلش): Tab يدخّله من الأول أو الآخر
  assert.equal(nextFocusIndex(-1, 3, false), 0);
  assert.equal(nextFocusIndex(-1, 3, true), 2);
  assert.equal(nextFocusIndex(0, 0, false), -1);
  assert.equal(nextFocusIndex(0, 1, false), 0);
});

/** تباين WCAG من هيكس */
const luminance = (hex: string): number => {
  const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** oklch رمادي مزرقّ خفيف -> هيكس تقريبي (نفس تحويل المتصفح) */
const oklchHex = (L: number, C: number, hDeg: number): string => {
  const h = (hDeg * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  ].map(c => {
    const enc = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
    return Math.round(Math.max(0, Math.min(1, enc)) * 255)
      .toString(16)
      .padStart(2, '0');
  });
  return rgb.join('');
};

test('slate-500 (muted-foreground) passes 4.5:1 on white and on the muted surface', () => {
  const css = read('src/index.css');
  const match = css.match(/--muted-foreground:\s*oklch\(([\d.]+)\s+([\d.]+)\s+([\d.]+)\)/);
  assert.ok(match, 'muted-foreground override exists in index.css');
  const hex = oklchHex(Number(match[1]), Number(match[2]), Number(match[3]));
  assert.ok(contrast(hex, 'ffffff') >= 4.5, `on white: ${contrast(hex, 'ffffff')}`);
  // سطح slate-50 / --muted تقريباً #F1F3F3، وهو مكان أغلب النصوص الصغيرة
  assert.ok(contrast(hex, 'f1f3f3') >= 4.5, `on muted: ${contrast(hex, 'f1f3f3')}`);
});

test('focus-card muted text passes 4.5:1 on the blue gradient start', () => {
  const css = read('src/index.css');
  const match = css.match(/--fc-muted:\s*rgba\(255,\s*255,\s*255,\s*([\d.]+)\)/);
  assert.ok(match);
  const alpha = Number(match[1]);
  const bg = [0x25, 0x63, 0xeb].map(c => c / 255);
  const blended = bg
    .map(c => Math.round((alpha + (1 - alpha) * c) * 255).toString(16).padStart(2, '0'))
    .join('');
  assert.ok(contrast(blended, '2563eb') >= 4.5, `fc-muted: ${contrast(blended, '2563eb')}`);
});

test('no slate-400 text (2.6:1) and no sub-44px min touch sizes in student/new UI', () => {
  for (const file of STUDENT_AND_NEW) {
    const src = read(file);
    assert.ok(!/text-slate-400|placeholder:text-slate-400/.test(src), `${file}: slate-400 text`);
    assert.ok(!/min-[hw]-\[(?:[0-3]\d|4[0-3])px\]/.test(src), `${file}: touch target under 44px`);
  }
});

test('global CSS keeps focus-visible, reduced-motion and 44px fields', () => {
  const css = read('src/index.css');
  assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /input:not\(\[type='checkbox'\]\)[\s\S]*?min-height: 44px/);
  assert.match(css, /overflow-wrap: break-word/);
});

test('shared Button/Tab primitives are 44px with a full-strength focus ring', () => {
  const button = read('src/components/ui/button.tsx');
  const tabs = read('src/components/ui/tabs.tsx');
  assert.ok(!button.includes('h-9 w-9'), 'iconSm under 44px');
  assert.ok(!tabs.includes('min-h-[40px]'), 'tab under 44px');
  assert.ok(!button.includes('ring-brand-blue/40') && !tabs.includes('ring-brand-blue/40'));
  assert.ok(!button.includes('bg-emerald-600'), 'success button contrast');
});

test('student dialogs trap focus and are labelled by their heading', () => {
  for (const file of [
    'src/components/student/LessonQuiz.tsx',
    'src/components/student/StudentQuestions.tsx',
    'src/components/student/StudySetupWizard.tsx',
    'src/components/plans/PlansModal.tsx',
    'src/components/auth/LoginPage.tsx'
  ]) {
    const src = read(file);
    assert.match(src, /useDialogFocus/, `${file}: focus trap`);
    assert.match(src, /role="dialog"/, `${file}: dialog role`);
    assert.match(src, /aria-labelledby=/, `${file}: dialog label`);
  }
  // Escape وانت مكبّر شكل يقفل التكبير بس
  assert.match(read('src/components/student/LessonQuiz.tsx'), /stopPropagation/);
});

test('form labels are wired to their fields and errors are described', () => {
  const settings = read('src/components/student/StudentSettings.tsx');
  for (const id of ['settings-name', 'settings-email', 'settings-phone', 'settings-stage']) {
    assert.ok(settings.includes(`id="${id}"`), id);
    // خانات الإيميل/التليفون بقت في المكوّن المشترك (ContactField) —
    // فنتأكد إن المكوّن نفسه بيربط الـlabel بالـid وبينطق الخطأ
    if (!settings.includes(`htmlFor="${id}"`)) {
      assert.ok(settings.includes('<ContactField'), `${id}: no label wiring`);
    }
  }
  const contactField = read('src/components/ui/ContactField.tsx');
  assert.match(contactField, /htmlFor=\{id\}/);
  assert.match(contactField, /id=\{id\}/);
  assert.match(contactField, /aria-invalid/);
  assert.match(contactField, /role="alert"/);
  const source = read('src/components/student/SessionSourceRow.tsx');
  assert.match(source, /aria-describedby=\{error \? `source-error-/);
  assert.match(source, /min-h-\[44px\][^`]*aria-pressed|aria-pressed/);
  const wizard = read('src/components/student/StudySetupWizard.tsx');
  for (const id of ['setup-daily-hours', 'setup-exam-date', 'setup-routine']) {
    assert.ok(wizard.includes(`htmlFor="${id}"`) && wizard.includes(`id="${id}"`), id);
  }
  // أيام الراحة ٧ أعمدة على ٣٦٠px كانت ٣٧px للزرار
  assert.ok(wizard.includes('grid-cols-4 min-[480px]:grid-cols-7'), 'days-off grid too narrow at 360px');
});

test('heading order: today screen and dashboard expose one h1, questions use h2', () => {
  assert.match(read('src/components/student/TodayScreen.tsx'), /<h1 className="sr-only">/);
  assert.match(read('src/components/student/StudentDashboardView.tsx'), /<h1 className="sr-only">/);
  const questions = read('src/components/student/StudentQuestions.tsx');
  assert.ok(!questions.includes('<h3'), 'questions sections skip from h1 to h3');
});
