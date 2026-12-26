"""Arabic text repair for Egyptian Ministry PDFs.

pdftotext and tesseract both damage Arabic in the same two ways on these books:
the lam-alef ligature comes back as "ال" instead of "لا", and presentation-form
codepoints survive NFKC. clean() removes the invisible junk, fix() repairs the
common words. Apply both, in that order, to lesson text and to every question.
"""
import re
import unicodedata

LIGATURES = [('األ', 'الأ'), ('اإل', 'الإ'), ('اآل', 'الآ'), ('اال', 'الا')]

# Whole-word repairs only. As substring rules these two would corrupt correct
# words: تعالى would become تعإلى, والى would become وإلى.
EXACT = {'فى': 'في', 'الى': 'إلى', 'ىف': 'في', 'ىفى': 'في'}

# «العالق» used to sit at the head of this list, rewritten to «العلاق». It is a
# real word: «الجسيمات العالقة» is correct Arabic, and the rule turned it into
# «الجسيمات العلاقة» — a wrong sentence in a right question. A rule may only
# rewrite a form that cannot be a correct word, so it is gone.
WORDS = [
    ('الذى', 'الذي'), ('التى', 'التي'),
    ('اللذى', 'اللذي'), ('اللتى', 'اللتي'),
    ('مجاالت', 'مجالات'), ('الحاالت', 'الحالات'), ('حاالت', 'حالات'),
    ('مالحظ', 'ملاحظ'), ('خالل', 'خلال'), ('الاختالف', 'الاختلاف'),
    ('اختالف', 'اختلاف'), ('استخدام', 'استخدام'),
]


# NFKC folds superscripts and subscripts into plain digits: ² becomes 2, ³
# becomes 3, ₄ becomes 4. On a maths or chemistry question that silently turns
# x² into x2 and 4⁸ into 48, and the damage is invisible until a student reads
# the question. NFKC itself has to stay (it is what folds Arabic presentation
# forms into standard letters), so these characters are parked in the private
# use area around the normalisation and put back afterwards.
_SUPERSCRIPTS = '\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079\u207a\u207b\u207c\u207d\u207e\u207f\u2071'
_SUBSCRIPTS = ('\u2080\u2081\u2082\u2083\u2084\u2085\u2086\u2087\u2088\u2089'
               '\u208a\u208b\u208c\u208d\u208e'
               '\u2090\u2091\u2092\u2093\u2094\u2095\u2096\u2097\u2098\u2099'
               '\u209a\u209b\u209c')
# Modifier letters and double-struck maths symbols fold the same way, and they
# are how exponents get written when the letters themselves are the exponent:
# aᵖbᵏcʳ becomes apbkr, and ℂ / ℝ become C and R. Same parking, same reason.
_MODIFIER_LETTERS = ''.join(chr(c) for c in range(0x1D2C, 0x1D6B))
_SPACING_MODIFIERS = ''.join(chr(c) for c in range(0x02B0, 0x02BD))
_MATH_SYMBOLS = '\u2102\u211d'
# Printed fractions fold the same way: ½ becomes 1⁄2 with a fraction slash, and
# a chemistry answer written SO₂ + ½O₂ stops reading as the book wrote it.
_FRACTIONS = ('\u00bc\u00bd\u00be' + ''.join(chr(c) for c in range(0x2150, 0x2160)) + '\u2189')
_PARKED = _SUPERSCRIPTS + _SUBSCRIPTS + _MODIFIER_LETTERS + _SPACING_MODIFIERS + _MATH_SYMBOLS + _FRACTIONS
_PARK_BASE = 0xE000


def _park_exponents(text):
    """Swap every superscript and subscript for a private-use placeholder."""
    for n, ch in enumerate(_PARKED):
        if ch in text:
            text = text.replace(ch, chr(_PARK_BASE + n))
    return text


def _unpark_exponents(text):
    for n, ch in enumerate(_PARKED):
        placeholder = chr(_PARK_BASE + n)
        if placeholder in text:
            text = text.replace(placeholder, ch)
    return text


def clean(text):
    """Strip presentation forms, tatweel, bidi marks and unmapped glyph runs."""
    text = _unpark_exponents(unicodedata.normalize('NFKC', _park_exponents(text)))
    text = re.sub(r'[\ufb50-\ufdff\ufe70-\ufeff]', '', text)
    text = text.replace('\u0640', '')
    text = re.sub(r'[\u200b-\u200f\u202a-\u202e\u2066-\u2069]', '', text)
    text = re.sub(r'[\ufffd\u25a0-\u25ff]', ' ', text)
    text = re.sub(r'[^\S\n]+', ' ', text)
    return re.sub(r'\n{2,}', '\n', text).strip()


def _fix_word(word):
    if word in EXACT:
        return EXACT[word]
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
