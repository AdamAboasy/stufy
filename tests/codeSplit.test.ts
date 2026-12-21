import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * تقسيم الكود: الكروت التقيلة/النادرة في شاشات الطالب بتتحمّل
 * بـReact.lazy في chunks لوحدها، مش جوّه chunk لوحة الطالب أو
 * الأسئلة. فحص ثابت على المصدر (مفيش متصفح في الاختبارات) عشان
 * استيراد ثابت جديد ما يرجّعش الكروت للـchunk الأساسي بالغلط.
 */

const read = (path: string): string =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const LAZY_CARDS: Array<[string, string[]]> = [
  [
    'src/components/student/TodayScreen.tsx',
    [
      './RescuePlanCard',
      './DiagnosticPlanCard',
      './FinalRevisionCard',
      './PlacementDiagnosticCard',
      '../GuardianDigestCard',
      '../ProgressCardPanel'
    ]
  ],
  [
    'src/components/student/StudentQuestions.tsx',
    [
      './MistakeNotebookCard',
      './OfflinePackCard',
      './ExamSimulationCard',
      './BookAssistantPanel'
    ]
  ],
  ['src/components/student/PlanScreen.tsx', ['./PrintableWeek']]
];

test('heavy student cards are lazy-loaded, never statically imported by their host', () => {
  for (const [host, cards] of LAZY_CARDS) {
    const source = read(host);
    for (const card of cards) {
      assert.ok(
        source.includes(`import('${card}')`),
        `${host} should dynamically import ${card}`
      );
      assert.ok(
        !new RegExp(`^import .* from '${card.replace(/[./]/g, '\\$&')}';`, 'm').test(source),
        `${host} must not statically import ${card}`
      );
    }
    assert.ok(source.includes('React.Suspense'), `${host} wraps lazy cards in Suspense`);
    assert.ok(source.includes('LazyCardFallback'), `${host} uses the Arabic card fallback`);
  }
});

test('lazy card fallback speaks Arabic and can reserve layout space', () => {
  const fallback = read('src/components/LazyCardFallback.tsx');
  assert.ok(fallback.includes('بنجهّز'));
  assert.ok(fallback.includes('role="status"'));
  assert.ok(fallback.includes('min-h-'), 'visible fallback reserves height against layout shift');
  assert.ok(fallback.includes('sr-only'), 'maybe-absent cards announce without reserving space');
});

test('focus card stays static so the focus deep link lands on a rendered card', () => {
  const today = read('src/components/student/TodayScreen.tsx');
  assert.ok(today.includes("import { FocusCard } from './FocusCard';"));
  assert.ok(today.includes('highlightFocus'));
  assert.ok(today.includes('scrollIntoView'));
});

test('service worker runtime-caches same-origin chunks cache-first', () => {
  const sw = read('public/sw.js');
  // أي chunk كسول من نفس الدومين بيعدي على قاعدة cache-first العامة
  // وبيتخزن بعد أول تحميل، فبيفتح أوفلاين بعدها زي باقي الأصول.
  assert.ok(sw.includes('caches.match(req)'));
  assert.ok(sw.includes('c.put(req, copy)'));
  assert.ok(sw.includes("url.origin !== self.location.origin"));
});
