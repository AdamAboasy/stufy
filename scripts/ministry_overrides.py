#!/usr/bin/env python3
"""تطبيق تصحيحات المانيفست على بيانات MINISTRY_TERM1.

البيانات دي ملف مولَّد، فأي تصحيح يدوي بيتمسح مع أول build. التصحيحات كلها
بتتكتب في src/data/ministry/overrides.json وبتتطبّق هنا بعد التوليد.

الاستخدام المستقل (بيصلّح الملف المولَّد الموجود):
    python3 scripts/apply-ministry-overrides.py
"""
import json, re, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OVERRIDES = os.path.join(ROOT, 'src', 'data', 'ministry', 'overrides.json')


def load(path=OVERRIDES):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def apply(out, rules=None):
    """بيعدّل `out` في مكانه. بيرجّع إحصائية بالتعديلات اللي اتعملت."""
    rules = rules if rules is not None else load()
    stats = {'dropped': 0, 'renamed': 0, 'paged': 0, 'emptyChapters': 0}

    def lessons(book):
        rec = out.get(book)
        if not rec:
            return
        for ch in rec['chapters']:
            for row in ch['l']:
                yield ch, row

    for rule in rules.get('dropLessons', []):
        rec = out.get(rule['book'])
        if not rec:
            continue
        for ch in rec['chapters']:
            keep = [row for row in ch['l'] if (row[0] or '').strip() != rule['title'].strip()]
            stats['dropped'] += len(ch['l']) - len(keep)
            ch['l'] = keep

    for rule in rules.get('dropTitles', []):
        rec = out.get(rule['book'])
        if not rec:
            continue
        rx = re.compile(rule['regex'], re.I)
        for ch in rec['chapters']:
            keep = [row for row in ch['l'] if not rx.search((row[0] or '').strip())]
            stats['dropped'] += len(ch['l']) - len(keep)
            ch['l'] = keep

    for rule in rules.get('dropIndices', []):
        rec = out.get(rule['book'])
        if not rec:
            continue
        drop = set(rule['indices'])
        idx = -1
        for ch in rec['chapters']:
            keep = []
            for row in ch['l']:
                idx += 1
                if idx in drop:
                    stats['dropped'] += 1
                    continue
                keep.append(row)
            ch['l'] = keep

    for rule in rules.get('dropTitlesAll', []):
        rx = re.compile(rule['regex'], re.I)
        for book, rec in out.items():
            for ch in rec['chapters']:
                keep = [row for row in ch['l'] if not rx.search((row[0] or '').strip())]
                stats['dropped'] += len(ch['l']) - len(keep)
                ch['l'] = keep

    for rule in rules.get('renameLessons', []):
        for ch, row in lessons(rule['book']):
            if (row[0] or '').strip() == rule['from'].strip():
                row[0] = rule['to']
                stats['renamed'] += 1

    for rule in rules.get('lessonRanges', []):
        want = {r['title'].strip(): r for r in rule.get('ranges', [])}
        for ch, row in lessons(rule['book']):
            r = want.get((row[0] or '').strip())
            if not r:
                continue
            row[1] = r['from']
            if len(row) > 2:
                row[2] = r['to']
            stats['paged'] += 1

    for rule in rules.get('lessonRows', []):
        rec = out.get(rule['book'])
        if not rec:
            continue
        chs = rec['chapters']
        for grp in rule.get('chapters', []):
            idx = grp['index']
            if idx >= len(chs):
                continue
            for row in grp['rows']:
                chs[idx]['l'].append(list(row))
                stats['paged'] += 1

    for rule in rules.get('lessonPages', []):
        # تصحيح صفحات بالمكان (فصل/درس) بدل العنوان، لأن العنوان ممكن يتكرر
        # جوه الكتاب فيتصحح الصف الغلط.
        rec = out.get(rule['book'])
        if not rec:
            continue
        chs = rec['chapters']
        for fix in rule.get('pages', []):
            ci, li = fix['chapter'], fix['lesson']
            if ci >= len(chs) or li >= len(chs[ci]['l']):
                continue
            row = chs[ci]['l'][li]
            row[1] = fix['from']
            if len(row) > 2:
                row[2] = fix['to']
            else:
                row.append(fix['to'])
            stats['paged'] += 1

    for rule in rules.get('pageFixes', []):
        for ch, row in lessons(rule['book']):
            if (row[0] or '').strip() == rule.get('title', '').strip():
                if 'pageFrom' in rule:
                    row[1] = rule['pageFrom']
                if 'pageTo' in rule and len(row) > 2:
                    row[2] = rule['pageTo']
                stats['paged'] += 1

    # ملاحظة: الفصول اللي مالهاش دروس بتفضل زي ما هي — هي علامة «الفهرس مقدرش
    # يجيب دروس الفصل ده، فالخطة مقدّرة». مسحها بيكسر tests/pathCurriculum.
    return stats
