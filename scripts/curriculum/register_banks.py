"""Regenerate src/data/questions/index.ts from the bank files on disk.

Run this after adding a bank. It rewrites the file deterministically (sorted by
book key), so two workers who both add banks never conflict on the imports:
whoever runs it last produces the same file as long as both banks are present.
"""
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
QUESTIONS = os.path.join(ROOT, 'src', 'data', 'questions')
TARGET = os.path.join(QUESTIONS, 'index.ts')

HEADER = """import type { QuestionBank } from '../../lib/questions';
%s
/**
 * Generated banks, one per book. Rebuild this file with:
 *   python3 scripts/curriculum/register_banks.py
 * See docs/curriculum-pipeline.md.
 */
const BANKS: Record<string, QuestionBank> = {
%s
};

export const bankFor = (bookKey: string): QuestionBank | null => BANKS[bookKey] ?? null;
export const allBanks = (): QuestionBank[] => Object.values(BANKS);
"""


def main():
    banks = []
    for name in sorted(os.listdir(QUESTIONS)):
        if not name.endswith('.json'):
            continue
        bank = json.load(open(os.path.join(QUESTIONS, name), encoding='utf-8'))
        banks.append((bank['bookKey'], name))
    banks.sort()
    imports, entries, used = [], [], set()
    for key, name in banks:
        ident = re.sub(r'[^A-Za-z0-9]', '_', name[:-5]).replace('__', '_')
        base, n = ident, 1
        while ident in used:
            n += 1
            ident = '%s_%d' % (base, n)
        used.add(ident)
        imports.append("import %s from './%s';" % (ident, name))
        entries.append("  '%s': %s as QuestionBank" % (key, ident))
    open(TARGET, 'w', encoding='utf-8').write(
        HEADER % ('\n'.join(imports), ',\n'.join(entries)))
    print('registered %d banks in src/data/questions/index.ts' % len(banks))


if __name__ == '__main__':
    main()
