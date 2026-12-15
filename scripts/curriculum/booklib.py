"""Fetch, probe, slice and OCR one Ministry book. See docs/curriculum-pipeline.md.

Usage:
  python3 scripts/curriculum/booklib.py probe   "<bookKey>"
  python3 scripts/curriculum/booklib.py extract "<bookKey>"
  python3 scripts/curriculum/booklib.py ocr     "<bookKey>" [--pages 1-40]

Cache layout (git-ignored):
  .cache/pdfs/<bookKey>.pdf        the downloaded book
  .cache/lessons/<bookKey>/NN.txt  one text file per lesson, repaired
  .cache/ocr/<bookKey>/pNNN.txt    one file per OCR'd PDF page
"""
import json
import os
import re
import subprocess
import sys
import time
import urllib.request
from urllib.parse import quote

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MANIFEST = os.path.join(ROOT, 'src', 'data', 'ministry', 'term1-2026-27.ts')
CACHE = os.path.join(ROOT, '.cache')
DERIVED = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'derived-ranges')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ar_text import repair  # noqa: E402

TIMEOUT = 120      # seconds per download attempt
ATTEMPTS = 3
BACKOFF = 3        # seconds between attempts
OCR_DPI = 300
MODELS_DIR = os.path.join(CACHE, 'tessdata')
MODEL_BASE = 'https://raw.githubusercontent.com/tesseract-ocr/tessdata_best/main/%s.traineddata'
OCR_LANG = None        # chosen per book: 'ara' or 'eng', see ocr_language()
MIN_TEXT_CHARS = 400   # below this a "text layer" is really just headings


def manifest():
    src = open(MANIFEST, encoding='utf-8').read()
    start = src.index('{', src.index('MINISTRY_TERM1'))
    depth = 0
    for i in range(start, len(src)):
        if src[i] == '{':
            depth += 1
        elif src[i] == '}':
            depth -= 1
            if depth == 0:
                return json.loads(src[start:i + 1])
    raise RuntimeError('could not parse MINISTRY_TERM1')


def book(key):
    books = manifest()
    if key not in books:
        raise SystemExit('unknown book key: %s' % key)
    return books[key]


def pdf_path(key):
    safe = re.sub(r'[^A-Za-z0-9._-]', '_', key)
    return os.path.join(CACHE, 'pdfs', safe + '.pdf')


def fetch(key):
    """Download the book once. Azhar URLs contain raw Arabic: percent-encode."""
    path = pdf_path(key)
    if os.path.exists(path) and open(path, 'rb').read(4) == b'%PDF':
        return path
    os.makedirs(os.path.dirname(path), exist_ok=True)
    url = quote(book(key)['src'], safe=':/?&=#%+~')
    last = None
    for attempt in range(ATTEMPTS):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
            with urllib.request.urlopen(req, timeout=TIMEOUT) as r, open(path, 'wb') as f:
                f.write(r.read())
            if open(path, 'rb').read(4) != b'%PDF':
                raise RuntimeError('not a pdf (%d bytes)' % os.path.getsize(path))
            return path
        except Exception as exc:                      # noqa: BLE001
            last = exc
            time.sleep(BACKOFF)
    raise SystemExit('download failed after %d attempts: %s (%s)' % (ATTEMPTS, key, last))


def pdf_pages(path):
    info = subprocess.run(['pdfinfo', path], capture_output=True, text=True).stdout
    m = re.search(r'^Pages:\s+(\d+)', info, re.M)
    return int(m.group(1)) if m else 0


def page_text(path, first, last):
    return subprocess.run(['pdftotext', '-f', str(first), '-l', str(last), path, '-'],
                          capture_output=True, text=True).stdout


