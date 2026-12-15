#!/usr/bin/env python3
"""بيطبّق src/data/ministry/overrides.json على الملف المولَّد term1-2026-27.ts."""
import json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ministry_overrides import apply

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TS = os.path.join(ROOT, 'src', 'data', 'ministry', 'term1-2026-27.ts')
HEAD = ('// ملف مولَّد — لا تعدّله يدويًا. المصدر: scripts/build-ministry-curriculum.py + ملف فهارس كتب الوزارة (xlsx)\n'
        '// Generated file. Ministry books, Term 1, 2026/27.\n'
        'export interface MinistryChapterData { t: string; l: [string, number | null, (number | null)?][] }\n'
        'export interface MinistryBookData { src: string; chapters: MinistryChapterData[] }\n'
        '// التصحيحات اليدوية مش هنا — هي في src/data/ministry/overrides.json (scripts/ministry_overrides.py)\n')

import hashlib
CACHE = os.path.join(ROOT, '.cache', 'ministry')
STAMP = os.path.join(CACHE, 'overrides-applied.sha')
h = hashlib.sha256(open(os.path.join(ROOT, 'src', 'data', 'ministry', 'overrides.json'), 'rb').read()).hexdigest()
if os.path.exists(STAMP) and open(STAMP).read().strip() == h and '--force' not in sys.argv:
    print('overrides already applied to this file (same overrides.json). Nothing to do.')
    print('The generated file must be rebuilt from the pristine build before applying new rules,')
    print('because dropIndices works by position and re-applying it deletes the wrong rows.')
    print('Use --force only on a freshly built file.')
    raise SystemExit(0)

src = open(TS, encoding='utf-8').read()
m = re.search(r'export const MINISTRY_TERM1: Record<string, MinistryBookData> = (\{.*\});\s*$', src, re.S)
if not m:
    raise SystemExit('MINISTRY_TERM1 not found')
data = json.loads(m.group(1))
stats = apply(data)
with open(TS, 'w', encoding='utf-8') as f:
    f.write(HEAD)
    f.write('export const MINISTRY_TERM1: Record<string, MinistryBookData> = '
            + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n')
os.makedirs(CACHE, exist_ok=True)
open(STAMP, 'w').write(h)
print('overrides applied:', stats, '| books:', len(data))
