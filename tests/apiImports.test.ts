/**
 * دوال الـAPI: كل استيراد نسبي لازم يكون `.js`، وأي خطأ بيرجع رد واضح.
 * =====================================================================
 * في ٢٩/١٢ كل دوال الـAPI ما عدا واحدة رجّعت `FUNCTION_INVOCATION_FAILED`
 * في الإنتاج، والسبب إن الاستيراد النسبي كان مكتوب `./firestore.ts`. وقت
 * النشر الملفات بتتصرّف كـ`.js`، فالاستيراد بالامتداد `.ts` بيفضل زي ما هو
 * والدالة بتموت وهي بتتحمّل، قبل ما الكود بتاعها يشتغل أصلًا. الاختبار ده
 * بيمنع الحالة ترجع مع أي دالة جديدة.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
// @ts-ignore — ملفات الـAPI بتتستورد بالامتداد زي باقي الاختبارات
import { apiGuard } from '../api/_lib/http.ts';

const SPECIFIER = /((?:from|import)\s*\(?\s*)'(\.[^']+)'/g;

const resolveLocal = (from: string, spec: string): string | null => {
  const base = normalize(join(dirname(from), spec));
  if (existsSync(base)) return base;
  for (const candidate of [`${base}.ts`, `${base}.tsx`, base.replace(/\.js$/, '.ts')]) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
};

/** كل الملفات اللي بتوصل لدالة API من أي مدخل في api/ */
const apiGraph = (): { files: Set<string>; specifiers: Array<[string, string]> } => {
  const files = new Set<string>();
  const specifiers: Array<[string, string]> = [];
  const walk = (file: string): void => {
    if (files.has(file)) return;
    files.add(file);
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(SPECIFIER)) {
      const spec = match[2];
      specifiers.push([file, spec]);
      const target = resolveLocal(file, spec);
      if (target) walk(target);
    }
  };
  for (const name of readdirSync('api')) {
    if (name.endsWith('.ts')) walk(join('api', name));
  }
  return { files, specifiers };
};

test('كل استيراد في شجرة الـAPI بينتهي بـ.js، مش .ts', () => {
  const { files, specifiers } = apiGraph();
  assert.ok(files.size > 10, 'الشجرة صغيرة أكتر من المتوقع');
  const bad = specifiers.filter(([, spec]) => /\.tsx?$/.test(spec));
  assert.deepEqual(
    bad.map(([file, spec]) => `${file} -> ${spec}`),
    [],
    'استيراد بامتداد .ts جوه دالة API بيقتلها في الإنتاج'
  );
});

test('مفيش دالة API بتستورد مكوّنات واجهة (React/DOM)', () => {
  const { files } = apiGraph();
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    assert.ok(!/from '[^']*src\/components\//.test(source), `${file} بيستورد مكوّن واجهة`);
    assert.ok(!/from 'react'/.test(source), `${file} بيستورد React`);
  }
});

test('apiGuard بيحوّل أي استثناء لرد JSON واضح بدل 500 فاضي', async () => {
  const makeRes = () => {
    const out: { status: number; body: unknown } = { status: 0, body: null };
    const res = {
      status(code: number) {
        out.status = code;
        return res;
      },
      json(body: unknown) {
        out.body = body;
        return body;
      }
    };
    return { res, out };
  };

  const thrown = Object.assign(new Error('service-account-missing'), { status: 503, code: 'service-account-missing' });
  const a = makeRes();
  await apiGuard(async () => {
    throw thrown;
  })({ method: 'GET', url: '/api/x', headers: {} }, a.res as never);
  assert.equal(a.out.status, 503);
  assert.deepEqual(a.out.body, { ok: false, error: 'service-account-missing' });

  const b = makeRes();
  await apiGuard(async () => {
    throw new Error('boom');
  })({ method: 'GET', url: '/api/x', headers: {} }, b.res as never);
  assert.equal(b.out.status, 500);
  assert.deepEqual(b.out.body, { ok: false, error: 'server-error' });

  // الرد العادي بيمرق زي ما هو
  const c = makeRes();
  const ok = await apiGuard(async (_req, res) => (res as never as { status(c: number): { json(b: unknown): unknown } }).status(200).json({ ok: true }))(
    { method: 'GET', url: '/api/x', headers: {} },
    c.res as never
  );
  assert.deepEqual(ok, { ok: true });
  assert.equal(c.out.status, 200);
});
