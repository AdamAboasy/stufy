#!/usr/bin/env python3
"""
يحوّل ملف فهارس كتب الوزارة (xlsx) إلى src/data/ministry/term1-2026-27.ts
الاستخدام:  python3 scripts/build-ministry-curriculum.py path/to/file.xlsx

المفتاح = "<system>|<stage>|<subjectId>|<variant>" حيث:
  system  : g (عام/ثانوية عامة) أو b (بكالوريا)
  variant : ar / en / any  (لغة تدريس المادة)
الأزهر والترم الثاني مستبعدين (التطبيق لسه مش بيعرض مواد الأزهر).
"""
import sys, re, json, collections, openpyxl

GRADE = {'الصف الأول الإعدادي': 'prep-1', 'الصف الثاني الإعدادي': 'prep-2', 'الصف الثالث الإعدادي': 'prep-3',
         'الصف الأول الثانوي': 'sec-1', 'الصف الثاني الثانوي': 'sec-2', 'الصف الثالث الثانوي': 'sec-3'}
SKIP_UNIT = re.compile(r'ملاحق|فهرس|مسرد|مصطلحات|appendi|glossary|^index', re.I)
SKIP_EMPTY_UNIT = re.compile(r'أسئلة وتدريبات|مراجعة عامة|general review', re.I)
SKIP_BOOK = re.compile(r'التقييمات|كراسة|القصة|WB|workbook|story|اللغة اليابانية', re.I)

def variant(name, lang):
    if re.search(r'باللغة الإنجليزية|باللغة الانجليزية', name): return 'en'
    if re.search(r'باللغة الفرنسية', name): return 'fr'
    if re.search(r'باللغة العربية', name) or lang == 'عربي': return 'ar'
    return 'any'

def norm(name):
    return re.sub(r'\s*-\s*كتاب الطالب.*$', '', name).strip()

def subject_id(stage, system, name, lang):
    """اسم المادة في الملف → id المادة في التطبيق (أو None)"""
    n = norm(name)
    if SKIP_BOOK.search(name): return None
    if re.match(r'^اللغة (الإنجليزية|الفرنسية|الألمانية|الإيطالية|الإسبانية|الصينية)', n) and 'ثانية' in n:
        code = {'الإنجليزية': 'english', 'الفرنسية': 'french', 'الألمانية': 'german', 'الإيطالية': 'italian', 'الإسبانية': 'spanish', 'الصينية': 'chinese'}[re.match(r'^اللغة ([^\s\-]+)', n).group(1)]
        return 'second-' + code
    if re.match(r'^اللغة الإنجليزية', n) and 'أولى' in n: return 'english'
    if n in ('اللغة العربية',) or n.startswith('اللغة العربية') and 'كتاب الطالب' in name: return 'arabic'
    if n == 'الدراسات الاجتماعية': return 'social'
    if n.startswith('الرياضيات البحتة'): return 'math-pure'
    if n.startswith('الرياضيات العامة'): return 'math-general'
    if n.startswith('الرياضيات التطبيقية') or n.startswith('تطبيقات الرياضيات'): return 'math-applied'
    if n.startswith('الرياضيات'): return 'math'
    if n.startswith('العلوم باللغة') or n == 'العلوم': return 'science'
    if n.startswith('الفيزياء'): return 'physics'
    if n.startswith('الكيمياء'): return 'chemistry'
    if n.startswith('الأحياء'): return 'biology'
    if n.startswith('الإحصاء'): return 'statistics'
    if n.startswith('التاريخ المصري') or n == 'التاريخ': return 'history'
    if n.startswith('الجغرافيا') or n.startswith('جغرافيا'): return 'geography'
    if n.startswith('علم النفس'): return 'psychology'
    if n.startswith('البرمجة'): return 'programming'
    if n.startswith('إدارة الأعمال'): return 'business-admin'
    if n.startswith('المحاسبة'): return 'accounting'
    if n.startswith('العلوم المتكاملة'): return 'integrated-science'
    return None

def num(v):
    try: return int(str(v).strip())
    except Exception: return None

def main(path):
    wb = openpyxl.load_workbook(path, read_only=True)
    rows = list(wb['الفهرس'].iter_rows(values_only=True))[1:]
    books = collections.OrderedDict()
    for r in rows:
        grade, lang, subj, term, lvl, unit, lesson, page, status, note, url, track, system = r
        if system == 'الأزهر' or term == 'الترم الثاني' or grade not in GRADE: continue
        books.setdefault((url, subj), []).append(r)
    out = collections.OrderedDict()
    for (url, subj), rs in books.items():
        grade, lang = rs[0][0], rs[0][1]
        system = 'b' if rs[0][12] == 'البكالوريا' else 'g'
        sid = subject_id(GRADE[grade], system, subj, lang)
        if not sid: continue
        v = variant(subj, lang)
        units = []
        cur = None
        for r in rs:
            lvl, unit, lesson, page = r[4], (r[5] or '').strip(), (r[6] or '').strip(), num(r[7])
            if lvl == 'unit':
                cur = {'t': unit, 'l': []}; units.append(cur)
            elif lvl in ('lesson', 'item'):
                if unit and (cur is None or cur['t'] != unit):
                    cur = next((u for u in units if u['t'] == unit), None)
                    if cur is None: cur = {'t': unit, 'l': []}; units.append(cur)
                if cur is None: cur = {'t': 'الكتاب', 'l': []}; units.append(cur)
                if lesson: cur['l'].append([lesson, page])
        chapters = []
        for u in units:
            if SKIP_UNIT.search(u['t']): continue
            if not u['l'] and SKIP_EMPTY_UNIT.search(u['t']): continue
            chapters.append({'t': u['t'], 'l': u['l']})
        if not chapters: continue
        key = f"{system}|{GRADE[grade]}|{sid}|{v}"
        rec = out.get(key)
        if rec and 'الجزء الثاني' in subj:   # كتب البكالوريا: الجزء الأول ثم الثاني
            rec['chapters'] += chapters
        elif key not in out:
            out[key] = {'src': url, 'chapters': chapters}
    body = json.dumps(out, ensure_ascii=False, separators=(',', ':'))
    with open('src/data/ministry/term1-2026-27.ts', 'w', encoding='utf8') as f:
        f.write('// ملف مولَّد — لا تعدّله يدويًا. المصدر: scripts/build-ministry-curriculum.py + ملف فهارس كتب الوزارة (xlsx)\n')
        f.write('// Generated file. Ministry books, Term 1, 2026/27.\n')
        f.write('export interface MinistryChapterData { t: string; l: [string, number | null][] }\n')
        f.write('export interface MinistryBookData { src: string; chapters: MinistryChapterData[] }\n')
        f.write('export const MINISTRY_TERM1: Record<string, MinistryBookData> = ' + body + ';\n')
    print(len(out), 'subjects')
    for k, v in out.items():
        print(k, len(v['chapters']), sum(len(c['l']) for c in v['chapters']))

main(sys.argv[1])
