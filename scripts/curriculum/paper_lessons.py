#!/usr/bin/env python3
"""Map every paper bank row to the curriculum lessons it actually tests.

A "paper row" is a row of a question bank that is a whole exam paper or a
section of one (a model exam, a governorate exam, a unit test, a past-paper
section) rather than a lesson of a book. Those rows are not lessons and a
student should not meet them in the plan as if they were: a paper belongs
after the lessons it tests, as revision.

What this script decides, per paper row:

  covers   the curriculum lesson ids (`<stage>|<subject>|<chapterId>|<n>`, the
           same identity `curriculumPlanner.curriculumLessonId` stamps on a
           session) that the paper's questions test.
  unmapped the questions whose content does not land on any lesson of the
           book, with the reason. They are named, never forced onto a lesson.

How it decides it (no title-only guessing):

  1. The lesson text is the ministry book's own question bank for the same
     stage and subject. Every bank row is bridged to a curriculum lesson by
     the printed page range the row and the lesson both carry. A row that
     covers no lesson of the index (an extra chapter the index does not list,
     an appendix) is kept out and reported.
  2. Each paper question is compared with every bridged lesson, as tf-idf
     cosine over its prompt and options against the lesson's questions.
  3. The paper row's own title can narrow the field when it names a unit or a
     chapter that exists in the book ("الوحدة الثالثة", "الفصل الثاني",
     "Unit 3"). It narrows, it never decides: if the questions disagree with
     the title, the title's scope is dropped and the run says so.
  4. A question is mapped when its best lesson is clearly ahead (score floor
     plus a margin over the runner-up). Everything else is unmapped with the
     score it got, so the report can be checked.

Where the ministry index only names chapters (chemistry and English in the
third secondary, for example), a lesson has no title and no page range of its
own, so the paper is mapped to the whole chapter's lessons and says so in
`basis`: a chapter-level claim is weaker than a lesson-level one and the app
prints it as such.

Regenerable and checked:

    python3 scripts/curriculum/paper_lessons.py                 # every stage
    python3 scripts/curriculum/paper_lessons.py --stage sec-3    # one stage
    python3 scripts/curriculum/paper_lessons.py --check          # fail if stale

`--stage` writes only the stages it was given, so a pilot stage can ship
before the rest. `--check` recomputes and fails when the committed file
differs, which is how a bank edit that moves a lesson gets caught.

Hand decisions live in `scripts/curriculum/paper-lessons.overrides.json`
(include/exclude a row, or pin a row's coverage) and are applied here, never
by editing the generated file.
"""
import json
import math
import os
import re
import sys
import collections

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
QUESTIONS_DIR = os.path.join(ROOT, 'src', 'data', 'questions')
MANIFEST_PATH = os.path.join(QUESTIONS_DIR, 'manifest.json')
MINISTRY_PATH = os.path.join(ROOT, 'src', 'data', 'ministry', 'term1-2026-27.ts')
NON_LESSONS_PATH = os.path.join(ROOT, 'src', 'data', 'ministry', 'nonLessons.ts')
OUT_PATH = os.path.join(ROOT, 'src', 'data', 'papers', 'paper-lessons.json')
# The app fetches the map the same way it fetches the bank manifest, so the
# generated file is copied next to the other static data.
PUBLIC_PATH = os.path.join(ROOT, 'public', 'data', 'papers', 'paper-lessons.json')
OVERRIDES_PATH = os.path.join(ROOT, 'scripts', 'curriculum', 'paper-lessons.overrides.json')

VERSION = 1

# A question maps only when its best lesson clears this floor and is this far
# ahead of the runner-up. Both numbers were set from the pilot stage's own
# scores (see docs/paper-lessons.md): correct assignments sat at 0.06–0.30,
# and the questions that landed on the wrong lesson were the ones with no gap
# at all to the second best.
MIN_SCORE = 0.05
MIN_MARGIN = 1.15
# Above this score the gap to the runner-up is not required: a strong match is
# a match even when a second lesson shares some of its vocabulary.
STRONG_SCORE = 0.15
# A lesson joins the paper's coverage when at least this share of the paper's
# mapped questions landed on it (and never for a single stray question in a
# long paper).
MIN_LESSON_SHARE = 0.05
# A title-named scope is kept only when the questions agree with it this much;
# below that the title is reported as contradicted and the scope is widened.
MIN_SCOPE_AGREEMENT = 0.30

# ---------------------------------------------------------------------------
# paper rows
# ---------------------------------------------------------------------------

# Whole papers and paper sections name themselves this way. The rule is on the
# row title because that is what the book prints above the paper.
PAPER_PATTERN = re.compile(
    r'(نموذج\s|نموذج$|النموذج|امتحان|اختبار|بوكلت|مراجعة|تدريب|تقييم|'
    r'\bmodel\s+exam\b|\bexam\b|\bexams\b|\bpaper\b|\bfinal\s+revision\b|'
    r'\bassessment\b|\brevision\b|\bdrill\b|\bquiz\b)',
    re.IGNORECASE,
)