def probe(key):
    """Classify the book. Returns dict with cat, pages, chars, offset."""
    path = fetch(key)
    pages = pdf_pages(path)
    sample = page_text(path, 4, min(12, pages or 12))
    chars = len(sample.strip())
    if chars < MIN_TEXT_CHARS:
        whole = page_text(path, 1, pages or 1)
        chars = len(whole.strip())
        if chars < MIN_TEXT_CHARS:
            return {'cat': 'image-only', 'pages': pages, 'chars': chars, 'offset': 0}
        sample = whole
    arabic = len(re.findall(r'[\u0600-\u06FF]', sample))
    latin = len(re.findall(r'[A-Za-z\u00C0-\u024F]', sample))
    total = len([c for c in sample if not c.isspace()]) or 1
    words = re.findall(r'[\u0600-\u06FF]{3,}', sample)
    toks = re.findall(r'\S+', sample) or ['']
    latin_words = re.findall(r'[A-Za-z\u00C0-\u024F]{3,}', sample)
    ar_ratio, ar_word = arabic / total, len(words) / len(toks)
    # Some books have a text layer whose Arabic is scrambled: kashida runs
    # (المصطططلحات for المصطلحات) and alef-with-hamza used as a space
    # (الربامجإاجملانيةإ for البرامج المجانية). Count both. A book like that has
    # a text layer but the words in it are not the book's words, so it needs OCR
    # just as much as a scan does.
    runs = len(re.findall(r'([\u0600-\u06FF])\1{2,}', sample))
    hamza_as_space = sample.count('\u0625')
    scrambled = runs > len(toks) * 0.005 or hamza_as_space > arabic * 0.012
    lat_ratio, lat_word = latin / total, len(latin_words) / len(toks)
    if ar_ratio >= 0.15 and ar_word >= 0.35 and not scrambled:
        cat = 'text'
    elif lat_ratio >= 0.25 and lat_word >= 0.35:
        cat = 'text-latin'
    elif ar_ratio >= 0.15 or lat_ratio >= 0.25:
        cat = 'glyph-mangled'      # has a text layer, but it decodes to junk -> OCR
    else:
        cat = 'image-only'         # scanned pages, no text layer -> OCR
    return {'cat': cat, 'pages': pages, 'chars': chars, 'scrambled': scrambled,
            'offset': find_offset(key, path),
            'offset_forced': 'CURRICULUM_OFFSET' in os.environ}


def find_offset(key, path=None):
    """printed page -> PDF page offset.

    The offset is chosen by scoring, not by the first page that happens to
    contain a word from the first lesson's title: try every plausible offset
    (-2 to +8) and keep the one where the most lesson pages start with their
    own title. A heading sits at the top of its page, so the right offset makes
    every lesson's first page open with the lesson's first content word; a
    wrong one makes the pages open with the previous lesson's text.
    """
    forced = os.environ.get('CURRICULUM_OFFSET')
    if forced is not None:
        try:
            value = int(forced)
        except ValueError:
            raise SystemExit('CURRICULUM_OFFSET must be an integer, got %r. '
                             'Fix it or unset it; there is no default.' % forced)
        print('offset forced to %+d by CURRICULUM_OFFSET. This value must come from a '
              'hand check against a printed folio, not from a guess.' % value,
              file=sys.stderr)
        return value
    path = path or fetch(key)
    lessons = [row for row in (derived_ranges(key) or _manifest_ranges(key)) if row[1]]
    if not lessons:
        return 0
    sample = lessons[:8]
    needles = []
    for title, printed, _last in sample:
        words = [w for w in re.findall(r'[^\W\d_]+', title) if len(w) > 3]
        if words:
            needles.append((printed, words[0]))
    if not needles:
        return 0
    best, best_score = 0, -1
    for offset in range(-2, 9):
        score = 0
        for printed, needle in needles:
            text = repair(page_text(path, printed + offset, printed + offset))
            head = text[:200]
            if any(word in head for word in ('المحتويات', 'Contents', 'Table des',
                                             'Sommaire', 'Índice', 'Indice', 'Index')):
                continue
            if re.search(r'(?<!\w)' + re.escape(needle) + r'(?!\w)', head):
                score += 1
        if score > best_score or (score == best_score and abs(offset) < abs(best)):
            best, best_score = offset, score
    return best


def derived_ranges(key):
    """[[title, first, last], ...] from scripts/curriculum/derived-ranges/<key>.json.

    A book whose manifest chapters are empty or truncated gets a sidecar read by
    hand off its own contents page. The sidecar wins outright: whoever read the
    contents page judged which entries are real lessons, so no page cap and no
    manifest merging applies. Returns None when there is no sidecar.
    """
    for name in (key + '.json', re.sub(r'[^A-Za-z0-9._-]', '_', key) + '.json'):
        path = os.path.join(DERIVED, name)
        if os.path.exists(path):
            break
    else:
        return None
    with open(path, encoding='utf-8') as fh:
        data = json.load(fh)
    lessons = data.get('lessons') if isinstance(data, dict) else data
    out = []
    for entry in lessons or []:
        if isinstance(entry, dict):
            title = entry.get('title') or ''
            first, last = entry.get('first'), entry.get('last')
        else:
            title = entry[0] if entry else ''
            first = entry[1] if len(entry) > 1 else 0
            last = entry[2] if len(entry) > 2 else 0
        out.append([title, int(first or 0), int(last or 0)])
    if not out:
        return None
    for n in range(len(out)):
        nxt = out[n + 1][1] if n + 1 < len(out) else 0
        if out[n][1] and nxt and not out[n][2]:
            out[n][2] = nxt - 1
    return out


