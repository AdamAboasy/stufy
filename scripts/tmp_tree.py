import json, os

ov = json.load(open('src/data/ministry/overrides.json', encoding='utf-8'))
nl = {e['lessonId'] for e in ov.get('nonLessonLessons', [])}

dirq = 'src/data/questions'
banks = qs = lessons = empty = 0
light = []
for f in sorted(os.listdir(dirq)):
    if not f.endswith('.json') or f == 'manifest.json':
        continue
    d = json.load(open(os.path.join(dirq, f), encoding='utf-8'))
    banks += 1
    qs += len(d['questions'])
    for l in d['perLesson']:
        lessons += 1
        if l['lessonId'] in nl:
            continue
        if l['count'] == 0:
            empty += 1
        elif l['count'] < 15:
            light.append((d['bookKey'], l['lessonId'].split('|')[-1], l['count'], l.get('title', '')))

print('banks', banks, 'questions', qs, 'lessons', lessons, 'empty_real', empty, 'light_lt15', len(light))

lines = ['# دروس خفيفة (أقل من 15 سؤال) — قايمة للتعميق لاحقًا', '']
lines.append('إجمالي: ' + str(len(light)) + ' درس')
lines.append('')
for bk, lid, c, t in light:
    lines.append('- ' + bk + '|' + lid + ' — ' + str(c) + ' — ' + (t or '(بلا عنوان)'))
open('/downloads/light_lessons.md', 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
print('wrote /downloads/light_lessons.md')