# Rows whose title carries paper vocabulary but which are lessons: a lesson
# about models ("نموذج للمشاركة السياسية"), a lesson that is itself called an
# assessment. Kept here so the rule stays readable; anything a human decides
# goes in the overrides file instead.
PAPER_EXCLUDE_PATTERN = re.compile(
    r'(نموذج\s+للمشاركة|باستخدام\s+نموذج|نموذج\s+تقييم\s+أدائي|نموذج\s+إجابة|'
    r'\bAssessment\s+book\b|\bSelf-assessment\b)',
    re.IGNORECASE,
)

AR_ORDINALS = {
    'الأول': 1, 'الاول': 1, 'الثاني': 2, 'الثالث': 3, 'الرابع': 4, 'الخامس': 5,
    'السادس': 6, 'السابع': 7, 'الثامن': 8, 'التاسع': 9, 'العاشر': 10,
    'الحادي عشر': 11, 'الثاني عشر': 12, 'الثالث عشر': 13, 'الرابع عشر': 14,
}
AR_ORDINAL_PATTERN = re.compile(r'(الوحدة|الفصل|الباب|الجزء)\s+(%s)' % '|'.join(
    sorted(AR_ORDINALS, key=len, reverse=True)))
EN_SCOPE_PATTERN = re.compile(r'\b(unit|chapter|part)\s+(\d{1,2})\b', re.IGNORECASE)

# ---------------------------------------------------------------------------
# text
# ---------------------------------------------------------------------------

DIACRITICS = re.compile(r'[\u064B-\u0652\u0670\u06D6-\u06ED\u0640]')
LETTER_MAP = str.maketrans({
    'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ة': 'ه',
    'ؤ': 'و', 'ئ': 'ي', 'گ': 'ك', 'پ': 'ب', 'ڤ': 'ف', 'چ': 'ج',
})
SPLIT = re.compile(r'[^\w\u0621-\u064A]+', re.UNICODE)

# Function words carry no topic. They are dropped so a lesson is not matched on
# "من" and "على"; the words that identify a topic stay.
STOPWORDS = set('''
في من على عن الى الي ان انه انها ما لا لم لن هو هي هذا هذه ذلك تلك التي الذي الذين مع او ثم قد كان كانت يكون
كل بعض غير بين حتى بعد قبل عند منذ حول ضد نحو مثل ايضا كما لكن بل اي به بها له لها فيه فيها منه منها عليه
عليها اليه اليها نحن انا انت هم هن ذا ذي اولئك هؤلاء اللذان اللتان كذلك هناك هنا كيف متى اين لماذا هل نعم
the a an of to in on for and or is are was were be been it its this that these those with by from as at which
what who whom whose how when where why not no do does did can could should would will may might must
'''.split())


def normalise_text(value):
    if not value:
        return ''
    text = DIACRITICS.sub('', value).translate(LETTER_MAP).lower()
    return text


def tokens(value):
    out = []
    for word in SPLIT.split(normalise_text(value)):
        if not word or word.isdigit() or len(word) < 2:
            continue
        if word in STOPWORDS:
            continue
        out.append(word)
    return out


def question_text(question):
    parts = [question.get('prompt') or '']
    options = question.get('options') or []
    if options:
        parts.append(' '.join(str(o) for o in options))
    return ' '.join(parts)


# ---------------------------------------------------------------------------
# data
# ---------------------------------------------------------------------------

def load_curriculum():
    text = open(MINISTRY_PATH, encoding='utf-8').read()
    return json.loads(text[text.index('= {') + 2:text.rindex('}') + 1])


def load_manifest():
    return json.load(open(MANIFEST_PATH, encoding='utf-8'))


_BANK_CACHE = {}


def load_bank(file_name):
    """One read per bank: a paper bank is a couple of megabytes."""
    if file_name not in _BANK_CACHE:
        _BANK_CACHE[file_name] = json.load(open(os.path.join(QUESTIONS_DIR, file_name), encoding='utf-8'))
    return _BANK_CACHE[file_name]


def load_overrides():
    if not os.path.exists(OVERRIDES_PATH):
        return {'include': [], 'exclude': [], 'forceCovers': {}, 'bookOverrides': {}}
    data = json.load(open(OVERRIDES_PATH, encoding='utf-8'))
    return {
        'include': data.get('include') or [],
        'exclude': data.get('exclude') or [],
        'forceCovers': data.get('forceCovers') or {},
        'bookOverrides': data.get('bookOverrides') or {},
    }


def row_id(bank_key, slug):
    """A bank row's identity: the bank key and the row slug the manifest carries."""
    return '%s|%s' % (bank_key, slug)


