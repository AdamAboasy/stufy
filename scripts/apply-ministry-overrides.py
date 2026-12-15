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
print('overrides applied:', stats, '| books:', len(data))
