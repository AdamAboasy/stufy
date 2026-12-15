#!/usr/bin/env python3
"""شيل رقم السؤال المطبوع من أول نص السؤال في كل البنوك.

السؤال المنقول من الكتاب بييجي ورقمه في أوله ("1. Cochez…"، "١- اذكر…"،
"(2) ما نوع…"). التطبيق بيحط رقمه هو كمان، فبيطلع "1. 1. …". الرقم المطبوع
مش جزء من السؤال، فبيتشال هنا مرة واحدة من البيانات.

الرقم لازم يتبعه فاصل (نقطة أو شرطة أو قوس) وبعده حاجة مش رقم، عشان
"2.5 kg" ما يتلمسش.

    python3 scripts/curriculum/strip_numbering.py [--dry]
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BANKS = os.path.join(ROOT, 'src', 'data', 'questions')

LEADING = re.compile(
    r'^\s*(?:\(\s*)?([0-9\u0660-\u0669]{1,3})\s*[.)\-\u2013\u066B\u066C]\s*(?=[^\d\s])'
)


def strip(prompt):
    out = LEADING.sub('', prompt, count=1).lstrip()
    return out if out else prompt


def main(argv):
    dry = '--dry' in argv
    total = 0
    for name in sorted(os.listdir(BANKS)):
        if not name.endswith('.json') or name == 'index.ts':
            continue
        path = os.path.join(BANKS, name)
        try:
            bank = json.load(open(path, encoding='utf-8'))
        except (json.JSONDecodeError, UnicodeDecodeError):
            continue
        if not isinstance(bank, dict) or 'questions' not in bank:
            continue
        changed = 0
        for question in bank['questions']:
            before = question.get('prompt') or ''
            after = strip(before)
            if after != before:
                question['prompt'] = after
                changed += 1
        if changed:
            total += changed
            print('%-45s %d of %d' % (name, changed, len(bank['questions'])))
            if not dry:
                json.dump(bank, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
                open(path, 'a', encoding='utf-8').write('\n')
    print('prompts stripped: %d%s' % (total, ' (dry run)' if dry else ''))
    return 0


if __name__ == '__main__':
    raise SystemExit(main(sys.argv[1:]))
