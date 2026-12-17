import json, os

s = open('src/data/ministry/term1-2026-27.ts', encoding='utf-8').read()
i = s.find('{', s.find('MINISTRY_TERM1'))
cat = json.loads(s[i:s.rfind('}') + 1])

dirq = 'src/data/questions'
banks = {}
for f in os.listdir(dirq):
    if f.endswith('.json') and f != 'manifest.json':
        d = json.load(open(os.path.join(dirq, f), encoding='utf-8'))
        banks[d['bookKey']] = d

sourceless = {
    'a|sec-1|tafsir|any', 'a|prep-3|fiqh-shafii|any', 'a|prep-3|fiqh-maliki|any',
    'a|sec-2|fiqh-shafii|any', 'a|sec-3|mirath|any', 'g|sec-1|math|en',
    'a|sec-2|arud|any',
}

rows = []
for k, d in banks.items():
    empt = [l for l in d['perLesson'] if l['count'] == 0]
    if not empt:
        continue
    tag = 'SOURCELESS' if k in sourceless else ('CAT' if k in cat else 'NO-CAT')
    rows.append((tag, k, [(l['lessonId'].split('|')[-1], l.get('title', '')) for l in empt],
                 cat.get(k, {}).get('src', '')))

rows.sort(key=lambda x: (x[0] != 'CAT', -len(x[2])))
for tag, k, empt, src in rows:
    print('[' + tag + '] ' + k + '  (' + str(len(empt)) + ' empty)')
    for lid, t in empt:
        print('     ' + lid + ' | ' + t)
    if src:
        print('     src: ' + src)
