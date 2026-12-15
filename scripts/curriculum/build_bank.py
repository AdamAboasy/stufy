"""Turn authored questions into a question bank the app can load.

Usage:
  python3 scripts/curriculum/build_bank.py "<bookKey>" /path/to/authored.json [outDir]

While a book is half done, build it into .cache/inprogress so a partial bank is
never in src/data/questions, where register_banks.py would ship it:
  python3 scripts/curriculum/build_bank.py "<bookKey>" .cache/authored/<bookKey>.json .cache/inprogress

The authored file is a JSON list of objects:
  {"lesson": <lesson index from extract>, "format": "blank" | "mcq",
   "prompt": "...", "options": ["...", "..."], "answer": "...", "sourcePage": <printed page>}

The builder adds ids, lessonIds, generated:true, perLesson counts and the lesson
list, validates the result the same way src/lib/questions.ts does, and writes
src/data/questions/<bookKey with | replaced by _>.json. It refuses to write an
invalid bank.
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ar_text import repair  # noqa: E402
import booklib  # noqa: E402

ROOT = booklib.ROOT
OUT_DIR = os.path.join(ROOT, 'src', 'data', 'questions')


def bank_name(key):
    return key.replace('|', '_') + '.json'


def normalise(value):
    return re.sub(r'[^\w]', '', value, flags=re.U).strip().lower()


def build(key, authored_path):
    ranges = booklib.lesson_ranges(key)
    authored = json.load(open(authored_path, encoding='utf-8'))
    lessons = [{'lessonId': '%s|%d' % (key, n), 'title': repair(title),
                'printedPage': first, 'pageTo': last}
               for n, (title, first, last) in enumerate(ranges)]
    buckets = {n: [] for n in range(len(ranges))}
    for item in authored:
        n = item['lesson']
        if n not in buckets:
            raise SystemExit('question points at lesson %s, book has %d' % (n, len(ranges)))
        lesson_id = '%s|%d' % (key, n)
        question = {'id': '%s#%d' % (lesson_id, len(buckets[n]) + 1),
                    'lessonId': lesson_id, 'format': item['format'],
                    'prompt': repair(item['prompt'])}
        if item.get('options'):
            question['options'] = [repair(o) for o in item['options']]
        question['answer'] = repair(item['answer'])
        question['generated'] = True
        question['sourcePage'] = item.get('sourcePage', ranges[n][1])
        buckets[n].append(question)

    questions = [q for n in range(len(ranges)) for q in buckets[n]]
    problems = []
    for q in questions:
        if not q['answer'].strip():
            problems.append('question without an answer: ' + q['id'])
        if not q['generated']:
            problems.append('question not marked as generated: ' + q['id'])
        if q['format'] == 'mcq':
            if not q.get('options') or len(q['options']) < 2:
                problems.append('mcq without options: ' + q['id'])
            elif not any(normalise(o) == normalise(q['answer']) for o in q['options']):
                problems.append('mcq answer is not one of its options: ' + q['id'])
        if q['format'] == 'blank' and '______' not in q['prompt']:
            problems.append('blank without a gap: ' + q['id'])
        if q['format'] not in ('blank', 'mcq'):
            problems.append('unsupported format: ' + q['id'])
    if problems:
        print('INVALID BANK, nothing written:')
        for p in problems:
            print('  ' + p)
        raise SystemExit(1)

    bank = {'bookKey': key, 'generated': True, 'questions': questions,
            'perLesson': [{'lessonId': lessons[n]['lessonId'], 'title': lessons[n]['title'],
                           'count': len(buckets[n])} for n in range(len(ranges))],
            'lessons': lessons}
    path = os.path.join(OUT_DIR, bank_name(key))
    json.dump(bank, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    return path, bank


def main(argv):
    if len(argv) not in (3, 4):
        raise SystemExit(__doc__)
    if len(argv) == 4:
        global OUT_DIR
        OUT_DIR = os.path.abspath(argv[3])
        os.makedirs(OUT_DIR, exist_ok=True)
    path, bank = build(argv[1], argv[2])
    empty = [p['lessonId'] for p in bank['perLesson'] if p['count'] == 0]
    print('wrote %s' % path)
    print('lessons %d, questions %d, lessons with questions %d'
          % (len(bank['lessons']), len(bank['questions']),
             sum(1 for p in bank['perLesson'] if p['count'])))
    if empty:
        print('lessons with no questions (must be named in your report): %s' % ', '.join(empty))


if __name__ == '__main__':
    main(sys.argv)
