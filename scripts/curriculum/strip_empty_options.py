#!/usr/bin/env python3
"""Remove an empty `options` array from questions that are not mcq.

`options: []` on a blank/open question is noise: the field means "this question
has choices", and an empty list says nothing. Only the key is removed - no
prompt, answer, format or id is touched. Refuses to run if an mcq question has
an empty options list (that would be a real content bug, not noise).

Usage:
    python3 scripts/curriculum/strip_empty_options.py --check
    python3 scripts/curriculum/strip_empty_options.py --write
"""
import argparse
import glob
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, 'src', 'data', 'questions')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--write', action='store_true')
    ap.add_argument('--check', action='store_true')
    args = ap.parse_args()
    write = args.write and not args.check

    banks = 0
    stripped = 0
    mcq_empty = []
    for path in sorted(glob.glob(os.path.join(SRC, '*.json'))):
        with open(path, encoding='utf-8') as f:
            data = json.load(f)
        if 'questions' not in data:
            continue
        changed = 0
        for q in data['questions']:
            if q.get('options') != []:
                continue
            if q.get('format') == 'mcq':
                mcq_empty.append((os.path.basename(path), q.get('id')))
                continue
            del q['options']
            changed += 1
        if changed:
            banks += 1
            stripped += changed
            if write:
                with open(path, 'w', encoding='utf-8') as f:
                    json.dump(data, f, ensure_ascii=False, indent=1)

    print('%s mode' % ('WRITE' if write else 'CHECK'))
    print('banks touched   : %d' % banks)
    print('options removed : %d' % stripped)
    print('mcq with []     : %d' % len(mcq_empty))
    for name, qid in mcq_empty[:10]:
        print('  %s %s' % (name, qid))
    if not write:
        print('\nNo files written. Re-run with --write to apply.')
    return 1 if mcq_empty else 0


if __name__ == '__main__':
    raise SystemExit(main())
