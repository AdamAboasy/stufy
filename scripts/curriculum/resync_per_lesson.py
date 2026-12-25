#!/usr/bin/env python3
"""إعادة مزامنة perLesson[].count مع الأسئلة القابلة للتصحيح.

perLesson[].count لازم يساوي عدد أسئلة `mcq` + `blank` اللي `lessonId` بتاعهم
مطابق للدرس. الملف ده بيقرأ ويكتب الحقل ده بس — مفيش أي لمسة على prompt أو
answer أو options أو verified أو مسارات الصور.

الاستخدام:  python3 scripts/curriculum/resync_per_lesson.py [--check]
"""
import json
import os
import sys
from collections import Counter

SRC = os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'data', 'questions')


def counts_for(bank):
    return Counter(
        q.get('lessonId')
        for q in bank.get('questions', [])
        if q.get('format') in ('blank', 'mcq')
    )


def resync(bank):
    """يرجّع (perLesson الجديد، عدد الصفوف اللي اتغيرت)."""
    counts = counts_for(bank)
    lessons = bank.get('lessons') or []
    old = bank.get('perLesson') or []
    old_by_id = {row.get('lessonId'): row for row in old}
    new = []
    changed = 0
    for lesson in lessons:
        lid = lesson.get('lessonId')
        row = dict(old_by_id.get(lid) or {'lessonId': lid, 'count': 0})
        want = counts.get(lid, 0)
        if row.get('count') != want:
            row['count'] = want
            changed += 1
        # الصف بيتكتب زي ما هو (بنفس مفاتيحه) — مفيش إعادة تشكيل ولا حقل جديد
        new.append(row)
    if len(new) != len(old):
        changed += abs(len(new) - len(old))
    return new, changed


def indent_of(raw):
    for line in raw.splitlines()[1:]:
        if line.strip():
            return max(1, (len(line) - len(line.lstrip(' '))))
    return 1


def main():
    check = '--check' in sys.argv
    banks = 0
    fields = 0
    touched = []
    for name in sorted(os.listdir(SRC)):
        if not name.endswith('.json') or name == 'manifest.json':
            continue
        path = os.path.join(SRC, name)
        raw = open(path, encoding='utf-8').read()
        bank = json.loads(raw)
        if not isinstance(bank, dict) or 'bookKey' not in bank:
            continue
        new, changed = resync(bank)
        if changed == 0:
            continue
        banks += 1
        fields += changed
        touched.append((name, changed))
        if check:
            continue
        bank['perLesson'] = new
        out = json.dumps(bank, ensure_ascii=False, indent=indent_of(raw))
        open(path, 'w', encoding='utf-8').write(out + '\n')
    print('banks changed: %d | fields changed: %d' % (banks, fields))
    for name, changed in touched:
        print('  %s: %d' % (name, changed))


if __name__ == '__main__':
    main()
