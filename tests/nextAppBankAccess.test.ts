import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';

/**
 * الخلط في مكان واحد: loadBank في src/data/questions هو اللي بيعيد ترتيب خيارات
 * كل سؤال بترتيب ثابت مشتق من id السؤال. next-app بيعيد استخدام نفس الطبقة، فأي
 * كود جديد جوّه next-app يقرا ملفات البنوك بنفسه (fetch أو import لـjson) بيتخطى
 * الخلط ويرجّع الإجابة الصح في مكانها الأول من غير ما حد ياخد باله.
 * الفحص ده بيفشل لو ده حصل، والفحص اللي بعده بيفشل لو الخلط اتشال من loadBank.
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const NEXT_APP = join(ROOT, 'next-app');

const SKIP_DIRS = new Set(['node_modules', '.next', 'out', 'dist', 'public', 'coverage']);
const CODE_FILE = /\.(ts|tsx|js|jsx|mjs|cjs)$/;

const walk = (dir: string, out: string[] = []): string[] => {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (CODE_FILE.test(name)) out.push(full);
  }
  return out;
};

const read = (path: string): string => readFileSync(path, 'utf8');

test('next-app لا يقرا ملفات البنوك بنفسه: الخيارات لازم تيجي من loadBank', () => {
  const offenders: string[] = [];
  for (const file of walk(NEXT_APP)) {
    const source = read(file);
    // ملفات البنوك بتتقرا من مسار data/questions/<bank>.json. المانيفست مسموح:
    // فهرس بلا خيارات، وloadManifest هو اللي بيقراه.
    for (const match of source.matchAll(/data\/questions\/[^'"\s]*?\.json/g)) {
      if (match[0].endsWith('/manifest.json')) continue;
      offenders.push(`${relative(ROOT, file)} ← ${match[0]}`);
    }
  }
  assert.deepEqual(
    offenders,
    [],
    `قراءة مباشرة لملفات البنوك في next-app، استخدم loadBank بدلها:\n${offenders.join('\n')}`
  );
});

test('loadBank هو اللي بيخلط الخيارات', () => {
  const source = read(join(ROOT, 'src/data/questions/index.ts'));
  const start = source.indexOf('export const loadBank');
  assert.ok(start >= 0, 'loadBank مش موجود في src/data/questions/index.ts');
  assert.match(
    source.slice(start),
    /shuffledOptions\(/,
    'loadBank مبقالوش بيخلط الخيارات، فأي شاشة بتقرا منه هترجّع ترتيب المؤلف'
  );
});
