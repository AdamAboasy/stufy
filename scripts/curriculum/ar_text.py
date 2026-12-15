"""Arabic text repair for Egyptian Ministry PDFs.

pdftotext and tesseract both damage Arabic in the same two ways on these books:
the lam-alef ligature comes back as "ال" instead of "لا", and presentation-form
codepoints survive NFKC. clean() removes the invisible junk, fix() repairs the
common words. Apply both, in that order, to lesson text and to every question.
"""
import re
import unicodedata

LIGATURES = [('األ', 'الأ'), ('اإل', 'الإ'), ('اآل', 'الآ'), ('اال', 'الا')]

WORDS = [
    ('العالق', 'العلاق'), ('الذى', 'الذي'), ('التى', 'التي'),
    ('اللذى', 'اللذي'), ('اللتى', 'اللتي'), ('فى', 'في'), ('الى', 'إلى'),
    ('مجاالت', 'مجالات'), ('الحاالت', 'الحالات'), ('حاالت', 'حالات'),
    ('مالحظ', 'ملاحظ'), ('خالل', 'خلال'), ('الاختالف', 'الاختلاف'),
    ('اختالف', 'اختلاف'), ('استخدام', 'استخدام'),
]


def clean(text):
    """Strip presentation forms, tatweel, bidi marks and unmapped glyph runs."""
    text = unicodedata.normalize('NFKC', text)
    text = re.sub(r'[\ufb50-\ufdff\ufe70-\ufeff]', '', text)
    text = text.replace('\u0640', '')
    text = re.sub(r'[\u200b-\u200f\u202a-\u202e\u2066-\u2069]', '', text)
    text = re.sub(r'[\ufffd\u25a0-\u25ff]', ' ', text)
    text = re.sub(r'[^\S\n]+', ' ', text)
    return re.sub(r'\n{2,}', '\n', text).strip()


def _fix_word(word):
    for bad, good in LIGATURES:
        word = word.replace(bad, good)
    for bad, good in WORDS:
        word = word.replace(bad, good)
    return word


def fix(text):
    """Repair the words the PDF extraction reverses. Word by word, Arabic only."""
    if not isinstance(text, str):
        return text
    return re.sub(r'[\u0600-\u06FF]+', lambda m: _fix_word(m.group(0)), text)


def repair(text):
    return fix(clean(text))