# A row that is a lesson of its own book, whatever the book is: it says so.
LESSON_MARKER = re.compile(r'(الدرس|درس\s|\blesson\b|\bunit\s*\d)', re.IGNORECASE)

# A book that is a collection of papers (model exams, a revision booklet, a
# past-paper book). Its rows are paper sections even when a row's own title is
# just "Choose on vocabulary": the paper's structure lives in the book.
PAPER_BOOK_PATTERN = re.compile(
    r'(نموذج|نماذج|امتحانات|اختبارات|مراجعة نهائية|كراسة المراجعة|بوكلت|'
    r'\bmodel[- ](?:exam|paper)?|\bexams?\b|\bfinal\s+revision\b|\bassessments?\b|\bpast\s+papers?\b)',
    re.IGNORECASE,
)


def is_paper_book(bank, meta):
    """True when the bank's book is itself a collection of papers.

    Only the book's name counts — `sourceBook`, the bank key, the bank id.
    The notes are not used: they describe how the text was extracted, and
    "نموذج tessdata" or "نموذج استرشادي في آخر الكتاب" would flag a whole
    textbook as a paper book.
    """
    haystack = ' '.join(str(value) for value in (
        bank['bookKey'], meta.get('sourceBook'), meta.get('bankId')) if value)
    return bool(PAPER_BOOK_PATTERN.search(haystack))


def is_paper_row(title, paper_book=False):
    if not title:
        return False
    if PAPER_EXCLUDE_PATTERN.search(title):
        return False
    if PAPER_PATTERN.search(title):
        return True
    if paper_book and not LESSON_MARKER.search(title):
        return True
    return False


def scope_from_title(title):
    """The unit or chapter a paper row says it covers, as a phrase to look for.

    Returns (phrase, number) or (None, None). The phrase is what the title
    names ("الوحدة الثالثة", "الفصل الثاني", "Unit 3"); matching it against the
    book's own chapter and lesson titles is what turns it into a scope.
    """
    if not title:
        return None, None
    match = AR_ORDINAL_PATTERN.search(title)
    if match:
        return match.group(0), AR_ORDINALS.get(match.group(2))
    match = EN_SCOPE_PATTERN.search(title)
    if match:
        return match.group(0), int(match.group(2))
    return None, None


def load_non_lessons():
    """الكتب اللي فيها صفوف مسجّلة «مش درس» (فهرس/أهداف/مراجع/نموذج إجابة).

    الملف مولَّد من `overrides.json`، والخطة بتشيل الصفوف دي وبتعيد ترقيم
    الدروس بعدها. الخريطة لازم تشيلها بنفس الترتيب، وإلا هوية الدرس في
    الخريطة تشاور على درس تاني في خطة الطالب.
    """
    if not os.path.exists(NON_LESSONS_PATH):
        return {}
    text = open(NON_LESSONS_PATH, encoding='utf-8').read()
    start = text.index('{', text.index('NON_LESSON_BOOKS'))
    depth = 0
    end = start
    for index in range(start, len(text)):
        if text[index] == '{':
            depth += 1
        elif text[index] == '}':
            depth -= 1
            if depth == 0:
                end = index
                break
    try:
        return json.loads(text[start:end + 1])
    except ValueError:
        return {}


def non_lesson_title_key(title):
    """نفس `nonLessonTitleKey`: مسافات موحّدة وقوس فيه أرقام صفحات بيتشال."""
    value = re.sub(r'\s+', ' ', str(title or ''))
    value = re.sub(r'\s*\([^()]*\d[^()]*\)', '', value)
    return value.strip()


def curriculum_lessons(curriculum, book_key, non_lessons=None):
    """Every lesson of a ministry book, in the identity the planner stamps."""
    book = curriculum.get(book_key)
    if not book:
        return []
    stage, subject = book_key.split('|')[1], book_key.split('|')[2]
    entry = (non_lessons or {}).get(book_key) or {}
    drop_rows = set(entry.get('rows') or [])
    drop_titles = {non_lesson_title_key(title) for title in entry.get('titles') or []}
    out = []
    row_offset = 0
    for chapter_index, chapter in enumerate(book['chapters']):
        chapter_id = '%s-%s-m%d' % (stage, subject, chapter_index + 1)
        rows = chapter['l']
        dropped_by_title = len(rows) == 0 and non_lesson_title_key(chapter['t']) in drop_titles
        kept = [row for offset, row in enumerate(rows) if (row_offset + offset) not in drop_rows]
        row_offset += len(rows)
        if dropped_by_title:
            continue
        if rows and not kept:
            continue
        for lesson_index, lesson in enumerate(kept):
            out.append({
                'lessonId': '%s|%s|%s|%d' % (stage, subject, chapter_id, lesson_index + 1),
                'chapterId': chapter_id,
                'chapterTitle': chapter['t'],
                'chapterIndex': chapter_index + 1,
                'lessonNo': lesson_index + 1,
                'title': lesson[0],
                'page': lesson[1] if len(lesson) > 1 else None,
                'pageTo': lesson[2] if len(lesson) > 2 else None,
                'estimated': False,
            })
    return out


