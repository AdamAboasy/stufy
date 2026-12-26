"""Validate one or more finished bank files against the rules the app enforces.

Usage:
  python3 scripts/curriculum/validate_bank.py src/data/questions/*.json

Exit code 0 means every bank passed. Anything printed under PROBLEMS is a reason
not to ship that bank: the app refuses a bank that breaks these rules, so a
worker's file that fails here must go back to them rather than be patched here.
"""
import json, re
import os
import re
import sys
from passage_rule import offenders_in_bank  # noqa: E402  (القاعدة المشتركة)

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


# A blank that splits a word. The generator that turns an answer into a gap has
# to replace a whole word: replacing the "ال" inside "بالثقافة" leaves a bare "ب"
# stuck to the gap and the rest of the word after it, and a student reads
# "المتعلقة ب______ الثقافة".
#
# Two shapes catch it. First, a single letter touching the gap. It does not
# matter whether the letter is a preposition (ب ل ك) or a conjunction (و ف): in
# "المتعلقة ب______ الثقافة" and in "النصب و______" the reader sees a bare letter
# against the underscores, and the student cannot tell whether the expected
# answer carries it. The letter belongs inside the answer ("بحالة", "والجزم"),
# so the gap replaces one whole word. Second, letters running straight on after
# the gap with no space, which means the gap ate the front of a word.
# الفراغ لازم يستبدل كلمة كاملة، والقاعدة واحدة في الأدوات كلها:
#   A) حرف ملزوق بالفراغ من غير مسافة: "ول______"، "بال______" — الفراغ أكل
#      جزء من كلمة، مرفوض.
#   B) حرف جر أو عطف واحد ملزوق بالفراغ: "و______"، "ب______" — ده هو الشكل
#      الصحيح، لأن الحرف مبيتكتبش لوحده في العربي. مقبول.
#      لكن الحرف لو واقف لوحده بمسافة: "و ______" — الحرف عريان جانب الشرطات،
#      مرفوض.
#   C) حروف ملزوقة بعد الفراغ: "______ية" معناها إن الفراغ أكل أول الكلمة.
# نفس القاعدة موجودة في src/lib/questions.ts. لو غيّرت واحدة غيّر التانية،
# واختبر الاتنين على tests/fixtures/gap-cases.json.
GAP = re.compile(r'_{3,}')
SPLIT_AFTER = re.compile(r'_{3,}[\u0621-\u064A]')
PARTICLES = 'وفبلك'
ATTACHING = 'بلك'
# سوابق بتتكتب ملزوقة: الحرف لوحده، أو الحرف + ال (بال/كال/وال/فال)، أو ل+ل
PREFIX_CLUSTERS = set(PARTICLES) | {'ال', 'بال', 'فال', 'كال', 'وال', 'لل'}
LETTER = re.compile(r'[\u0621-\u064A\u064B-\u0652\u0670\u0640]')


def _is_letter(ch):
    return bool(ch) and bool(LETTER.match(ch))



# تمرين الرسم الكتابي/الإملاء: الفراغ جوه الكلمة هو التمرين نفسه ("ba______kets"
# والإجابة "s"). مسموح بقاعدة مقيّدة بشرطين مع بعض — الإجابة ١-٣ حروف، والبنك
# بنك لغات. أي شرط مش متحقق، القاعدة العادية هي اللي تشتغل.
LANGUAGE_BANKS = ('second-french', 'second-spanish', 'second-chinese',
                  'second-italian', 'second-german', 'second-english',
                  'english', 'french')


def spelling_gap_allowed(book_key, question):
    if not any(tag in (book_key or '') for tag in LANGUAGE_BANKS):
        return False
    answer = re.sub(r'\s+', '', str(question.get('answer') or ''))
    return 1 <= len(answer) <= 3

