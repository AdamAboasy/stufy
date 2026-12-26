"""Turn authored questions into a question bank the app can load.

Usage:
  python3 scripts/curriculum/build_bank.py "<bookKey>" /path/to/authored.json [outDir]

While a book is half done, build it into .cache/inprogress so a partial bank is
never in src/data/questions, where register_banks.py would ship it:
  python3 scripts/curriculum/build_bank.py "<bookKey>" .cache/authored/<bookKey>.json .cache/inprogress

The authored file is a JSON list of objects, or an object with a "questions" list
plus optional "sourceNoteAr" (Arabic) and "sourceNoteEn" (English) strings that
are copied onto the bank. The older spellings "sourceNote" and "note" are read as
aliases and rewritten under the canonical names. Notes already on the bank file are preserved across
rebuilds, because they are the only record of how the source text was obtained:
  {"lesson": <lesson index from extract>, "format": "blank" | "mcq" | "open",
   "prompt": "...", "options": ["...", "..."], "answer": "...", "sourcePage": <printed page>,
   "source": "printed" | "authored" | "ocr-generated"}

"open" is a printed question kept word for word (علل لما يأتي، ماذا تعرف عن، فسر) whose
answer is the lesson text's own sentence: no gap, no options, and the app reveals the
answer after the student thinks about it. Every item must say whether it was printed
in the book or authored from the lesson text; the builder refuses an unlabelled item.

The builder adds ids, lessonIds, generated:true, perLesson counts and the lesson
list, validates the result the same way src/lib/questions.ts does, and writes
src/data/questions/<bookKey with | replaced by _>.json. It refuses to write an
invalid bank.
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ar_text import repair  # noqa: E402
import booklib  # noqa: E402
from validate_bank import split_blank  # noqa: E402

ROOT = booklib.ROOT
OUT_DIR = os.path.join(ROOT, 'src', 'data', 'questions')


def bank_name(key):
    return key.replace('|', '_') + '.json'


def normalise(value):
    return re.sub(r'[^\w]', '', value, flags=re.U).strip().lower()


CANONICAL_NOTES = ('sourceNoteAr', 'sourceNoteEn')
# sourceNote and note are older spellings found in banks written before the field
# names were settled. They are read, and written back under the canonical names,
# so no note is lost and nothing new is written under an old name.
NOTE_ALIASES = {'sourceNote': 'sourceNoteAr', 'note': 'sourceNoteEn'}


def pick_notes(source):
    """Read the source notes from a dict, canonical names first, aliases after."""
    notes = {}
    if not isinstance(source, dict):
        return notes
    for name in CANONICAL_NOTES:
        value = source.get(name)
        if isinstance(value, str) and value.strip():
            notes[name] = value.strip()
    for alias, canonical in NOTE_ALIASES.items():
        value = source.get(alias)
        if canonical not in notes and isinstance(value, str) and value.strip():
            notes[canonical] = value.strip()
    return notes


def build(key, authored_path):
    ranges = booklib.lesson_ranges(key)
    authored = json.load(open(authored_path, encoding='utf-8'))
    # The authored file may be a plain list of questions, or an object carrying
    # the list plus the source notes that describe how the text was obtained.
    notes = pick_notes(authored) if isinstance(authored, dict) else {}
    if isinstance(authored, dict):
        authored = authored['questions']
    lessons = [{'lessonId': '%s|%d' % (key, n), 'title': repair(title),
                'printedPage': first, 'pageTo': last}
               for n, (title, first, last) in enumerate(ranges)]
    buckets = {n: [] for n in range(len(ranges))}
    for item in authored:
        n = item['lesson']
        if n not in buckets:
            raise SystemExit('question points at lesson %s, book has %d' % (n, len(ranges)))
        lesson_id = '%s|%d' % (key, n)
        question = {'id': '%s#%d' % (lesson_id, len(buckets[n]) + 1),
                    'lessonId': lesson_id, 'format': item['format'],
                    'prompt': repair(item['prompt'])}
        if item.get('options'):
            question['options'] = [repair(o) for o in item['options']]
        question['answer'] = repair(item['answer'])
        question['generated'] = True
        question['sourcePage'] = item.get('sourcePage', ranges[n][1])
        question['source'] = item.get('source')
        # الصورة بتتمرر زي ما هي: من غير السطرين دول أي سؤال بصورة كان بيتشال
        # بصمت وقت البناء، والطالب بيشوف سؤال مالوش معنى.
        if item.get('image'):
            question['image'] = item['image']
        # ووصف الشكل كمان: من غيره السؤال بيتبني من غير ما نعرف هو بيشاور على إيه
        if item.get('figure'):
            question['figure'] = repair(item['figure'])
        if item.get('answerNote'):
            question['answerNote'] = repair(item['answerNote'])
        # حقول البنوك الخارجية: النص اللي السؤال بيعتمد عليه، واسم الكتاب المطبوع،
        # ومرجع الصفحة/البند، ومصدر الإجابة. كانت بتتبني بإيد قبل كده، والـ builder
        # كان بيرميها، فالسؤال بيوصل للطالب من غير القطعة اللي بيقرأها.
        for extra in ('passage', 'sourceBook', 'sourceBookEn', 'sourceRef',
                      'answerSource', 'answerStatus'):
            value = item.get(extra)
            if isinstance(value, str) and value.strip():
                question[extra] = repair(value)
        for extra in ('sourceNumber', 'printedPage'):
            value = item.get(extra)
            if isinstance(value, int):
                question[extra] = value
        buckets[n].append(question)

    questions = [q for n in range(len(ranges)) for q in buckets[n]]
    problems = []
    for q in questions:
        if not q['answer'].strip():
            problems.append('question without an answer: ' + q['id'])
        if not q['generated']:
            problems.append('question not marked as generated: ' + q['id'])
        if q['format'] == 'mcq':
            if not q.get('options') or len(q['options']) < 2:
                problems.append('mcq without options: ' + q['id'])
            elif not any(normalise(o) == normalise(q['answer']) for o in q['options']):
                problems.append('mcq answer is not one of its options: ' + q['id'])
        if q['format'] == 'blank' and '______' not in q['prompt']:
            problems.append('blank without a gap: ' + q['id'])
        if q['format'] == 'open' and q.get('options'):
            problems.append('open question carries options: ' + q['id'])
        if q.get('source') not in ('printed', 'authored', 'ocr-generated'):
            problems.append('question without a source label (printed|authored|ocr-generated): ' + q['id'])
        if q['format'] not in ('blank', 'mcq', 'open'):
            problems.append('unsupported format: ' + q['id'])
        snippet = split_blank(q)
        if snippet:
            problems.append('blank splits a word, reword it: %s -> %r' % (q['id'], snippet))
    if problems:
        print('INVALID BANK, nothing written:')
        for p in problems:
            print('  ' + p)
        raise SystemExit(1)

    path = os.path.join(OUT_DIR, bank_name(key))
    # A note already on the bank file survives a rebuild. It is the only record
    # of how the text behind these questions was obtained (a scrambled text
    # layer, OCR at 300 dpi, a translation of another edition), and a rebuild
    # must not quietly erase it.
    if not notes and os.path.exists(path):
        notes = pick_notes(json.load(open(path, encoding='utf-8')))
    bank = {'bookKey': key, 'generated': True, 'questions': questions,
            # perLesson counts only the auto-markable questions (blank and mcq):
            # the app's questionsForLesson filters out 'open' questions, so a count
            # that included them would disagree with the bank it describes.
            'perLesson': [{'lessonId': lessons[n]['lessonId'], 'title': lessons[n]['title'],
                           'count': sum(1 for q in buckets[n] if q['format'] in ('blank', 'mcq'))}
                          for n in range(len(ranges))],
            'lessons': lessons}
    bank.update(notes)
    json.dump(bank, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    return path, bank


def check_gaps(questions):
    """Refuse a bank whose prompt would show a bare letter stuck to the gap.

    The gap is written after repair(), so a prompt that reads fine before repair
    can still ship split: "لـ______" loses its tatweel and becomes "ل______".
    """
    bad = []
    for q in questions:
        snippet = split_blank(q)
        if snippet:
            bad.append('%s -> %r' % (q.get('id', '?'), snippet))
    return bad


def main(argv):
    if len(argv) not in (3, 4):
        raise SystemExit(__doc__)
    if len(argv) == 4:
        global OUT_DIR
        OUT_DIR = os.path.abspath(argv[3])
        os.makedirs(OUT_DIR, exist_ok=True)
    path, bank = build(argv[1], argv[2])
    empty = [p['lessonId'] for p in bank['perLesson'] if p['count'] == 0]
    print('wrote %s' % path)
    if any(name in bank for name in CANONICAL_NOTES):
        print('source note kept: %s' % (bank.get('sourceNoteEn') or bank.get('sourceNoteAr'))[:120])
    print('lessons %d, questions %d, lessons with questions %d'
          % (len(bank['lessons']), len(bank['questions']),
             sum(1 for p in bank['perLesson'] if p['count'])))
    if empty:
        print('lessons with no questions (must be named in your report): %s' % ', '.join(empty))


if __name__ == '__main__':
    main(sys.argv)