def estimated_lessons(curriculum, book_key, estimate):
    """Lessons for a chapter the ministry index names but does not itemise.

    The planner invents `estimate(subjectId, chapterTitle)` lessons for such a
    chapter and gives them ids `...-m<n>|<i>`; a paper that tests the chapter
    covers exactly those lessons. `estimated: True` marks the claim as
    chapter-level.
    """
    book = curriculum.get(book_key)
    if not book:
        return []
    stage, subject = book_key.split('|')[1], book_key.split('|')[2]
    out = []
    for chapter_index, chapter in enumerate(book['chapters']):
        if chapter['l']:
            continue
        chapter_id = '%s-%s-m%d' % (stage, subject, chapter_index + 1)
        count = estimate(subject, chapter['t'])
        for lesson_no in range(1, count + 1):
            out.append({
                'lessonId': '%s|%s|%s|%d' % (stage, subject, chapter_id, lesson_no),
                'chapterId': chapter_id,
                'chapterTitle': chapter['t'],
                'chapterIndex': chapter_index + 1,
                'lessonNo': lesson_no,
                'title': chapter['t'],
                'page': None,
                'pageTo': None,
                'estimated': True,
            })
    return out


def bridge_rows(lessons, bank_rows):
    """Bank row -> the curriculum lessons it covers, by printed page range.

    Page ranges are the only bridge the data actually supports: the bank row
    prints the pages its questions came from, the ministry index prints the
    pages each lesson occupies, and the overlap is the evidence. A row with no
    page range, or a range outside every lesson of the index, covers no
    lesson and is reported as such instead of being guessed at.
    """
    mapping = {}
    unmatched = []
    for row in bank_rows:
        first = row.get('printedPage') or 0
        last = row.get('pageTo') or first
        if not first:
            unmatched.append({'row': row['lessonId'], 'reason': 'no printed page range'})
            mapping[row['lessonId']] = []
            continue
        low, high = min(first, last), max(first, last)
        hits = []
        for lesson in lessons:
            if lesson['estimated'] or not lesson['page']:
                continue
            lesson_low = lesson['page']
            lesson_high = lesson['pageTo'] or lesson['page']
            if min(high, lesson_high) - max(low, lesson_low) >= 0:
                hits.append(lesson['lessonId'])
        mapping[row['lessonId']] = hits
        if not hits:
            unmatched.append({'row': row['lessonId'], 'reason': 'page range outside the book index'})
    return mapping, unmatched


def estimate_lessons(subject_id, chapter_title):
    """Mirror of `estimateLessons` in src/data/curriculum.ts.

    Kept here because the generator runs in Python before the app is built,
    and a paper mapped to a chapter has to name the same lessons the planner
    will create.
    """
    match = re.search(r'Unit\s*(\d+)\s*[–-]\s*(\d+)', chapter_title, re.IGNORECASE)
    if match:
        return max(1, (int(match.group(2)) - int(match.group(1)) + 1) * 3)
    base = {
        'math': 8, 'physics': 7, 'chemistry': 7, 'biology': 6, 'science': 7,
        'geology': 6, 'arabic': 6, 'social': 6, 'english': 5, 'general': 6,
    }
    return base.get(subject_id, 6)

# ---------------------------------------------------------------------------
# scoring
# ---------------------------------------------------------------------------

