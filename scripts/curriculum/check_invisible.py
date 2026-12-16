#!/usr/bin/env python3
"""فحص الرموز الخفية والفراغ اللي بيقطع كلمة.

Standalone companion to validate_bank.py. Covers the same two checks but reads
`prompt`, `answer` **and** `options` (validate_bank checks options for some
things but not for tatweel), and also reports the same characters in
`sourceNoteAr`/`sourceNoteEn` as warnings (notes are not shown to students, so
they warn rather than fail).

    python3 scripts/curriculum/check_invisible.py src/data/questions/*.json

Exit 1 if a question field is dirty, 0 if clean. Warnings alone do not fail.
"""
import glob
import json
import re
import sys

# U+0640 tatweel, zero-width characters, bidi marks, BOM, bidi embeddings and
# isolates. Invisible to the student, but they break matching and copy-paste.
INVISIBLE = re.compile('[\u0640\u200b\u200c\u200d\u200e\u200f\ufeff\u202a-\u202e\u2066-\u2069]')
BLANK = re.compile(r'_{3,}')
LETTER = re.compile(r'[\u0621-\u064a\u064b-\u0652\u0670A-Za-z]')
PARTICLES = set('وفبلك')



# تمرين الرسم الكتابي/الإملاء: الفراغ جوه الكلمة هو التمرين نفسه. نفس الاستثناء
# المقيّد اللي في validate_bank.py: الإجابة ١-٣ حروف + البنك بنك لغات.
LANGUAGE_BANKS = ('second-french', 'second-spanish', 'second-chinese',
                  'second-italian', 'second-german', 'second-english',
                  'english', 'french')


def spelling_gap_allowed(book_key, answer):
    if not any(tag in (book_key or '') for tag in LANGUAGE_BANKS):
        return False
    return 1 <= len(re.sub(r'\s+', '', str(answer or ''))) <= 3

def check_file(path):
    fails, warns = [], []
    try:
        bank = json.load(open(path, encoding='utf-8'))
    except Exception as exc:  # noqa: BLE001
        return [('%s' % path, '', '', 'not readable JSON: %s' % exc)], []
    for note in ('sourceNoteAr', 'sourceNoteEn'):
        text = bank.get(note) or ''
        for m in INVISIBLE.finditer(text):
            warns.append((bank.get('bookKey'), '', note, 'contains U+%04X' % ord(m.group())))
    for q in bank.get('questions', []):
        fields = {'prompt': q.get('prompt') or '', 'answer': q.get('answer') or ''}
        for i, opt in enumerate(q.get('options') or []):
            fields['options[%d]' % i] = str(opt)
        for name, text in fields.items():
            for m in INVISIBLE.finditer(text):
                fails.append((bank.get('bookKey'), q.get('lessonId'), q.get('id'),
                              '%s contains U+%04X' % (name, ord(m.group()))))
            for m in BLANK.finditer(text):
                before = text[m.start() - 1] if m.start() else ''
                after = text[m.end()] if m.end() < len(text) else ''
                glued = None
                if after and LETTER.match(after):
                    glued = 'after it'
                if before and LETTER.match(before) and before not in PARTICLES:
                    glued = 'before it'
                if glued and not spelling_gap_allowed(bank.get('bookKey'), q.get('answer')):
                    fails.append((bank.get('bookKey'), q.get('lessonId'), q.get('id'),
                                  '%s: blank glued to a letter %s' % (name, glued)))
    return fails, warns


def main(argv):
    paths = argv[1:] or sorted(glob.glob('src/data/questions/*.json'))
    total = 0
    for path in sorted(paths):
        fails, warns = check_file(path)
        for book, lesson, field, why in warns:
            print('WARN %s %s %s' % (book, field, why))
        if not fails:
            continue
        total += len(fails)
        print('FAIL %s' % path)
        for book, lesson, qid, why in fails:
            print('   %s  (%s)  %s' % (qid, lesson, why))
    print('%d problem(s) in %d file(s)' % (total, len(paths)))
    return 1 if total else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
