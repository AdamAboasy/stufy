#!/usr/bin/env python3
"""
يحوّل ملف فهارس كتب الوزارة (xlsx) إلى src/data/ministry/term1-2026-27.ts
الاستخدام:  python3 scripts/build-ministry-curriculum.py path/to/file.xlsx

المفتاح = "<system>|<stage>|<subjectId>|<variant>" حيث:
  system  : g (عام/ثانوية عامة) أو b (بكالوريا)
  variant : ar / en / any  (لغة تدريس المادة)
الأزهر: system = a. فهارس كتبه مسطّحة (من غير وحدات)، فبتتقسّم لجلسات بحسب نطاق الصفحات
(حوالي AZ_PAGES صفحة للجلسة) وبتتجمّع في أبواب كل AZ_PER_CHAPTER جلسات. الترم الثاني مستبعد.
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

# مواد إضافية/نشاط (بتظهر في التطبيق كمواد اختيارية)
EXTRA_IDS = [
    (r'^التربية الدينية الإسلامية', 'religion-islamic'), (r'^التربية الدينية المسيحية', 'religion-christian'),
    (r'^(الكمبيوتر و)?تكنولوجيا المعلومات والاتصالات', 'ict'),
    (r'^الإعلام التربو', 'media'), (r'^التربية المسرحية', 'theatre'), (r'^المكتبات ومهارات البحث', 'library'),
    (r'^مهارات الصناعة', 'industry-skills'), (r'^مهارات الزراعة', 'agri-skills'),
    (r'^الفلسفة والمنطق', 'philosophy'), (r'^اللغة العربية-القواعد الأساسية للنحو والصرف', 'arabic-grammar'),
    (r'^المواطنة وحقوق الإنسان', 'citizenship'), (r'^التربية الوطنية', 'national-ed'),
    (r'^الثقافة المالية', 'financial-literacy'),
]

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
    for pat, sid in EXTRA_IDS:
        if re.match(pat, n): return sid
    return None

AZ_PAGES = 8
AZ_PER_CHAPTER = 6
GENERIC = re.compile(r'^(المناقشة|التدريبات|تدريبات|أسئلة|مناقشة|مقدمة|الأنشطة|نشاط|تقويم|اختبر)', re.I)

def pick_title(ch):
    for t, _ in ch:
        if not GENERIC.search(t): return t
    return ch[0][0]
AZ_IDS = [
    (r'^اللغة العربية - الفصل الدراسي الأول', 'arabic'),
    (r'^أصول الدين', 'usul-din'), (r'^توحيد وتفسير', 'tawhid-tafsir'), (r'^حديث وسيرة', 'hadith-sira'),
    (r'التوحيد', 'tawhid'), (r'تفسير', 'tafsir'), (r'^الحديث|فتح المبدي', 'hadith'),
    (r'^الثقافة الإسلامية', 'islamic-culture'),
    (r'فقه حنفي|^الفقه الحنفي', 'fiqh-hanafi'), (r'فقه شافعي|^الفقه الشافعي', 'fiqh-shafii'),
    (r'فقه مالكي|^الفقه المالكي', 'fiqh-maliki'),
    (r'^البلاغة', 'balagha'), (r'^الصرف', 'sarf'), (r'ابن عقيل', 'nahw'), (r'^المنطق', 'mantiq'),
    (r'^تاريخ الأدب', 'tarikh-adab'), (r'^المطالعة', 'mutalaa'), (r'^العروض', 'arud'),
    (r'الميراث', 'mirath'), (r'^مذكرة الفرق', 'firaq'),
]

def azhar_id(name):
    for pat, sid in AZ_IDS:
        if re.search(pat, name): return sid
    return None

def azhar_chapters(rs):
    ents = [((r[6] or '').strip(), num(r[7])) for r in rs if (r[6] or '').strip()]
    # صفوف الملف مش دايمًا بترتيب الكتاب: بنرتّب بالصفحة (والصف من غير صفحة بيلزق في اللي قبله)
    keyed, last_pg = [], 0
    for i, (t, pg) in enumerate(ents):
        if pg is not None: last_pg = pg
        keyed.append((last_pg, i, t, pg))
    ents = [(t, pg) for _, _, t, pg in sorted(keyed)]
    chunks, cur = [], []
    for t, pg in ents:
        if cur and pg is not None and cur[0][1] is not None and pg - cur[0][1] >= AZ_PAGES:
            chunks.append(cur); cur = []
        cur.append((t, pg))
    if cur: chunks.append(cur)
    lessons = []
    for i, ch in enumerate(chunks):
        first = ch[0][1]
        nxt = next((c[0][1] for c in chunks[i + 1:] if c[0][1] is not None), None)
        last = max([p for _, p in ch if p is not None], default=first)
        end = max(last, nxt - 1) if nxt is not None and nxt - 1 >= (last or 0) and (first is not None) and nxt - 1 - first < 2 * AZ_PAGES else last
        lessons.append([pick_title(ch), first, end if (first is not None and end is not None and end > first) else None])
    out = []
    for i in range(0, len(lessons), AZ_PER_CHAPTER):
        grp = lessons[i:i + AZ_PER_CHAPTER]
        a = next((l[1] for l in grp if l[1]), None); b = max([l[2] or l[1] or 0 for l in grp] or [0])
        out.append({'t': grp[0][0] + (f' (ص {a}–{b})' if a and b and b > a else ''), 'l': grp})
    return out

def num(v):
    try: return int(str(v).strip())
    except Exception: return None

def main(path):
    wb = openpyxl.load_workbook(path, read_only=True)
    rows = list(wb['الفهرس'].iter_rows(values_only=True))[1:]
    books = collections.OrderedDict()
    for r in rows:
        grade, lang, subj, term, lvl, unit, lesson, page, status, note, url, track, system = r
        if term == 'الترم الثاني' or grade not in GRADE: continue
        books.setdefault((grade, url, subj), []).append(r)
    out = collections.OrderedDict()
    for (_g, url, subj), rs in books.items():
        grade, lang = rs[0][0], rs[0][1]
        system = 'b' if rs[0][12] == 'البكالوريا' else 'a' if rs[0][12] == 'الأزهر' else 'g'
        if system == 'a':
            sid = azhar_id(subj)
            if not sid or len(rs) < 5: continue
            chapters = azhar_chapters(rs)
            key = f"a|{GRADE[grade]}|{sid}|any"
            if key not in out and chapters: out[key] = {'src': url, 'chapters': chapters}
            continue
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
    # تصحيحات المانيفست: من src/data/ministry/overrides.json، بعد التوليد وقبل الكتابة.
    from ministry_overrides import apply as apply_overrides
    stats = apply_overrides(out)
    print('overrides:', stats)
    body = json.dumps(out, ensure_ascii=False, separators=(',', ':'))
    with open('src/data/ministry/term1-2026-27.ts', 'w', encoding='utf8') as f:
        f.write('// ملف مولَّد — لا تعدّله يدويًا. المصدر: scripts/build-ministry-curriculum.py + ملف فهارس كتب الوزارة (xlsx)\n')
        f.write('// Generated file. Ministry books, Term 1, 2026/27.\n')
        f.write('export interface MinistryChapterData { t: string; l: [string, number | null, (number | null)?][] }\n')
        f.write('export interface MinistryBookData { src: string; chapters: MinistryChapterData[] }\n')
        f.write('export const MINISTRY_TERM1: Record<string, MinistryBookData> = ' + body + ';\n')
    print(len(out), 'subjects')
    for k, v in out.items():
        print(k, len(v['chapters']), sum(len(c['l']) for c in v['chapters']))

main(sys.argv[1])