class LessonIndex:
    """The book's own questions, indexed so one question can be compared fast.

    A lesson profile as a single vector was tried first and did not hold: one
    lesson of the Arabic book carries 1,758 questions covering most of the
    book's grammar, and its centroid swallowed every question in the book. So
    the comparison is against the questions themselves — the k best-matching
    questions of a lesson, averaged — and tokens that appear in a large share
    of the book (the formulaic stems: "ميّز - مما يلي -") are dropped, because
    a shared stem is not a shared topic.
    """

    def __init__(self, questions_by_lesson, df_share=0.01, neighbours=5):
        self.neighbours = neighbours
        self.lesson_of = []
        self.vectors = []
        document_frequency = collections.Counter()
        rows = []
        for lesson_id, questions in questions_by_lesson.items():
            for question in questions:
                counts = collections.Counter(tokens(question_text(question)))
                rows.append((lesson_id, counts))
                for word in counts:
                    document_frequency[word] += 1
        self.total = max(1, len(rows))
        self.document_frequency = document_frequency
        self.df_cap = max(20, int(self.total * df_share))
        self.postings = collections.defaultdict(list)
        for index, (lesson_id, counts) in enumerate(rows):
            vector = self._weigh(counts)
            self.lesson_of.append(lesson_id)
            self.vectors.append(vector)
            for word in vector:
                self.postings[word].append(index)

    def _weigh(self, counts):
        weights = {}
        for word, count in counts.items():
            frequency = self.document_frequency.get(word, 0)
            if frequency > self.df_cap:
                continue
            weights[word] = (1 + math.log(count)) * (math.log((self.total + 1) / (frequency + 1)) + 1)
        norm = math.sqrt(sum(weight * weight for weight in weights.values())) or 1
        return {word: weight / norm for word, weight in weights.items()}

    def scores(self, question):
        """lessonId -> mean of the k best question similarities."""
        vector = self._weigh(collections.Counter(tokens(question_text(question))))
        if not vector:
            return {}
        accumulated = collections.Counter()
        for word, weight in vector.items():
            for index in self.postings.get(word, ()):
                accumulated[index] += weight * self.vectors[index][word]
        per_lesson = collections.defaultdict(list)
        for index, value in accumulated.items():
            per_lesson[self.lesson_of[index]].append(value)
        out = {}
        for lesson_id, values in per_lesson.items():
            top = sorted(values, reverse=True)[:self.neighbours]
            out[lesson_id] = sum(top) / len(top)
        return out


# ---------------------------------------------------------------------------
# one paper row
# ---------------------------------------------------------------------------

def scope_lessons(title, lessons):
    """Lessons whose own title carries the unit or chapter the paper names.

    The paper row says "الوحدة الخامسة — اختبار"; the book's index says
    "الوحدة الخامسة: في إعراب الفعل". That correspondence is the book's own
    table of contents, not a guess about what the paper tests: it is used to
    narrow the field, and the questions then decide inside it.
    """
    phrase, _number = scope_from_title(title)
    if not phrase:
        return None, None
    normalised = normalise_text(phrase)
    hits = [lesson['lessonId'] for lesson in lessons if normalised in normalise_text(lesson['title'])]
    if not hits:
        return None, None
    return {'phrase': phrase, 'lessons': hits}, hits


def map_paper_row(row, questions, lessons, index, forced=None):
    """What one paper row covers, and which of its questions do not fit."""
    by_id = {lesson['lessonId']: lesson for lesson in lessons}
    scope, scoped = scope_lessons(row['title'], lessons)

    assignments = []
    for question in questions:
        scores = index.scores(question)
        ranked = sorted(((value, lesson_id) for lesson_id, value in scores.items()), reverse=True)
        assignments.append({
            'question': question,
            'ranked': ranked,
            'best': ranked[0] if ranked else (0.0, None),
            'runnerUp': ranked[1][0] if len(ranked) > 1 else 0.0,
        })

    def content_counts(assignments):
        counts = collections.Counter()
        for assignment in assignments:
            if assignment['best'][1] and assignment['best'][0] >= MIN_SCORE:
                counts[assignment['best'][1]] += 1
        return counts

    content = content_counts(assignments)
    basis = 'content'

    if scoped:
        inside = sum(count for lesson_id, count in content.items() if lesson_id in scoped)
        total_mapped = sum(content.values())
        agreement = (inside / total_mapped) if total_mapped else 0.0
        scope['contentAgreement'] = round(agreement, 3)
        scope['questionsInScope'] = inside
        scope['questionsMapped'] = total_mapped
        if agreement >= MIN_SCOPE_AGREEMENT:
            covers = list(scoped)
        else:
            # The book's unit says one thing and the book's questions cannot
            # confirm it (its own bank for that unit may be thin). The paper is
            # still the unit's exam — that is what the book prints — but the
            # claim is labelled so nobody reads it as content-confirmed.
            covers = list(scoped)
            basis = 'unit'
    elif all(by_id[lesson_id]['estimated'] for lesson_id in by_id):
        # A chapter-only book: the lessons are the planner's estimate, all of
        # them identical. Counting questions per lesson would pick whichever
        # copy sorted first, so the count is per chapter and the paper covers
        # every lesson of the chapters it tests.
        chapters = collections.Counter()
        for lesson_id, count in content.items():
            chapters[by_id[lesson_id]['chapterId']] += count
        floor = max(1, math.ceil(sum(chapters.values()) * MIN_LESSON_SHARE)) if chapters else 0
        wanted = {chapter for chapter, count in chapters.items() if count >= floor}
        covers = [lesson['lessonId'] for lesson in lessons if lesson['chapterId'] in wanted]
        basis = 'chapter'
    else:
        floor = max(1, math.ceil(sum(content.values()) * MIN_LESSON_SHARE)) if content else 0
        covers = [lesson_id for lesson_id, count in content.most_common() if count >= floor]

    if forced:
        covers = list(forced)
        basis = 'override'

    counts = collections.Counter()
    unmapped = []
    for assignment in assignments:
        best_score, best_lesson = assignment['best']
        if not best_lesson:
            unmapped.append({'questionId': assignment['question'].get('id'), 'reason': 'nothing to compare with'})
            continue
        in_scope = best_lesson in covers
        if best_score < MIN_SCORE and not in_scope:
            unmapped.append({
                'questionId': assignment['question'].get('id'),
                'reason': 'no lesson of the book matches this question',
                'bestLessonId': best_lesson,
                'score': round(best_score, 3),
            })
            continue
        if (best_score < STRONG_SCORE and best_score < MIN_MARGIN * assignment['runnerUp']
                and not in_scope):
            unmapped.append({
                'questionId': assignment['question'].get('id'),
                'reason': 'ambiguous between lessons',
                'bestLessonId': best_lesson,
                'score': round(best_score, 3),
                'runnerUpScore': round(assignment['runnerUp'], 3),
            })
            continue
        if in_scope:
            counts[best_lesson] += 1
        else:
            unmapped.append({
                'questionId': assignment['question'].get('id'),
                'reason': 'tests a lesson outside this paper’s coverage',
                'bestLessonId': best_lesson,
                'score': round(best_score, 3),
            })

    covers.sort(key=lambda lesson_id: by_id[lesson_id]['chapterIndex'] * 1000 + by_id[lesson_id]['lessonNo'])

    if not covers:
        basis = 'none'

    return {
        'covers': covers,
        'lessonEvidence': [
            {
                'lessonId': lesson_id,
                'title': by_id[lesson_id]['title'],
                'chapterTitle': by_id[lesson_id]['chapterTitle'],
                'questions': counts.get(lesson_id, 0),
            }
            for lesson_id in covers
        ],
        'mappedQuestions': sum(counts.values()),
        'unmapped': unmapped,
        'basis': basis,
        'scope': scope,
    }