def lesson_ranges_with_source(key):
    """(ranges, 'derived'|'manifest'). Logs which one it used."""
    derived = derived_ranges(key)
    if derived:
        sys.stderr.write('derived ranges: derived-ranges/%s (%d lessons, manifest skipped)\n'
                         % (os.path.basename(key) + '.json', len(derived)))
        return derived, 'derived'
    return _manifest_ranges(key), 'manifest'


def lesson_ranges(key):
    """[[title, firstPrintedPage, lastPrintedPage], ...].

    Uses the hand-read sidecar in scripts/curriculum/derived-ranges/ when the key
    has one, and says so in the log. Otherwise the manifest.
    """
    return lesson_ranges_with_source(key)[0]


def _manifest_ranges(key):
    """A lesson runs from its own page to the page before the next lesson starts,
    capped at 14 pages so one bad manifest entry cannot swallow a chapter."""
    out = []
    for chapter in book(key)['chapters']:
        for entry in chapter['l']:
            first = entry[1] if isinstance(entry[1], int) else 0
            last = entry[2] if len(entry) > 2 and isinstance(entry[2], int) else first
            out.append([entry[0], first, last])
    for n in range(len(out)):
        nxt = out[n + 1][1] if n + 1 < len(out) else 0
        if out[n][1] and nxt:
            out[n][2] = max(out[n][2] or out[n][1], nxt - 1)
    return out


def extract(key):
    """Write one repaired text file per lesson, plus a summary. Returns the summary."""
    path = fetch(key)
    offset = find_offset(key, path)
    outdir = os.path.join(CACHE, 'lessons', re.sub(r'[^A-Za-z0-9._-]', '_', key))
    os.makedirs(outdir, exist_ok=True)
    rows = []
    ranges, source = lesson_ranges_with_source(key)
    for n, (title, first, last) in enumerate(ranges):
        if not first:
            open(os.path.join(outdir, '%02d.txt' % n), 'w', encoding='utf-8').write('')
            rows.append({'n': n, 'title': title, 'from': 0, 'to': 0, 'chars': 0})
            continue
        raw = page_text(path, first + offset, last + offset)
        text = repair(raw)
        open(os.path.join(outdir, '%02d.txt' % n), 'w', encoding='utf-8').write(text)
        rows.append({'n': n, 'title': title, 'from': first, 'to': last, 'chars': len(text)})
    return {'bookKey': key, 'offset': offset, 'pdf': path, 'dir': outdir,
            'rangesSource': source,
            'lessons': rows}


def extract_from_ocr(key):
    """Build the lesson files from OCR'd pages instead of the PDF text layer.

    For image-only and glyph-mangled books there is no text layer to slice, so the
    pages come from .cache/ocr/<bookKey>/pNNN.txt. The lesson boundaries are the
    same printed ranges as ever, shifted by the offset, which for a scan cannot be
    read off the text layer and has to be checked by hand against a printed folio
    (CURRICULUM_OFFSET). Missing pages are reported, never silently skipped.
    """
    ranges, source = lesson_ranges_with_source(key)
    offset = find_offset(key)
    safe = re.sub(r'[^A-Za-z0-9._-]', '_', key)
    ocrdir = os.path.join(CACHE, 'ocr', safe)
    outdir = os.path.join(CACHE, 'lessons', safe)
    if not os.path.isdir(ocrdir):
        raise SystemExit('no OCR pages for %s: run `booklib.py ocr "%s"` first' % (key, key))
    os.makedirs(outdir, exist_ok=True)
    rows, missing = [], []
    for n, (title, first, last) in enumerate(ranges):
        if not first:
            open(os.path.join(outdir, '%02d.txt' % n), 'w', encoding='utf-8').write('')
            rows.append({'n': n, 'title': title, 'from': 0, 'to': 0, 'chars': 0})
            continue
        parts = []
        for printed in range(first, last + 1):
            page = printed + offset
            path = os.path.join(ocrdir, 'p%03d.txt' % page)
            if os.path.exists(path):
                parts.append(open(path, encoding='utf-8').read())
            else:
                missing.append(page)
        text = '\n'.join(parts)
        open(os.path.join(outdir, '%02d.txt' % n), 'w', encoding='utf-8').write(text)
        rows.append({'n': n, 'title': title, 'from': first, 'to': last, 'chars': len(text)})
    return {'bookKey': key, 'offset': offset, 'ocrDir': ocrdir, 'rangesSource': source,
            'missingPages': sorted(set(missing)), 'dir': outdir, 'lessons': rows}


