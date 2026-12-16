import json
import glob
import collections

ov = json.load(open('src/data/ministry/overrides.json', encoding='utf-8'))
allowed = set(ov.get('emptyLessonsAllowed') or [])
for f in glob.glob('src/data/questions/*.json'):
    d = json.load(open(f, encoding='utf-8'))
    if d['bookKey'] in allowed:
        continue
    c = collections.Counter(q['lessonId'] for q in d['questions'])
    empty = [l['lessonId'] for l in d.get('lessons', []) if c.get(l['lessonId'], 0) == 0]
    if not empty:
        continue
    keep = {l['lessonId'] for l in d['lessons'] if c.get(l['lessonId'], 0) > 0}
    d['lessons'] = [l for l in d['lessons'] if l['lessonId'] in keep]
    d['questions'] = [q for q in d['questions'] if q['lessonId'] in keep]
    order = {l['lessonId']: i for i, l in enumerate(d['lessons'])}
    by = collections.defaultdict(list)
    for q in d['questions']:
        by[q['lessonId']].append(q)
    final = []
    for lid, i in sorted(order.items(), key=lambda kv: kv[1]):
        for n, q in enumerate(by.get(lid, []), 1):
            q['id'] = '%s|%d#%d' % (d['bookKey'], i, n)
            final.append(q)
    d['questions'] = final
    cc = collections.Counter(q['lessonId'] for q in final if q.get('format') in ('blank', 'mcq'))
    d['perLesson'] = [{'lessonId': l['lessonId'], 'title': l.get('title', ''), 'count': cc.get(l['lessonId'], 0)} for l in d['lessons']]
    json.dump(d, open(f, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('dropped', len(empty), 'empty lessons from', d['bookKey'], [e.split('|')[-1] for e in empty])