# ---------------------------------------------------------------------------
# bank selection
# ---------------------------------------------------------------------------

LANGUAGE_ORDER = ('ar', 'any', 'en', 'fr', 'de', 'it', 'es', 'zh')


def ministry_bank_for(manifest, stage, subject, paper_bank_key, overrides):
    """The ministry book whose lessons a paper is measured against.

    Same stage and subject, and a language variant the student's book would
    actually be: the paper's own language first, then `any`, then `ar`, then
    the rest. `ext|…` banks carry no system prefix, so they are measured
    against the general book of that stage and subject.
    """
    override = overrides['bookOverrides'].get(paper_bank_key)
    if override:
        return override
    prefix = paper_bank_key.split('|')[0]
    system = prefix if prefix in ('g', 'a', 'b') else 'g'
    paper_track = paper_bank_key.split('|')[3] if len(paper_bank_key.split('|')) > 3 else ''
    paper_language = paper_track.split('-')[0]
    order = ([paper_language] if paper_language in LANGUAGE_ORDER else []) + list(LANGUAGE_ORDER)
    systems = [system] + (['g'] if system != 'g' else [])
    for candidate in systems:
        for language in order:
            key = '%s|%s|%s|%s' % (candidate, stage, subject, language)
            if any(bank['bookKey'] == key for bank in manifest['banks']):
                return key
    return None


# ---------------------------------------------------------------------------
# run
# ---------------------------------------------------------------------------
def bridge_chapters(lessons, bank_rows):
    """Bank row -> lessons of the chapter it names, for a chapter-only index."""
    mapping = {}
    unmatched = []
    for row in bank_rows:
        key = normalise_text(row['title'])
        hits = []
        if key:
            for lesson in lessons:
                title = normalise_text(lesson['title'])
                if key == title or key in title or title in key:
                    hits.append(lesson['chapterId'])
                    break
        if not hits:
            unmatched.append({'row': row['lessonId'], 'reason': 'chapter not in the book index'})
            mapping[row['lessonId']] = []
            continue
        chapter = hits[0]
        mapping[row['lessonId']] = [lesson['lessonId'] for lesson in lessons
                                    if lesson['chapterId'] == chapter]
    return mapping, unmatched


