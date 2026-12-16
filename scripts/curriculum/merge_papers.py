#!/usr/bin/env python3
"""Merge extraction output of one ministry paper into an existing bank.

The importer (import_ministerial.py) builds a bank from one source file and
overwrites it. This script keeps the same rules but adds the paper's items to a
bank that already holds other lessons:

  - only `status: grounded` items enter the bank; the rest are listed in the
    sidecar as excluded, untouched.
  - an mcq is built only from the printed options, and only when the printed
    answer is one of them.
  - an item whose prompt already exists in the bank (after normalising letters,
    diacritics and punctuation) is not added twice; it is reported as a
    duplicate.
  - lessons are the paper's own printed `topic`, mapped through the same
    BOOK_MERGE / MERGE tables the importer uses; a topic that matches an
    existing lesson title reuses that lesson.
  - perLesson counts blank + mcq only, the app's auto-marking rule.

usage: merge_papers.py <source.json> <bookKey> <bank-file.json>
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import import_ministerial as imp  # noqa: E402

ROOT = imp.ROOT
BANK_DIR = imp.BANK_DIR
SIDECAR_DIR = imp.SIDECAR_DIR


def norm(value):
    v = re.sub(r'[\u064B-\u0652\u0670\u06D6-\u06ED]', '', value or '')
    v = re.sub(r'[أإآٱ]', 'ا', v).replace('ى', 'ي').replace('ة', 'ه')
    return re.sub(r'[^\w\u0621-\u064A]', '', v)


def main(source_path, book_key, bank_file):
    data = json.load(open(source_path, encoding='utf-8'))
    items = data['items'] if isinstance(data, dict) and 'items' in data else (
        data['answered'] if isinstance(data, dict) else data)

    kept = [i for i in items if i.get('status') == 'grounded']
    rejected = [i for i in items if i.get('status') != 'grounded']

    bank_path = os.path.join(BANK_DIR, bank_file)
    bank = json.load(open(bank_path, encoding='utf-8'))
    seen = {norm(q['prompt']) for q in bank['questions']}
    title_to_lesson = {l['title']: l['lessonId'] for l in bank['lessons']}

    def group_of(item):
        topic = (item.get('topic') or '').strip()
        if topic:
            return topic
        sec = (item.get('sec') or '').strip()
        cleaned = re.sub(r'^(الأداء الصفي|الأداء المنزلي|التقييم الأسبوعي|التقييم|مجموعة [أبج]|النشاط \S+)\s*[-–]?\s*', '', sec)
        cleaned = re.sub(r'^\s*\([^)]*\)\s*[-–]?\s*', '', cleaned)
        return cleaned.strip() or sec or 'أسئلة'

    def lesson_title(item):
        topic = group_of(item)
        return imp.BOOK_MERGE.get(topic) or imp.MERGE.get(topic) or topic

    added, duplicates, skipped, unverified = [], [], [], []
    for item in kept:
        title = lesson_title(item)
        lesson_id = title_to_lesson.get(title)
        if lesson_id is None:
            lesson_id = '%s|%s' % (book_key, imp.topic_key(title))
            bank['lessons'].append({
                'lessonId': lesson_id,
                'title': title,
                'printedPage': int(item['p']),
                'pageTo': int(item['p']),
            })
            title_to_lesson[title] = lesson_id
        else:
            lesson = next(l for l in bank['lessons'] if l['lessonId'] == lesson_id)
            lesson['printedPage'] = min(lesson['printedPage'], int(item['p']))
            lesson['pageTo'] = max(lesson['pageTo'], int(item['p']))

        fmt, options = imp.item_format(item)
        if fmt == 'mcq' and (item.get('kind') or '') == 'truefalse':
            item = dict(item, a=imp.truefalse_answer(item['a']))
        if fmt is None:
            skipped.append(item)
            continue
        prompt = imp.strip_tatweel(item['q'])
        answer = imp.answer_text(item['a'])
        # ورقة بتحط علامة (√) أو (×) بدل كلمة صواب/خطأ: العلامة المطبوعة نفسها
        # هي الإجابة، بنقراها ونحوّلها لاسم الخيار المطبوع.
        if options == ['صواب', 'خطأ']:
            mark = (item.get('a') or '').strip()[:1]
            if mark in ('√', '✓', 'صح'):
                answer = 'صواب'
            elif mark in ('×', 'x', 'X', 'خطأ'):
                answer = 'خطأ'
        if options and not any(imp.same_text(o, answer) for o in options):
            # الإجابة المطبوعة بتبدأ بنص الاختيار وبعدها تعليله: «التدريب على الكتابة
            # والتلخيص؛ فقد قال المعلم...». الاختيار نفسه هو الجواب والباقي شرح مطبوع
            # مكانه ملف التدقيق — إحنا بنقرا المطبوع، مش بنألّف إجابة.
            prefixed = [o for o in options if len(imp.same_text_key(o)) >= 3
                        and imp.same_text_key(answer).startswith(imp.same_text_key(o))]
            if prefixed:
                answer = max(prefixed, key=len)
            else:
                unverified.append(item)
                continue
        key = norm(prompt)
        if key in seen:
            duplicates.append(item)
            continue
        seen.add(key)
        next_index = 1 + max([int(q['id'].rsplit('#', 1)[1]) for q in bank['questions']
                              if q['lessonId'] == lesson_id] or [0])
        question = {
            'id': '%s#%d' % (lesson_id, next_index),
            'lessonId': lesson_id,
            'format': fmt,
            'prompt': prompt,
            'answer': answer,
            'generated': True,
            'sourcePage': int(item['p']),
            'source': 'printed',
        }
        if options:
            question['options'] = options
        bank['questions'].append(question)
        added.append(question)

    # perLesson: blank + mcq only (the app auto-marks those), open items are reviewed
    counts = {}
    for q in bank['questions']:
        if q['format'] in ('blank', 'mcq'):
            counts[q['lessonId']] = counts.get(q['lessonId'], 0) + 1
    bank['perLesson'] = [{'lessonId': l['lessonId'], 'title': l['title'],
                          'count': counts.get(l['lessonId'], 0)} for l in bank['lessons']]

    json.dump(bank, open(bank_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    open(bank_path, 'a', encoding='utf-8').write('\n')

    os.makedirs(SIDECAR_DIR, exist_ok=True)
    stem = '%s.%s' % (bank_file.replace('.json', ''), os.path.basename(source_path).split('-')[0])
    sidecar = os.path.join(SIDECAR_DIR, stem + '.source.json')
    json.dump({
        'source': os.path.basename(source_path),
        'items': items,
        'excluded': ([{'reason': 'status=%s' % i.get('status'), 'item': i} for i in rejected] +
                     [{'reason': 'بدون بدائل مطبوعة', 'item': i} for i in skipped] +
                     [{'reason': 'إجابة غير متحققة — الإجابة المطبوعة مش من البدائل', 'item': i} for i in unverified] +
                     [{'reason': 'مكرر — نفس السؤال موجود في البنك', 'item': i} for i in duplicates]),
    }, open(sidecar, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

    print('%s: items %d, grounded %d, added %d, duplicates %d, no options %d, answer not in options %d'
          % (os.path.basename(source_path), len(items), len(kept), len(added),
             len(duplicates), len(skipped), len(unverified)))
    for item in rejected:
        print('  REVIEW %s p%s %s' % (item.get('n'), item.get('p'), item.get('q', '')[:60]))
    for item in unverified:
        print('  ANSWER NOT IN OPTIONS p%s %s' % (item.get('p'), item.get('q', '')[:60]))
    for item in duplicates:
        print('  DUP p%s %s' % (item.get('p'), item.get('q', '')[:60]))
    print('  bank now: lessons %d, questions %d' % (len(bank['lessons']), len(bank['questions'])))
    return 0


if __name__ == '__main__':
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    raise SystemExit(main(sys.argv[1], sys.argv[2], sys.argv[3]))
