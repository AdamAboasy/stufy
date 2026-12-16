#!/usr/bin/env python3
"""أسئلة صفحتها بره مدى درسها.

كل درس في المانيفست ليه `printedPage` (أول صفحة) و`pageTo` (آخر صفحة). السؤال
لازم تكون `sourcePage` جواه. لو بره، فإما السؤال متنسب لدرس غلط، أو صفحته
مسجلة غلط — والحالتين بيخلّوا الطالب يفتح صفحة مش فيها السؤال.

    python3 scripts/curriculum/check_page_ranges.py src/data/questions/*.json

Exit 1 لو فيه سؤال بره مداه، 0 لو نضيف.
"""
import glob
import json
import sys


def check_file(path):
    bank = json.load(open(path, encoding='utf-8'))
    ranges = {}
    for lesson in bank.get('lessons', []):
        start = lesson.get('printedPage')
        end = lesson.get('pageTo')
        if isinstance(start, int) and isinstance(end, int):
            ranges[lesson['lessonId']] = (start, end)
    out = []
    for q in bank.get('questions', []):
        rng = ranges.get(q.get('lessonId'))
        page = q.get('sourcePage')
        if not rng or not isinstance(page, int):
            continue
        if not (rng[0] <= page <= rng[1]):
            out.append((q.get('id'), page, rng))
    return bank.get('bookKey'), out


def main(argv):
    paths = argv[1:] or sorted(glob.glob('src/data/questions/*.json'))
    total = 0
    for path in sorted(paths):
        book, bad = check_file(path)
        if not bad:
            continue
        total += len(bad)
        print('FAIL %s  (%d)' % (book, len(bad)))
        for qid, page, rng in bad[:20]:
            print('   %s  sourcePage=%s  lesson=%s-%s' % (qid, page, rng[0], rng[1]))
        if len(bad) > 20:
            print('   ... %d more' % (len(bad) - 20))
    print('%d question(s) outside their lesson page range' % total)
    return 1 if total else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
