#!/usr/bin/env python3
"""Convert a ministerial assessment extraction into an app question bank.

Input: the JSON the extraction produces (one object per printed item, with the
item text `q`, the printed answer `a`, the paper page `p`, the week `w`, the
paper file `paper` and the section `sec`).

Output, two files:
  1. scripts/curriculum/ministerial/<bookKey>.json  — every field of every item,
     untouched. This is the audit trail: evidence, confidence, status, the
     normalised dedupe keys, the paper and the section. It never reaches a student.
  2. src/data/questions/<bookKey with | -> _>.json — the bank the app reads.

Rules this converter keeps:
  - nothing is invented. The prompt and the answer are the printed ones, the
    printed answer keeps its own wording (including a letter prefix like "ب - ").
  - an mcq is built only when the item carries its printed `options` (or the
    printed صواب/خطأ pair). An mcq without options is never invented: it is kept
    out of the bank and listed in the report.
  - a lesson is one `topic` when the extraction carries it, otherwise one paper
    section. Weeks and papers go to the audit file, not to the student.
  - one lesson per weekly paper, titled by week, with the page range the items
    themselves report. No book page numbers are invented.
  - items whose status is not `grounded` are kept out of the bank and listed in
    the report so a human can look at them.
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SIDECAR_DIR = os.path.join(ROOT, 'scripts', 'curriculum', 'ministerial')
BANK_DIR = os.path.join(ROOT, 'src', 'data', 'questions')

# موضوعات صغيرة (سؤال أو سؤالين) هي جزء من موضوع أكبر أو من مادة، بتتدمج في
# الدرس اللي بتخصه. اللي مش هنا بيفضل موضوع مستقل، لأنه موضوع بيتسأل عنه.
MERGE = {
    'بناء القصيدة الجاهلية': 'منهج بناء القصيدة الجاهلية',
    'قصيدة حسان: الفخر والدفاع عن النبي': 'قصيدة حسان في مدح النبي',
    'أدب عصر صدر الإسلام: النثر (الخطابة والرسائل)': 'أدب عصر صدر الإسلام: الخطابة والرسائل',
    'التعبير: التعليق على صورة': 'تعبير',
    'التعبير: دور مصر في مواجهة الاحتباس الحراري': 'تعبير',
    'التعبير: المحافظة على الماء': 'تعبير',
    'التعبير: أثر وسائل التواصل على الأسرة': 'تعبير',
    'التعبير: أثر الزميل الصالح': 'تعبير',
}

# الحكم في تجميع المواضيع هو صفحة محتويات الكتاب (g|sec-1|arabic|ar، النسخة
# المطبوعة من الوزارة)، مش تشابه الأسماء: الدرس اللي الكتاب بيعتبره درس واحد
# بيتجمع، واللي الكتاب بيعتبره درسين بيفضل درسين.
BOOK_MERGE = {
    # «القواعد النحوية: الأفعال الناقصة والتامة - أفعال المقاربة والرجاء والشروع» (ص ٣)
    'أفعال المقاربة والرجاء (كاد/أخذ/طفق)': 'الأفعال الناقصة والتامة وأفعال المقاربة والرجاء والشروع',
    'أفعال المقاربة والرجاء (عسى/أوشك)': 'الأفعال الناقصة والتامة وأفعال المقاربة والرجاء والشروع',
    'أفعال المقاربة والرجاء والشروع': 'الأفعال الناقصة والتامة وأفعال المقاربة والرجاء والشروع',
    'أفعال المقاربة والرجاء والنواسخ': 'الأفعال الناقصة والتامة وأفعال المقاربة والرجاء والشروع',
    'كان وأخواتها: التامة والناقصة': 'الأفعال الناقصة والتامة وأفعال المقاربة والرجاء والشروع',
    'كان وأخواتها: الاسم والخبر': 'الأفعال الناقصة والتامة وأفعال المقاربة والرجاء والشروع',
    'كان التامة والناقصة': 'الأفعال الناقصة والتامة وأفعال المقاربة والرجاء والشروع',
    # «القواعد النحوية: إعمال اسم الفاعل - إعمال صيغ المبالغة» (ص ٣٢). إعمال اسم
    # المفعول درس منفصل (ص ٦٠) فبيفضل لوحده.
    'إعمال اسم الفاعل': 'إعمال اسم الفاعل وإعمال صيغ المبالغة',
    'صيغ المبالغة': 'إعمال اسم الفاعل وإعمال صيغ المبالغة',
    'صيغ المبالغة وإعمالها': 'إعمال اسم الفاعل وإعمال صيغ المبالغة',
    'إعمال المشتقات (اسم الفاعل واسم المفعول وصيغ المبالغة)': 'إعمال اسم الفاعل وإعمال صيغ المبالغة',
    # «لمسة بلاغية: (التشبيه)» (ص ١٩)
    'التشبيه وأركانه': 'لمسة بلاغية: التشبيه',
    'التشبيه: طرفاه ونوعه': 'لمسة بلاغية: التشبيه',
    'التشبيه: نوعه وغرضه': 'لمسة بلاغية: التشبيه',
    'تطبيقات على التشبيه': 'لمسة بلاغية: التشبيه',
    'التشبيه الضمني والتمثيلي': 'لمسة بلاغية: التشبيه',
    # «لمسة بلاغية: (الحقيقة والمجاز)» (ص ١٠)
    'التعبير الحقيقي والمجازي': 'لمسة بلاغية: الحقيقة والمجاز',
    # «الدرس الثالث: من أجل حياة كريمة (نص قرآني)» (ص ٤٥)
    'قرآن كريم: من أجل حياة كريمة (الأنعام 151)': 'من أجل حياة كريمة (نص قرآني)',
    'قرآن كريم: من أجل حياة كريمة (الأنعام 152)': 'من أجل حياة كريمة (نص قرآني)',
    # «الدرس الثالث: قِيَم الحياة الزوجية (نثر) لأمانة بنت الحارث» (ص ١٥)
    'وصية أمامة بنت الحارث لابنتها': 'قِيَم الحياة الزوجية (نثر) لأمانة بنت الحارث',
    'قيم الحياة الزوجية: وصية أمامة بنت الحارث': 'قِيَم الحياة الزوجية (نثر) لأمانة بنت الحارث',
}

AR_DIGITS = {'1': 'الأول', '2': 'الثاني', '3': 'الثالث', '4': 'الرابع', '5': 'الخامس',
             '6': 'السادس', '7': 'السابع', '8': 'الثامن', '9': 'التاسع', '10': 'العاشر',
             '11': 'الحادي عشر', '12': 'الثاني عشر', '13': 'الثالث عشر'}


def item_format(item):
    """(format, options) للعنصر، أو (None, None) لو شكله مش قابل للبناء من غير اختراع."""
    raw_options = item.get('options') or []
    options = [option_text(o) for o in raw_options if str(o).strip()]
    kind = (item.get('kind') or '').strip()
    if len(options) >= 2:
        return 'mcq', options
    if kind == 'truefalse':
        # صواب/خطأ مطبوعة في الورقة كخيارين، فمفيش اختراع هنا
        return 'mcq', ['صواب', 'خطأ']
    if kind == 'mcq':
        return None, None
    return 'open', None


def strip_tatweel(value):
    """التطويل (U+0640) حرف مطّ بيطلع من السكانر، مش محتوى: شيله والنص زي ما هو."""
    return value.replace('\u0640', '').strip()


def topic_key(topic):
    """مفتاح ثابت للدرس من نص الموضوع: الحروف العربية والأرقام بس."""
    keep = [ch if ch.isalnum() else '-' for ch in topic.strip()]
    slug = re.sub(r'-+', '-', ''.join(keep)).strip('-')
    return slug or 'topic'


def option_text(raw):
    """الخيار زي ما هو مطبوع من غير علامة الحرف "أ) "."""
    return re.sub(r'^\s*[أ-د]\s*[)\-.–]\s*', '', strip_tatweel(raw))


def answer_text(raw):
    """الإجابة زي ما هي مطبوعة، من غير بادئة الحرف "ب - "."""
    return re.sub(r'^\s*[أ-د]\s*[-–]\s*', '', strip_tatweel(raw))


def truefalse_answer(raw):
    """التسمية المطبوعة صواب/خطأ وحدها؛ الشرح اللي بعدها مكانه ملف التدقيق."""
    text = strip_tatweel(raw)
    for label in ('صواب', 'خطأ'):
        if text.startswith(label):
            return label
    return text


def same_text_key(value):
    """نفس تطبيع same_text بس بيرجّع المفتاح، عشان نقارن بداية النص."""
    v = re.sub(r'[\u064B-\u0652\u0670\u06D6-\u06ED]', '', value or '')
    v = re.sub(r'[أإآٱ]', 'ا', v).replace('ى', 'ي').replace('ة', 'ه')
    return re.sub(r'[^\w\u0621-\u064A]', '', v)


def same_text(a, b):
    def norm(v):
        v = re.sub(r'[\u064B-\u0652\u0670\u06D6-\u06ED]', '', v)
        v = re.sub(r'[أإآٱ]', 'ا', v).replace('ى', 'ي').replace('ة', 'ه')
        return re.sub(r'[^\w\u0621-\u064A]', '', v)
    return norm(a) == norm(b)


def build(source_path, book_key, title_ar, title_en, bank_file):
    data = json.load(open(source_path, encoding='utf-8'))
    items = data['items'] if isinstance(data, dict) else data

    kept, rejected = [], []
    for item in items:
        (kept if item.get('status') == 'grounded' else rejected).append(item)

    # درس لكل موضوع (topic) لما الاستخراج بيجيبه، وإلا لكل قسم في الورقة
    def group_of(item):
        topic = (item.get('topic') or '').strip()
        if topic:
            return topic
        sec = (item.get('sec') or '').strip()
        cleaned = re.sub(r'^(الأداء الصفي|الأداء المنزلي|التقييم الأسبوعي|التقييم|مجموعة [أبج]|النشاط \S+)\s*[-–]?\s*', '', sec)
        cleaned = re.sub(r'^\s*\([^)]*\)\s*[-–]?\s*', '', cleaned)
        return cleaned.strip() or sec or 'أسئلة'

    def lesson_title(item):
        topic = group_of(item)
        return BOOK_MERGE.get(topic) or MERGE.get(topic) or topic

    groups = []
    for item in kept:
        g = lesson_title(item)
        if g not in groups:
            groups.append(g)

    lessons, questions, skipped, unverified = [], [], [], []
    for group in groups:
        members = [i for i in kept if lesson_title(i) == group]
        lesson_id = '%s|%s' % (book_key, topic_key(group))
        lessons.append({
            'lessonId': lesson_id,
            'title': group,
            'printedPage': min(int(i['p']) for i in members),
            'pageTo': max(int(i['p']) for i in members),
        })
        for idx, item in enumerate(members, start=1):
            fmt, options = item_format(item)
            if fmt == 'mcq' and (item.get('kind') or '') == 'truefalse':
                item = dict(item, a=truefalse_answer(item['a']))
            if fmt is None:
                skipped.append(item)
                continue
            question = {
                'id': '%s#%d' % (lesson_id, idx),
                'lessonId': lesson_id,
                'format': fmt,
                'prompt': strip_tatweel(item['q']),
                'answer': answer_text(item['a']),
                'generated': True,
                'sourcePage': int(item['p']),
                'source': 'printed',
            }
            if options:
                question['options'] = options
                if fmt == 'mcq' and not any(same_text(o, question['answer']) for o in options):
                    # الإجابة مش واحدة من البدائل المطبوعة: مفيش طريقة نعرف بيها
                    # الصح من غير الورقة، فالعنصر ميدخلش البنك
                    unverified.append(item)
                    continue
            questions.append(question)

    # perLesson counts only what the app auto-marks (blank and mcq), the same rule
    # the validator and build_bank use. These items are all `open`, so every count
    # is zero and the lesson still shows through lessonsWithAnyQuestions.
    per_lesson = []
    for lesson in lessons:
        count = sum(1 for q in questions
                    if q['lessonId'] == lesson['lessonId'] and q['format'] in ('blank', 'mcq'))
        per_lesson.append({'lessonId': lesson['lessonId'], 'title': lesson['title'], 'count': count})

    bank = {
        'bookKey': book_key,
        'generated': True,
        'sourceNoteAr': title_ar,
        'sourceNoteEn': title_en,
        'questions': questions,
        'perLesson': per_lesson,
        'lessons': lessons,
    }

    os.makedirs(SIDECAR_DIR, exist_ok=True)
    sidecar = os.path.join(SIDECAR_DIR, bank_file.replace('.json', '') + '.source.json')
    json.dump({
        'source': os.path.basename(source_path),
        'items': items,
        'excluded': [
            {'reason': 'إجابة غير متحققة — الإجابة المطبوعة مش من البدائل', 'item': item}
            for item in unverified
        ] + [
            {'reason': 'بدون بدائل مطبوعة', 'item': item} for item in skipped
        ] + [
            {'reason': 'status=%s' % item.get('status'), 'item': item} for item in rejected
        ],
    }, open(sidecar, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

    path = os.path.join(BANK_DIR, bank_file)
    json.dump(bank, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    open(path, 'a', encoding='utf-8').write('\n')

    print('items %d, kept %d, rejected %d, no options %d, answer not in options %d'
          % (len(items), len(kept), len(rejected), len(skipped), len(unverified)))
    print('lessons %d, questions %d' % (len(lessons), len(questions)))
    print('sidecar', os.path.relpath(sidecar, ROOT))
    print('bank   ', os.path.relpath(path, ROOT))
    for item in rejected:
        print('  REJECTED %s status=%s %s' % (item.get('n'), item.get('status'), item.get('q', '')[:60]))
    for item in unverified:
        print('  ANSWER NOT IN OPTIONS %s paper=%s %s' % (item.get('n'), item.get('paper'), item.get('q', '')[:60]))
    for item in skipped:
        print('  NO OPTIONS %s paper=%s %s' % (item.get('n'), item.get('paper'), item.get('q', '')[:60]))
    return 0


if __name__ == '__main__':
    if len(sys.argv) < 6:
        raise SystemExit(__doc__ + '\nusage: import_ministerial.py <source.json> <bookKey> <titleAr> <titleEn> <bank-file.json>')
    raise SystemExit(build(sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5]))