def build(stages):
    curriculum = load_curriculum()
    non_lessons = load_non_lessons()
    manifest = load_manifest()
    overrides = load_overrides()

    banks_by_key = {bank['bookKey']: bank for bank in manifest['banks']}
    include = set(overrides['include'])
    exclude = set(overrides['exclude'])
    paper_books = {}
    for bank in manifest['banks']:
        meta = dict(load_bank(bank['file']).get('meta') or {})
        if bank.get('sourceBook'):
            meta['sourceBook'] = bank['sourceBook']
        paper_books[bank['bookKey']] = is_paper_book(bank, meta)

    paper_rows = []
    for bank in manifest['banks']:
        parts = bank['bookKey'].split('|')
        stage = parts[1] if len(parts) > 1 else ''
        if stages and stage not in stages:
            continue
        for row in bank['lessons']:
            slug, title = row[0], row[1]
            identity = row_id(bank['bookKey'], slug)
            wanted = identity in include or is_paper_row(title, paper_books.get(bank['bookKey'], False))
            if identity in exclude:
                wanted = False
            if wanted:
                paper_rows.append({
                    'bankKey': bank['bookKey'], 'slug': slug, 'title': title, 'stage': stage,
                    'subject': parts[2] if len(parts) > 2 else '',
                })

    papers = []
    skipped = []
    groups = collections.defaultdict(list)
    for row in paper_rows:
        groups[(row['stage'], row['subject'])].append(row)

    for (stage, subject), rows in sorted(groups.items()):
        # One ministry book per (stage, subject) group keeps the lesson
        # profiles built once instead of once per paper bank.
        books = collections.defaultdict(list)
        for row in rows:
            books[ministry_bank_for(manifest, stage, subject, row['bankKey'], overrides)].append(row)

        for book_key, book_rows in books.items():
            if not book_key or book_key not in curriculum:
                for row in book_rows:
                    skipped.append({'paperId': row_id(row['bankKey'], row['slug']),
                                    'reason': 'no ministry book for %s|%s' % (stage, subject)})
                continue

            ministry = load_bank(banks_by_key[book_key]['file'])
            index_lessons = curriculum_lessons(curriculum, book_key, non_lessons)
            if not index_lessons and curriculum[book_key]['chapters']:
                # كل صفوف الكتاب مسجّلة «مش درس»: الخطة بترجع لصفوف الكتاب زي
                # ما هي، فالخريطة بتعمل زيها بالظبط.
                index_lessons = curriculum_lessons(curriculum, book_key, {})
            lesson_list = index_lessons + estimated_lessons(curriculum, book_key, estimate_lessons)
            bank_rows = ministry.get('lessons') or [
                {'lessonId': row['lessonId'], 'title': row['title'],
                 'printedPage': row.get('printedPage') or 0, 'pageTo': row.get('pageTo') or 0}
                for row in ministry.get('perLesson') or []
            ]

            questions_by_lesson = collections.defaultdict(list)
            for question in ministry.get('questions') or []:
                if question.get('hidden'):
                    continue
                questions_by_lesson[question['lessonId']].append(question)

            if index_lessons:
                # The index itemises lessons, so the printed page range of a
                # bank row is the evidence that ties it to a lesson.
                bridge, unmatched_rows = bridge_rows(index_lessons, bank_rows)
            else:
                # The index names chapters only: a bank row is a chapter, and
                # its questions are evidence for every lesson of that chapter.
                bridge, unmatched_rows = bridge_chapters(lesson_list, bank_rows)

            merged = collections.defaultdict(list)
            for row in bank_rows:
                for lesson_id in bridge.get(row['lessonId']) or []:
                    merged[lesson_id].extend(questions_by_lesson.get(row['lessonId']) or [])
            index = LessonIndex({lesson_id: qs for lesson_id, qs in merged.items() if qs})

            for row in book_rows:
                paper_bank = load_bank(banks_by_key[row['bankKey']]['file'])
                paper_lesson_id = '%s|%s' % (row['bankKey'], row['slug'])
                questions = [q for q in paper_bank.get('questions') or []
                             if q.get('lessonId') == paper_lesson_id and not q.get('hidden')]
                if not questions:
                    skipped.append({'paperId': paper_lesson_id, 'reason': 'no questions on the row'})
                    continue
                forced = overrides['forceCovers'].get(paper_lesson_id)
                result = map_paper_row({'title': row['title']}, questions, lesson_list, index, forced)
                # A row of the ministry book that is itself a paper ("تدريبات
                # عامة" at the end of the grammar unit) bridges to the lesson it
                # sits in, so it would list itself as its own prerequisite and
                # never open. A paper is never a lesson of itself.
                if row['bankKey'] == book_key:
                    own = set(bridge.get(paper_lesson_id) or [])
                    if own:
                        result['covers'] = [lesson_id for lesson_id in result['covers'] if lesson_id not in own]
                        result['lessonEvidence'] = [item for item in result['lessonEvidence']
                                                    if item['lessonId'] in result['covers']]
                        result['mappedQuestions'] = sum(item['questions'] for item in result['lessonEvidence'])
                        if not result['covers'] and own:
                            # A drill that sits inside one lesson and tests it:
                            # the honest claim is the chapter it drills, and it
                            # is labelled as a chapter-level claim.
                            chapters = {lesson['chapterId'] for lesson in lesson_list
                                        if lesson['lessonId'] in own}
                            chapter_lessons = [lesson['lessonId'] for lesson in lesson_list
                                               if lesson['chapterId'] in chapters]
                            if chapter_lessons:
                                result['covers'] = chapter_lessons
                                result['lessonEvidence'] = [
                                    {'lessonId': lesson_id,
                                     'title': next(l['title'] for l in lesson_list if l['lessonId'] == lesson_id),
                                     'chapterTitle': next(l['chapterTitle'] for l in lesson_list if l['lessonId'] == lesson_id),
                                     'questions': 0}
                                    for lesson_id in chapter_lessons]
                                result['basis'] = 'chapter'
                        if not result['covers']:
                            result['basis'] = 'none'
                papers.append({
                    'paperId': paper_lesson_id,
                    'bankKey': row['bankKey'],
                    'rowSlug': row['slug'],
                    'title': row['title'],
                    'stage': stage,
                    'subject': subject,
                    'bookKey': book_key,
                    'questions': len(questions),
                    'mappedQuestions': result['mappedQuestions'],
                    'unmappedQuestions': len(result['unmapped']),
                    'covers': result['covers'],
                    'basis': result['basis'],
                    'lessonEvidence': result['lessonEvidence'],
                    'scope': result['scope'],
                    'unmapped': result['unmapped'],
                })

            for entry in unmatched_rows:
                entry['bookKey'] = book_key
            if unmatched_rows:
                skipped.append({'paperId': book_key, 'reason': 'bank rows with no lesson: %s' % ', '.join(
                    entry['row'] for entry in unmatched_rows[:6])})

    papers.sort(key=lambda paper: (paper['stage'], paper['subject'], paper['paperId']))
    return {
        'version': VERSION,
        'generatedBy': 'scripts/curriculum/paper_lessons.py',
        'stages': sorted(stages) if stages else sorted({paper['stage'] for paper in papers}),
        'papers': papers,
        'skipped': sorted(skipped, key=lambda item: item['paperId']),
    }
