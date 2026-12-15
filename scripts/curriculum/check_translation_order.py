#!/usr/bin/env python3
"""Check that a translated bank follows its source bank's lesson order and pages.

Usage:
    python3 scripts/curriculum/check_translation_order.py \
        src/data/questions/g_prep-3_math_ar.json \
        src/data/questions/g_prep-3_math_fr.json

Two banks that are translations of each other must agree on
  * the number of lessons,
  * the order of lessons (same pageTo sequence),
  * and every `authored` question in the translation must sit in a lesson that
    has a source question on the same `sourcePage`.

Matching on page numbers alone is not enough: a book can share pagination with
its translation and still order the lessons differently. The pageTo sequence is
the order check; the sourcePage anchor is the per-question check.
"""
import json
import sys
import collections


def num(lesson_id):
    return lesson_id.rsplit('|', 1)[-1]


def main(src_path, tr_path):
    src = json.load(open(src_path, encoding='utf-8'))
    tr = json.load(open(tr_path, encoding='utf-8'))
    problems = []

    if len(src['lessons']) != len(tr['lessons']):
        problems.append('lesson count differs: %d vs %d'
                        % (len(src['lessons']), len(tr['lessons'])))

    a_pages = [l.get('pageTo') for l in src['lessons']]
    b_pages = [l.get('pageTo') for l in tr['lessons']]
    if a_pages != b_pages:
        problems.append('lesson order differs (pageTo sequences are not equal)')
        for a, b in zip(src['lessons'], tr['lessons']):
            if a.get('pageTo') != b.get('pageTo'):
                print('  %s p%s  ||  %s p%s'
                      % (a['lessonId'], a.get('pageTo'),
                         b['lessonId'], b.get('pageTo')))

    src_pages = collections.defaultdict(set)
    for q in src['questions']:
        src_pages[num(q['lessonId'])].add(q.get('sourcePage'))

    anchored = unanchored = 0
    for q in tr['questions']:
        if q.get('source') != 'authored':
            continue
        if q.get('sourcePage') in src_pages.get(num(q['lessonId']), set()):
            anchored += 1
        else:
            unanchored += 1
            if unanchored <= 10:
                print('  unanchored: %s page %s' % (q['id'], q.get('sourcePage')))

    print('%s vs %s' % (src_path.split('/')[-1], tr_path.split('/')[-1]))
    print('  lessons: %d / %d' % (len(src['lessons']), len(tr['lessons'])))
    print('  authored questions anchored to a same-page source question: %d' % anchored)
    print('  unanchored: %d' % unanchored)
    if problems:
        for p in problems:
            print('  PROBLEM: %s' % p)
        return 1
    if unanchored:
        print('  PROBLEM: %d authored questions sit on a page the source bank does not use in that lesson'
              % unanchored)
        return 1
    print('  OK')
    return 0


if __name__ == '__main__':
    if len(sys.argv) != 3:
        print(__doc__)
        sys.exit(2)
    sys.exit(main(sys.argv[1], sys.argv[2]))