def ocr_language(key):
    """Which tesseract model this book needs.

    Arabic books need `ara`; Latin-script books need `eng`, and running `ara`
    over an English page returns junk. CURRICULUM_OCR_LANG overrides the guess.
    """
    forced = os.environ.get('CURRICULUM_OCR_LANG')
    if forced:
        return forced
    path = fetch(key)
    sample = page_text(path, 4, 12)
    arabic = len(re.findall(r'[\u0600-\u06FF]', sample))
    latin = len(re.findall(r'[A-Za-z\u00C0-\u024F]', sample))
    return 'ara' if arabic >= latin else 'eng'


def ensure_model(lang):
    """Make sure the best-quality model for this language is on disk.

    tessdata_best, not tessdata_fast: on the same page at the same 300 dpi, fast
    returned "فهذا العلم يمتاج للين" where best returned "فهذا العلم يحتاج للتبين،
    إلا أنه لا ينبغي المبالغة معه في تطويل العبارة". Fast is not good enough to
    author questions from. The models are 100-400 MB each, so they are downloaded
    once into .cache/tessdata and reused.
    """
    os.makedirs(MODELS_DIR, exist_ok=True)
    path = os.path.join(MODELS_DIR, '%s.traineddata' % lang)
    if os.path.exists(path) and os.path.getsize(path) > 1024:
        return path
    url = MODEL_BASE % lang
    print('fetching %s model from %s' % (lang, url), file=sys.stderr)
    try:
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(req, timeout=300) as response, open(path, 'wb') as handle:
            handle.write(response.read())
    except Exception as exc:                                  # noqa: BLE001
        raise SystemExit('could not fetch the %s model: %s. Put a tessdata_best '
                         '%s.traineddata in %s by hand.' % (lang, exc, lang, MODELS_DIR))
    return path


def ocr(key, pages=None):
    """OCR pages into .cache/ocr/<bookKey>/pNNN.txt. One page at a time, cached."""
    path = fetch(key)
    outdir = os.path.join(CACHE, 'ocr', re.sub(r'[^A-Za-z0-9._-]', '_', key))
    os.makedirs(outdir, exist_ok=True)
    lang = ocr_language(key)
    model = ensure_model(lang)
    print('ocr language: %s, model: %s (tessdata_best)' % (lang, model), file=sys.stderr)
    total = pdf_pages(path)
    wanted = range(1, total + 1) if not pages else pages
    done = 0
    for page in wanted:
        target = os.path.join(outdir, 'p%03d.txt' % page)
        if os.path.exists(target):
            continue
        png = os.path.join(outdir, 'p%03d.png' % page)
        subprocess.run(['pdftoppm', '-r', str(OCR_DPI), '-f', str(page), '-l', str(page),
                        '-png', '-singlefile', path, png[:-4]], check=True)
        text = subprocess.run(['tesseract', png, '-', '-l', lang, '--tessdata-dir', MODELS_DIR],
                              capture_output=True, text=True).stdout
        open(target, 'w', encoding='utf-8').write(repair(text))
        os.remove(png)
        done += 1
    return {'ocr_dir': outdir, 'pages': total, 'newly_done': done, 'language': lang}


def main(argv):
    if len(argv) < 3:
        raise SystemExit(__doc__)
    command, key = argv[1], argv[2]
    if command == 'probe':
        print(json.dumps(probe(key), ensure_ascii=False))
    elif command == 'extract' and '--from-ocr' in argv:
        summary = extract_from_ocr(key)
        print('offset %+d from OCR pages, %d lessons, %d chars, %d missing pages (ranges from %s)' %
              (summary['offset'], len(summary['lessons']),
               sum(r['chars'] for r in summary['lessons']),
               len(summary['missingPages']), summary['rangesSource']))
        for row in summary['lessons']:
            print('  %02d p%s-%s %6dch %s' % (row['n'], row['from'], row['to'], row['chars'], row['title'][:60]))
        if summary['missingPages']:
            print('  missing OCR pages: %s' % summary['missingPages'][:20])
    elif command == 'extract':
        summary = extract(key)
        print('offset %+d, %d lessons, %d chars (ranges from %s)' %
              (summary['offset'], len(summary['lessons']),
               sum(r['chars'] for r in summary['lessons']), summary['rangesSource']))
        for row in summary['lessons']:
            print('  %02d p%s-%s %6dch %s' % (row['n'], row['from'], row['to'], row['chars'], row['title'][:60]))
    elif command == 'ocr':
        pages = None
        if '--pages' in argv:
            span = argv[argv.index('--pages') + 1]
            lo, _, hi = span.partition('-')
            pages = range(int(lo), int(hi or lo) + 1)
        print(json.dumps(ocr(key, pages), ensure_ascii=False))
    else:
        raise SystemExit(__doc__)


if __name__ == '__main__':
    main(sys.argv)