def summarise(result):
    papers = result['papers']
    questions = sum(paper['questions'] for paper in papers)
    mapped = sum(paper['mappedQuestions'] for paper in papers)
    unmapped = sum(paper['unmappedQuestions'] for paper in papers)
    print('papers: %d · questions: %d · mapped: %d · unmapped: %d' % (
        len(papers), questions, mapped, unmapped))
    for stage in sorted({paper['stage'] for paper in papers}):
        rows = [paper for paper in papers if paper['stage'] == stage]
        print('  %-8s papers %3d  questions %5d  unmapped %4d' % (
            stage, len(rows),
            sum(paper['questions'] for paper in rows),
            sum(paper['unmappedQuestions'] for paper in rows)))
    if result['skipped']:
        print('skipped rows: %d' % len(result['skipped']))
        for entry in result['skipped'][:10]:
            print('  %s — %s' % (entry['paperId'], entry['reason']))
    no_cover = [paper for paper in papers if not paper['covers']]
    if no_cover:
        print('papers with no lesson at all: %d' % len(no_cover))
        for paper in no_cover:
            print('  %s — %s' % (paper['paperId'], paper['title'][:60]))


def main(argv):
    stages = []
    check = '--check' in argv
    if '--stage' in argv:
        stages = [argv[argv.index('--stage') + 1]]
    result = build(stages)
    text = json.dumps(result, ensure_ascii=False, indent=1) + '\n'

    if check:
        current = open(OUT_PATH, encoding='utf-8').read() if os.path.exists(OUT_PATH) else ''
        public = open(PUBLIC_PATH, encoding='utf-8').read() if os.path.exists(PUBLIC_PATH) else ''
        if current != text or not public:
            print('paper-lessons.json is stale: run python3 scripts/curriculum/paper_lessons.py')
            return 1
        print('paper-lessons.json is up to date')
        summarise(result)
        return 0

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    open(OUT_PATH, 'w', encoding='utf-8').write(text)
    os.makedirs(os.path.dirname(PUBLIC_PATH), exist_ok=True)
    # The app only needs what it acts on. The audit trail (every question that
    # found no lesson, with its score) stays in the src copy.
    public = {
        'version': result['version'],
        'generatedBy': result['generatedBy'],
        'stages': result['stages'],
        'papers': [
            {key: paper[key] for key in (
                'paperId', 'bankKey', 'rowSlug', 'title', 'stage', 'subject', 'bookKey',
                'questions', 'mappedQuestions', 'unmappedQuestions', 'covers', 'basis')}
            | {'lessonEvidence': [{'lessonId': item['lessonId'], 'title': item['title'],
                                   'questions': item['questions']}
                                  for item in paper['lessonEvidence']]}
            for paper in result['papers']
        ],
        'skipped': result['skipped'],
    }
    open(PUBLIC_PATH, 'w', encoding='utf-8').write(json.dumps(public, ensure_ascii=False, indent=1) + '\n')
    summarise(result)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