def split_blank(question):
    """The offending snippet, or None."""
    prompt = question.get('prompt') or ''
    # التطويل مش عيب في نفسه: "بـ و______" باء جر بتطويل + واو ملزوقة بالفراغ
    # = عربي سليم. العيب لما التطويل يخبّي حرف ملزوق بالفراغ: "لـ______".
    hidden = re.search('\u0640+\\s*_{3,}', prompt)
    if hidden:
        i = hidden.start()
        return prompt[max(0, i - 20):i + 30]
    m = SPLIT_AFTER.search(prompt)
    if m:
        return prompt[max(0, m.start() - 25):m.end() + 15]
    for m in GAP.finditer(prompt):
        i = m.start()
        j = i
        while j > 0 and _is_letter(prompt[j - 1]):
            j -= 1
        glued = prompt[j:i]
        if glued:
            if glued not in PREFIX_CLUSTERS:
                return prompt[max(0, j - 20):i + len(m.group()) + 15]
        else:
            # حرف واقف لوحده بمسافة قبل الفراغ: "ب ______" معناه إن الفراغ أكل
            # "ال" من الكلمة (الصح "بال______"). لكن "و ______" و"ف ______"
            # سليمين: الواو والفاء حروف عطف بتتكتب لوحدها، والباء واللام والكاف
            # بتتلزق باللي بعدها.
            k = i
            while k > 0 and prompt[k - 1].isspace():
                k -= 1
            if k > 0 and prompt[k - 1] in ATTACHING and not (k >= 2 and _is_letter(prompt[k - 2])):
                return prompt[max(0, k - 25):i + len(m.group()) + 15]
    return None


SIGNED_NUMBER = re.compile(r'^[-\u2212\u2013\u2010\u2014]\s*[0-9\u0660-\u0669\u06F0-\u06F9]')


