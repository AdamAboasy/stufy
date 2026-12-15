"""Validate one or more finished bank files against the rules the app enforces.

Usage:
  python3 scripts/curriculum/validate_bank.py src/data/questions/*.json

Exit code 0 means every bank passed. Anything printed under PROBLEMS is a reason
not to ship that bank: the app refuses a bank that breaks these rules, so a
worker's file that fails here must go back to them rather than be patched here.
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


# A blank that splits a word. The generator that turns an answer into a gap has
# to replace a whole word: replacing the "ال" inside "بالثقافة" leaves a bare "ب"
# stuck to the gap and the rest of the word after it, and a student reads
# "المتعلقة ب______ الثقافة". Two shapes catch it: a one-letter preposition stuck
# to the gap when the article follows or the answer itself carries the article,
# and a gap with letters immediately after it and no space.
SPLIT_PREFIX = re.compile(r"(?<![\u0621-\u064A])([بلك])\s*_{3,}")
SPLIT_AFTER = re.compile(r'_{3,}[\u0621-\u064A]')
ARTICLE_NEXT = re.compile(r'\s+ال')


def split_blank(question):
    """The offending snippet, or None. Only ب ل ك: و and ف are conjunctions that
    attach to a following word legitimately, so they are not evidence of a split."""
    prompt = question.get('prompt') or ''
    m = SPLIT_AFTER.search(prompt)
    if m:
        return prompt[max(0, m.start() - 25):m.end() + 15]
    for m in SPLIT_PREFIX.finditer(prompt):
        rest = prompt[m.end():]
        if ARTICLE_NEXT.match(rest) or str(question.get('answer') or '').startswith('ال'):
            return prompt[max(0, m.start() - 25):m.end() + 20]
    return None


def normalise(value):
    return re.sub(r'[^\w]', '', value, flags=re.U).strip().lower()


def check(path):
    problems = []
    try:
        bank = json.load(open(path, encoding='utf-8'))
    except Exception as exc:                                  # noqa: BLE001
        return ['not readable JSON: %s' % exc]
    name = os.path.basename(path)
    for field in ('bookKey', 'generated', 'questions', 'perLesson', 'lessons'):
        if field not in bank:
            problems.append('missing field: %s' % field)
    if problems:
        return problems
    expected = bank['bookKey'].replace('|', '_') + '.json'
    if name != expected:
        problems.append('file name %s should be %s for bookKey %s' % (name, expected, bank['bookKey']))
    if not bank['generated']:
        problems.append('bank is not marked as generated')
    lessons = {l['lessonId'] for l in bank['lessons']}
    if len(bank['lessons']) != len(bank['perLesson']):
        problems.append('lessons and perLesson have different lengths')
    for question in bank['questions']:
        qid = question.get('id', '?')
        if not question.get('answer', '').strip():
            problems.append('question without an answer: %s' % qid)
        if not question.get('generated'):
            problems.append('question not marked as generated: %s' % qid)
        if question.get('lessonId') not in lessons:
            problems.append('question points at a lesson that is not in lessons[]: %s' % qid)
        if not isinstance(question.get('sourcePage'), int):
            problems.append('question without a numeric sourcePage: %s' % qid)
        split = split_blank(question)
        if split:
            problems.append('blank splits a word: %s -> %r' % (qid, split))
        fmt = question.get('format')
        if fmt == 'mcq':
            options = question.get('options') or []
            if len(options) < 2:
                problems.append('mcq without two options: %s' % qid)
            elif not any(normalise(o) == normalise(question['answer']) for o in options):
                problems.append('mcq answer is not one of its options: %s' % qid)
        elif fmt == 'blank':
            if '______' not in question.get('prompt', ''):
                problems.append('blank without a gap: %s' % qid)
        else:
            problems.append('unsupported format %r: %s' % (fmt, qid))
    counted = {}
    for question in bank['questions']:
        counted[question['lessonId']] = counted.get(question['lessonId'], 0) + 1
    for row in bank['perLesson']:
        if row['count'] != counted.get(row['lessonId'], 0):
            problems.append('perLesson count %s for %s, found %d'
                            % (row['count'], row['lessonId'], counted.get(row['lessonId'], 0)))
    return problems


def main(argv):
    if len(argv) < 2:
        raise SystemExit(__doc__)
    failed = 0
    for path in argv[1:]:
        problems = check(path)
        rel = os.path.relpath(path, ROOT)
        if problems:
            failed += 1
            print('FAIL %s' % rel)
            for problem in problems[:20]:
                print('   %s' % problem)
            if len(problems) > 20:
                print('   ... and %d more' % (len(problems) - 20))
        else:
            bank = json.load(open(path, encoding='utf-8'))
            print('OK   %s  (%d questions, %d lessons)'
                  % (rel, len(bank['questions']), len(bank['lessons'])))
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
