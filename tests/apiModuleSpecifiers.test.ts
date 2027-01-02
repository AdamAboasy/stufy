/**
 * حراسة نمط الاستيراد في دوال الـAPI (Vercel).
 * =================================================
 *
 * ليه الملف ده موجود؟
 *
 * `api/**` بتترجم على Vercel بـ**tsc** (مش bundler)، ودوال الـAPI
 * شغّالة كـ**ESM** (`"type": "module"` في package.json). يعني:
 *
 *  1) `tsc` **مش بيكتب** أسماء الاستيراد في نسخة البناء — بيسيبها زي ما هي.
 *  2) Node في وضع ESM لازم يكون اسم الاستيراد كامل وظاهر في الملفات الفعلية.
 *
 * فـ`import … from './firestore.js'` صح (الملف الناتج اسمه `firestore.js`)،
 * لكن `import … from './firestore.ts'` **ب يكسر** وقت التشغيل: Node هيدوّر
 * على ملف اسمه `firestore.ts` ومش هيلاقيه (المُصرَّف اسمه `.js`).
 *
 * و`import … from './firestore'` (من غير امتداد) بيكسر كمان في ESM.
 *
 * العكس: كود الواجهة (`src/**`) بيتجمّع بـVite/Next، ففيه-extension
 * `.ts` عادي ومقصود. عشان كده الفحص ده بيشتغل على **الملفات اللي الـAPI
 * بيوصلها بس** (الـgraph اللي بيبدأ من `api/`)،مش على كل المشروع.
 *
 * التشغيل: جزء من `npm test`.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const ROOT = resolve(process.cwd());

/** كل الاستيرادات النسبية (المطابقة لـ`from '…'` أو `import('…')`) */
const IMPORT_RE = /(?:\bfrom\s*|\bimport\s*\(\s*)['"]([^'"]+)['"]/g;

/** ملفات الـAPI اللي بتترجم على Vercel */
const API_DIR = join(ROOT, 'api');

const listTsFiles = (dir: string): string[] => {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listTsFiles(full));
    else if (entry.name.endsWith('.ts')) out.push(full);
  }
  return out;
};

/** بيحوّل مسار استيراد نسبي لملف موجود فعلًا */
const resolveSpecifier = (fromFile: string, spec: string): string | null => {
  if (!spec.startsWith('.')) return null; // حزمة من الـnpm — مش موضوعنا
  const base = resolve(dirname(fromFile), spec);
  const candidates = spec.endsWith('.js')
    ? [base.replace(/\.js$/, '.ts'), base.replace(/\.js$/, '.tsx'), base]
    : spec.endsWith('.ts') || spec.endsWith('.tsx')
      ? [base]
      : [base.replace(/\.ts$/, ''), `${base}.ts`, `${base}.tsx`, join(base, 'index.ts')];
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
};

/** كل الملفات اللي دوال الـAPI بيوصلها (بالأرشيف) */
const apiReachableFiles = (): string[] => {
  const seen = new Set<string>();
  const queue = listTsFiles(API_DIR);
  while (queue.length) {
    const file = queue.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(IMPORT_RE)) {
      const spec = match[1];
      const resolved = resolveSpecifier(file, spec);
      if (resolved) queue.push(resolved);
    }
  }
  return [...seen];
};

test('دوال الـAPI: مفيش استيراد بامتداد .ts (tsc بيسيب الاسم زي ما هو، وESM بيكسر)', () => {
  const offenders: string[] = [];
  for (const file of apiReachableFiles()) {
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(IMPORT_RE)) {
      const spec = match[1];
      if (!spec.startsWith('.')) continue;
      if (spec.endsWith('.ts') || spec.endsWith('.tsx')) {
        offenders.push(`${relative(ROOT, file)} → ${spec}`);
      }
    }
  }
  assert.deepEqual(
    offenders,
    [],
    `استيراد بامتداد .ts في ملفات الـAPI:\n${offenders.join('\n')}\n` +
      'الاسم بيتكتب زي ما هو في نسخة البناء، وNode ESM مش هيلاقي الملف .ts.'
  );
});

test('دوال الـAPI: مفيش استيراد من غير امتداد (ESM مش بيضيف الامتداد)', () => {
  const offenders: string[] = [];
  for (const file of apiReachableFiles()) {
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(IMPORT_RE)) {
      const spec = match[1];
      if (!spec.startsWith('.')) continue;
      if (spec.endsWith('.js') || spec.endsWith('.ts') || spec.endsWith('.tsx')) continue;
      offenders.push(`${relative(ROOT, file)} → ${spec}`);
    }
  }
  assert.deepEqual(
    offenders,
    [],
    `استيراد من غير امتداد في ملفات الـAPI:\n${offenders.join('\n')}\n` +
      'Node في وضع ESM مش بيضيف الامتداد تلقائيًا.'
  );
});

test('دوال الـAPI: كل استيراد نسبي بيتفتح فعلًا', () => {
  const offenders: string[] = [];
  for (const file of apiReachableFiles()) {
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(IMPORT_RE)) {
      const spec = match[1];
      if (!spec.startsWith('.')) continue;
      if (!resolveSpecifier(file, spec)) offenders.push(`${relative(ROOT, file)} → ${spec}`);
    }
  }
  assert.deepEqual(offenders, [], `استيراد مفقود:\n${offenders.join('\n')}`);
});

test('حارس التسريب شغّال وفاضي', () => {
  const result = execFileSync('npx', ['tsx', 'scripts/check-answer-leaks.ts'], {
    cwd: ROOT,
    encoding: 'utf8'
  });
  assert.match(result, /\[leak-check\]/, 'حارس التسريب لازم يطبع النتيجة');
});