def normalise(value):
    """نفس قاعدة normalizeAnswer في src/lib/questions.ts.

    إشارة السالب اللي قبل رقم مباشرة بتفضل، لأن «1» و«-1» إجابتين مختلفتين.
    من غير كده الفحص بيبلّغ عن تصادم وهمي، والتصحيح (اللي بيحفظ السالب) بيفرّقهم صح.
    """
    text = str(value or '').strip()
    sign = '-' if SIGNED_NUMBER.match(text) else ''
    return sign + re.sub(r'[^\w]', '', text, flags=re.U).strip().lower()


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
        if split and not spelling_gap_allowed(bank['bookKey'], question):
            problems.append('blank splits a word: %s -> %r' % (qid, split))
        # التطويل (U+0640) مش ليه لازمة في سؤال بنكتبه، وهو اللي بيخبّي الحرف
        # الملزوق بالفراغ: "بـ ______" بيبان كأنه كلمة لوحده لأي فحص بيدوّر على
        # حرف + مسافة. وجوده في أي مكان في السؤال عيب في حد ذاته.
        if '\u0640' in (question.get('prompt') or '') or '\u0640' in str(question.get('answer') or ''):
            problems.append('prompt or answer contains a tatweel (U+0640): %s' % qid)
        # ل + ال = لل، مش لال: الإجابة "لالكتلة" معناها إن حرف الجر اتزق قدام أداة
        # التعريف بدل ما يدوب فيها.
        if str(question.get('answer') or '').startswith('لال'):
            problems.append('answer glues ل to ال instead of لل: %s' % qid)
        img = question.get('image')
        if img is not None:
            if not IMAGE_PATH.match(str(img)) or '..' in str(img):
                problems.append('bad image path (must be /questions/<bankKey>/<file>.webp): %s' % qid)
            else:
                file = os.path.join(ROOT, 'public', str(img).lstrip('/'))
                if not os.path.exists(file):
                    problems.append('image file missing: %s -> %s' % (qid, img))
                elif os.path.getsize(file) > MAX_IMAGE_BYTES:
                    problems.append('image over %dKB: %s -> %s'
                                    % (MAX_IMAGE_BYTES // 1024, qid, img))
        fmt = question.get('format')
        src = question.get('source')
        if src not in ('printed', 'authored', 'ocr-generated'):
            problems.append('question without a source label (printed|authored|ocr-generated): %s' % qid)
        if fmt == 'mcq':
            options = question.get('options') or []
            if len(options) < 2:
                problems.append('mcq without two options: %s' % qid)
            elif not any(normalise(o) == normalise(question['answer']) for o in options):
                problems.append('mcq answer is not one of its options: %s' % qid)
        elif fmt == 'blank':
            if '______' not in question.get('prompt', ''):
                problems.append('blank without a gap: %s' % qid)
        elif fmt == 'open':
            # سؤال مطبوع مقالي: السؤال زي ما هو في الكتاب، والإجابة النموذجية من
            # نص الدرس. مفيش فراغ ومفيش خيارات، وما بيتصححش آليًا.
            if question.get('options'):
                problems.append('open question carries options: %s' % qid)
        else:
            problems.append('unsupported format %r: %s' % (fmt, qid))
    known = {l['lessonId'] for l in bank.get('lessons', [])}
    orphans = {}
    for question in bank['questions']:
        lid = question.get('lessonId')
        if lid not in known:
            orphans[lid] = orphans.get(lid, 0) + 1
    for lid, n in orphans.items():
        problems.append('question lessonId not in lessons[]: %s (%d questions)' % (lid, n))

    have = {}
    for question in bank['questions']:
        have[question['lessonId']] = have.get(question['lessonId'], 0) + 1
    ranges = {}
    for lesson in bank.get('lessons', []):
        a = lesson.get('printedPage'); b = lesson.get('pageTo')
        if a is not None and b is not None:
            ranges[lesson['lessonId']] = (a, b)
    for row in bank['perLesson']:
        lid = row['lessonId']
        if have.get(lid, 0):
            continue
        span = ranges.get(lid)
        swallows = []
        if span:
            for other, other_span in ranges.items():
                if other == lid: continue
                if span[0] <= other_span[0] and other_span[1] <= span[1] and other_span != span and have.get(other, 0):
                    swallows.append(other)
        if swallows:
            problems.append('empty unit-level entry swallows %d narrower lesson(s): %s' % (len(swallows), lid))
        elif bank['bookKey'] in ALLOWED_EMPTY:
            print('   warn: lesson with no questions (allow-listed): %s' % lid, file=sys.stderr)
        else:
            if (bank['bookKey'], lid) in NON_LESSON:
                continue
            problems.append('lesson with no questions and the book is not in emptyLessonsAllowed: %s' % lid)

    def _n(a):
        # مقارنة الخيارات: تشكيل ومسافات وترقيم بس.
        # ة/ه و أ/إ/آ/ا و ى/ي **مش** بتتوحّد هنا: «فتاة» و«فتاه» سؤال عن
        # الكتابة الصحيحة، والفرق بينهم هو السؤال نفسه، مش تصادم.
        text = (a or '').strip()
        # إشارة السالب قبل رقم مباشرة بتفضل — «1» و«-1» مش نفس الخيار.
        sign = '-' if SIGNED_NUMBER.match(text) else ''
        a = text.lower()
        a = re.sub(r'[\u064B-\u0652\u0670\u0640]', '', a)
        return sign + re.sub(r'[^\w]', '', a, flags=re.UNICODE)
    for question in bank['questions']:
        blob = ' '.join(str(question.get(k) or '') for k in ('prompt', 'answer'))
        blob += ' '.join(str(o) for o in (question.get('options') or []))
        bad = sorted({ch for ch in blob if '\ue000' <= ch <= '\uf8ff'})
        if bad and question.get('id') not in ALLOWED_PUA_Q:
            problems.append('private-use / Wingdings glyph in question text: %s %r'
                            % (question.get('id'), bad))
        if question.get('format') == 'blank':
            a = re.sub(r'[\u064B-\u0652\u0670\u06D6-\u06ED]', '', question.get('answer') or '')
            a = re.sub(r'[\u0623\u0625\u0622\u0671]', '\u0627', a).replace('\u0649', '\u064a').replace('\u0629', '\u0647')
            a = re.sub(r'[^\w]|_', '', a, flags=re.UNICODE).strip()
            if not a and bank['bookKey'] not in BLANK_EMPTY_ALLOWED:
                problems.append('blank answer normalises to empty (any input grades correct): %s answer=%r'
                                % (question.get('id'), question.get('answer')))
        opts = question.get('options') or []
        if len(opts) < 2:
            continue
        seen = {}
        for opt in opts:
            seen.setdefault(_n(opt), []).append(opt)
        for group in seen.values():
            if len(group) > 1 and bank['bookKey'] not in ALLOWED_OPTION_COLLAPSE and question.get('id') not in ALLOWED_COLLAPSE_Q:
                problems.append('two options collapse to the same text after normalisation: %s (%s)'
                                % (question.get('id'), ' / '.join(map(str, group))))

    # نفس قاعدة tests/passageReference.test.ts، من نفس الملف المشترك:
    # سؤال ظاهر بيشاور على نص مش معاه لازم يتخفي أو يتاخد النص معاه.
    for qid in offenders_in_bank(bank):
        problems.append('question points at a text it does not carry (no passage, not hidden): %s' % qid)

    ids = {}
    for question in bank['questions']:
        qid = question.get('id', '?')
        ids[qid] = ids.get(qid, 0) + 1
    for qid, n in ids.items():
        if n > 1:
            problems.append('duplicate id %s appears %d times' % (qid, n))

    counted = {}
    for question in bank['questions']:
        # نفس قاعدة التطبيق: questionsForLesson بيرجّع الأسئلة اللي بتتصحح آليًا
        # بس، فالسؤال المقالي (open) ما بيتحسبش في perLesson.
        if question.get('format') not in ('blank', 'mcq'):
            continue
        counted[question['lessonId']] = counted.get(question['lessonId'], 0) + 1
    for row in bank['perLesson']:
        if row['count'] != counted.get(row['lessonId'], 0):
            problems.append('perLesson count %s for %s, found %d'
                            % (row['count'], row['lessonId'], counted.get(row['lessonId'], 0)))
    return problems



def _allowed_empty():
    """Banks allowed to keep empty lessons (recorded debt, not a silent pass)."""
    path = os.path.join(ROOT, 'src', 'data', 'ministry', 'overrides.json')
    try:
        rules = json.load(open(path, encoding='utf-8'))
    except Exception:
        return set()
    return set(rules.get('emptyLessonsAllowed', []))


ALLOWED_EMPTY = _allowed_empty()

def _non_lesson_ids():
    path = os.path.join(ROOT, 'src', 'data', 'ministry', 'overrides.json')
    try:
        rules = json.load(open(path, encoding='utf-8'))
    except Exception:
        return set()
    return {(r.get('book'), r.get('lessonId')) for r in rules.get('nonLessonLessons', [])}


NON_LESSON = _non_lesson_ids()

def _blank_empty_allowed():
    path = os.path.join(ROOT, 'src', 'data', 'ministry', 'overrides.json')
    try:
        rules = json.load(open(path, encoding='utf-8'))
    except Exception:
        return set()
    return set(rules.get('blankEmptyAnswerAllowed', []))


BLANK_EMPTY_ALLOWED = _blank_empty_allowed()

def _allowed_collapse_questions():
    path = os.path.join(ROOT, 'src', 'data', 'ministry', 'overrides.json')
    try:
        rules = json.load(open(path, encoding='utf-8'))
    except Exception:
        return set()
    return set(rules.get('optionsCollapseAllowedQuestions', []))


ALLOWED_COLLAPSE_Q = _allowed_collapse_questions()

def _allowed_pua_questions():
    path = os.path.join(ROOT, 'src', 'data', 'ministry', 'overrides.json')
    try:
        rules = json.load(open(path, encoding='utf-8'))
    except Exception:
        return set()
    return set(rules.get('puaGlyphAllowedQuestions', []))


ALLOWED_PUA_Q = _allowed_pua_questions()





def _allowed_option_collapse():
    path = os.path.join(ROOT, 'src', 'data', 'ministry', 'overrides.json')
    try:
        rules = json.load(open(path, encoding='utf-8'))
    except Exception:
        return set()
    return set(rules.get('optionsCollapseAllowed', []))


ALLOWED_OPTION_COLLAPSE = _allowed_option_collapse()


IMAGE_PATH = re.compile(r'^/questions/[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*/[A-Za-z0-9._-]+\.(webp|jpe?g|png)$')
MAX_IMAGE_BYTES = 300 * 1024

FIXTURE = os.path.join(ROOT, 'tests', 'fixtures', 'gap-cases.json')


def selftest():
    """Same fixture the app test uses, so the two rules cannot drift apart."""
    cases = json.load(open(FIXTURE, encoding='utf-8'))
    bad = 0
    for case in cases:
        got = split_blank({'prompt': case['prompt']}) is not None
        if got != case['defect']:
            bad += 1
            print('MISMATCH %r: expected defect=%s, got %s (%s)'
                  % (case['prompt'], case['defect'], got, case['why']))
    print('gap-cases: %d checked, %d mismatched' % (len(cases), bad))
    return 1 if bad else 0


def main(argv):
    if len(argv) > 1 and argv[1] == '--selftest':
        return selftest()
    if len(argv) < 2:
        raise SystemExit(__doc__)
    failed = 0
    for path in [a for a in argv[1:] if not a.startswith('--')]:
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
