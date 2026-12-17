import json, os

ov = json.load(open('src/data/ministry/overrides.json', encoding='utf-8'))
nl = {e['lessonId'] for e in ov.get('nonLessonLessons', [])}
dropped = {(e['book'], e['title']) for e in ov.get('dropLessons', [])}

s = open('src/data/ministry/term1-2026-27.ts', encoding='utf-8').read()
i = s.find('{', s.find('MINISTRY_TERM1'))
cat = json.loads(s[i:s.rfind('}') + 1])

dirq = 'src/data/questions'
rows = []
tot_all = 0
tot_real = 0
for f in sorted(os.listdir(dirq)):
    if not f.endswith('.json') or f == 'manifest.json':
        continue
    d = json.load(open(os.path.join(dirq, f), encoding='utf-8'))
    empt = [l for l in d['perLesson'] if l['count'] == 0]
    if not empt:
        continue
    tot_all += len(empt)
    real = [l for l in empt if l['lessonId'] not in nl]
    tot_real += len(real)
    if real:
        rows.append((d['bookKey'], real, d['perLesson'].__len__()))

print('empty total (raw):', tot_all)
print('empty after nonLessonLessons:', tot_real)
print('banks with real empties:', len(rows))
for k, real, n in sorted(rows, key=lambda x: -len(x[1])):
    print(k, str(len(real)) + '/' + str(n), '->', ','.join(l['lessonId'].split('|')[-1] for l in real))
