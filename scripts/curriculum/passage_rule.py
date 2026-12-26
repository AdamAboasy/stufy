"""سؤال ظاهر بيشاور على نص (فقرة/نص/قطعة/أبيات) ومش معاه النص.

القاعدة واحدة ومكانها هنا. بينده عليها:
  - validate_bank.py  → فالمستخرج بيفشل قبل التسليم، مش بعد الدمج؛
  - tests/passageReference.test.ts → حارس CI على كل البنوك.

السؤال المخفي مستثنى (hidden)، والسؤال اللي بيقتبس النص جوه نفسه بعلامات
تنصيص أو بين قوسين مستثنى كذلك، لأن النص معاه بالفعل.
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BANKS_DIR = os.path.join(ROOT, 'src', 'data', 'questions')

# إشارات صريحة لنص معروض، مطابقة لحارس CI حرفيًا.
DEICTIC = [
    re.compile(r'الفقرة\s+(الآتية|التالية|السابقة|الأولى|الثانية|الثالثة)'),
    re.compile(r'النص\s+(الآتي|التالي|السابق)'),
    re.compile(r'القطعة\s+(الآتية|التالية|السابقة)'),
    re.compile(r'الأبيات\s+(الآتية|التالية|السابقة)'),
    re.compile(r'هذه\s+(الفقرة|القطعة)\b'),
    re.compile(r'هذا\s+النص\b'),
    re.compile(r'اقرأ\s+(النص|الفقرة|القطعة|الأبيات)'),
    re.compile(r'بالفقرة\b'),
    re.compile(r'بالقطعة\b'),
    re.compile(r'بالأبيات\b'),
    re.compile(r'(كما|مما)\s+ورد\s+في\s+(النص|الفقرة)'),
    re.compile(r'المذكور(ة)?\s+في\s+(النص|الفقرة)'),
    re.compile(r'(استخرج|استنتج|هات|اذكر|دلّل|حدّد)\s+من\s+(النص|الفقرة|القطعة|الأبيات)'),
]

EXCLUDE = [
    re.compile(r'القطعة\s+المستقيمة'),
    re.compile(r'قطعة\s+مستقيمة'),
    re.compile(r'منتصف\s+القطعة'),
    re.compile(r'فقرة\s*«'),
]

TEXT_NOUN = re.compile(r'النص|الفقرة|القطعة|الأبيات')
INLINE_QUOTE = re.compile(r'[«"]([^»"]{0,500})[»"]')
INLINE_PAREN = re.compile(r'[(（]([^)）]{0,600})[)）]')
THEN_ANSWER = re.compile(r'ثم\s+أجب')
MIN_INLINE_QUOTE = 20


def unattached_text_question(question):
    """يرجّع True لو السؤال ظاهر وبيشاور على نص مش معاه."""
    if question.get('hidden'):
        return False
    if str(question.get('passage') or '').strip():
        return False
    prompt = question.get('prompt') or ''
    if any(rx.search(prompt) for rx in EXCLUDE):
        return False
    longest = 0
    for rx in (INLINE_QUOTE, INLINE_PAREN):
        for m in rx.finditer(prompt):
            longest = max(longest, len(m.group(1).strip()))
    if longest >= MIN_INLINE_QUOTE:
        return False
    if any(rx.search(prompt) for rx in DEICTIC):
        return True
    return bool(THEN_ANSWER.search(prompt) and TEXT_NOUN.search(prompt))


def offenders_in_bank(bank):
    return [q.get('id') for q in bank.get('questions') or [] if unattached_text_question(q)]


def offenders_in_dir(path=BANKS_DIR):
    out = []
    for name in sorted(os.listdir(path)):
        if not name.endswith('.json') or name == 'manifest.json':
            continue
        try:
            bank = json.load(open(os.path.join(path, name), encoding='utf-8'))
        except Exception:                                     # noqa: BLE001
            continue
        if not isinstance(bank.get('questions'), list):
            continue
        out.extend(offenders_in_bank(bank))
    return out


def main(argv):
    ids = offenders_in_dir()
    for qid in ids:
        print(qid)
    if ids:
        print('questions pointing at a text they do not carry: %d' % len(ids), file=sys.stderr)
        return 1
    print('passage rule: clean', file=sys.stderr)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
