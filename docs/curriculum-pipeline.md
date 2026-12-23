# Curriculum runbook: one book to one question bank

This is written for an agent that has never seen this repository. Follow it in
order and you will produce a bank file the app can load, without asking anyone
anything. Every path is relative to the repository root.

Read this whole page before you start. It takes one book at a time; you take one
book, and another worker takes another.

## 0. What you are producing

One JSON file in `src/data/questions/` holding objective questions generated
from the text of one Ministry textbook, plus its registration in the generated
`src/data/questions/manifest.json` (run `python3 scripts/curriculum/register_banks.py`,
which also copies the banks to `public/data/questions/` where the app fetches
them one at a time). Nothing else. No app code changes, no styling, no new
dependencies.

Four rules, non-negotiable, from the product owner:

1. Every question is marked as generated, in the data (`"generated": true`) and
   in the UI (the app reads that flag; you never write UI).
2. Formats: `blank` (fill in the blank), `mcq` (multiple choice), and `open`
   (a printed question shown with an "اعرض الإجابة" button that reveals the
   book's own answer). Every question also carries `source`: `printed` when the
   question is copied from the book, `authored` when someone wrote it. The
   builder and both validators reject a question with no source label.

   Two things about `open` that are easy to get wrong:
   - `perLesson[].count` counts only `blank` and `mcq`. The app's
     `questionsForLesson` skips `open` questions, so a count that included them
     makes the bank disagree with its own summary and `check_banks.mts` fails
     with PERLESSON MISMATCH. `build_bank.py` does this correctly; a hand-edited
     or older bank does not.
   - An `open` question takes no `options`; both validators reject options on it.
3. A question must be answerable from the lesson's own text and nothing else. No
   outside knowledge, no invented dates or numbers, no facts from a later lesson.
4. Every question carries the printed page it came from, so an admin can find it.

## 1. The book manifest

`src/data/ministry/term1-2026-27.ts` exports `MINISTRY_TERM1`, an object keyed by
book key. The key format is `<system>|<stage>|<subject>|<variant>`, for example:

- `g|sec-3|statistics|ar` — general secondary, third year, statistics, Arabic
- `g|sec-3|math-applied|en` — same book in the English-language stream
- `a|sec-3|fiqh-hanafi|any` — Azhar secondary, third year, Hanafi fiqh

Each value has exactly two fields:

```json
"g|sec-3|statistics|ar": {
  "src": "https://.../Statistics_Arabic_Sec3.pdf",
  "chapters": [
    { "t": "الوحدة الأولى", "l": [["1-1 الارتباط", 4], ["2-1 الانحدار", 16, 27]] }
  ]
}
```

- `src` is the PDF URL. It may contain raw Arabic characters (every Azhar book
  does).
- `chapters[].t` is the chapter title, unused by the pipeline.
- `chapters[].l` is the lesson list. Each entry is `[title, firstPrintedPage]`
  or `[title, firstPrintedPage, lastPrintedPage]`. The third element is often
  missing, and a few entries have `null` pages (a prerequisite or objectives
  page); those produce no questions.
- `firstPrintedPage` is the page number printed in the book, not the PDF page
  index. See step 5.

Never edit this file. Read it.

## 2. Download a book

```bash
python3 scripts/curriculum/booklib.py probe "g|sec-3|statistics|ar"
```

That downloads to `.cache/pdfs/<bookKey>.pdf` if the file is not there and valid,
then prints one JSON line with the book's category (step 3). The download rules
are already in `booklib.fetch` and you should not re-implement them:

- percent-encode the URL before the request:
  `quote(url, safe=':/?&=#%+~')`. Without this, every Azhar book fails with
  `'ascii' codec can't encode characters`.
- 120 second timeout per attempt, 3 attempts, 3 second backoff.
- validate the result: the file must start with `%PDF` and `pdfinfo` must report
  a page count above zero. An empty body or an HTML error page is a failed
  attempt, not a book. This is what makes an "image-only" verdict trustworthy.
- if all three attempts fail, the book is `unmeasured`: name it in your report and
  move on. Do not loop.

One core, one download at a time: two workers sharing this machine should not run
downloads simultaneously, they will just take turns.

## 3. Does this book need OCR?

```bash
python3 scripts/curriculum/booklib.py probe "<bookKey>"
```

The verdict is one of:

| category | meaning | what you do |
| --- | --- | --- |
| `text` | Arabic text layer, real words | go straight to step 6 |
| `text-latin` | Latin-script text layer | go straight to step 6 |
| `glyph-mangled` | a text layer exists but decodes to junk (no real words) | OCR (step 4) |
| `image-only` | no text layer at all, the pages are scans | OCR (step 4) |
| `unmeasured` | the download failed 3 times | report and skip |

The exact test, so you can check it by hand if you doubt the verdict:

1. `pdftotext -f 4 -l 12 book.pdf -` (nine pages, past the cover).
2. If that returns fewer than 400 non-space characters, run `pdftotext book.pdf -`
   over the whole file. Fewer than 400 characters again means `image-only`. The
   400 floor exists because scans often carry page numbers and a heading in the
   text layer, which is not text a student can learn from.
3. Otherwise compute, over the sampled text: the share of characters that are
   Arabic, the share of whitespace-separated tokens that are Arabic words of 3+
   letters, and the same two numbers for Latin.
4. Arabic share ≥ 0.15 and Arabic word share ≥ 0.35, **and the Arabic is not
   scrambled** → `text`. Scrambled means the text layer has the right letters in
   the wrong words: kashida runs (`المصطططلحات` for `المصطلحات`) and alef with
   hamza standing in for a space (`الربامجإاجملانيةإ` for `البرامج المجانية`).
   `probe` flags it when more than 0.5% of tokens carry a run of three identical
   letters, or more than 1.2% of Arabic letters are `إ`. A scrambled book needs
   OCR exactly like a scan: the words in its text layer are not the book's words,
   and questions written from them are nonsense. `g|sec-2|ict|ar` is the example
   to test this against.
   Latin share ≥ 0.25 and Latin word share ≥ 0.35 → `text-latin`.
   Either script share ≥ 0.15 but the word share fails → `glyph-mangled`.
   Neither script reaches its share → `image-only`.

`booklib.probe` implements exactly this. Trust it over a glance at the PDF.

## 4. OCR a book (only for `glyph-mangled` and `image-only`)

```bash
python3 scripts/curriculum/booklib.py ocr "<bookKey>"            # whole book
python3 scripts/curriculum/booklib.py ocr "<bookKey>" --pages 40-60
```

Settings, fixed, do not tune them:

- `pdftoppm -r 300` — 300 dpi. 200 dpi is 2.25 s a page instead of 4.2 s and
  visibly corrupts Arabic letter shapes. It is not an acceptable trade.
- `tesseract -l <language>` — chosen per book by `ocr_language()`: `ara` when the
  page sample is mostly Arabic, `eng` when it is mostly Latin. An English book read
  with `ara` comes back as junk; this is not a tuning knob. Override with
  `CURRICULUM_OCR_LANG=eng` only if the guess is wrong, and say so in your report.
  The model must be **tessdata_best**, not tessdata_fast. On the same page at the
  same 300 dpi, fast returned "فهذا العلم يمتاج للين" where best returned
  "فهذا العلم يحتاج للتبين، إلا أنه لا ينبغي المبالغة معه في تطويل العبارة"; for
  Arabic, fast is not good enough to author questions from. `ensure_model()`
  downloads the best model into `.cache/tessdata` on first use and every
  tesseract call passes `--tessdata-dir` at it, so nothing depends on the box's
  own install. Each model is 100-400 MB, downloaded once.
- output: one text file per PDF page, `.cache/ocr/<bookKey>/pNNN.txt`, already
  passed through the repair map. Pages are cached individually, so an interrupted
  run resumes where it stopped and re-running is free.
- budget about 4.2 seconds a page on one core. A 150-page book is roughly 11
  minutes. Say so in your report rather than sitting silent for an hour.

OCR is only for reading the book. When the book is OCR'd you build lesson text
from the per-page files instead of `pdftotext` (step 6, option B):

```bash
python3 scripts/curriculum/booklib.py extract "<bookKey>" --from-ocr
```

`--from-ocr` assembles the same `.cache/lessons/<bookKey>/NN.txt` files from
`.cache/ocr/<bookKey>/pNNN.txt`, using the same printed ranges shifted by the
offset, and prints how many pages were missing rather than skipping them quietly.
Run `ocr` to completion first: a page that has not been OCR'd yet shows up as a
missing page, not as empty text.

For a scan the offset cannot be read off the text layer, because there is none.
Set it from a printed folio you can see in an OCR'd page (`CURRICULUM_OFFSET`,
step 5) and say in your report which page you checked it against.

## 5. Printed page → PDF page offset

The manifest gives printed page numbers; `pdftotext` and `pdftoppm` take PDF page
indices. The difference is the front matter: covers, a contents page, sometimes a
unit opener. It is +2 for the Arabic statistics book, +4 for applied mathematics
in English, and it differs per book.

`booklib.find_offset` finds it by scoring, not by a single lucky page. It tries
every plausible offset from -2 to +8, and for each one checks whether the first
page of each of the first eight lessons opens with that lesson's first content
word (a heading sits at the top of its page). The offset with the most hits wins;
ties go to the smallest absolute offset. Pages that are a table of contents
(`المحتويات`, `Sommaire`, `Contents`, `Table des`, `Index`) are skipped.

Two failure modes this replaced, both of which produce silently wrong lesson
text: matching a word anywhere on the page (a word from the lesson title often
appears in the prerequisite pages that come before it), and using only the first
manifest entry (some books start with a prerequisite entry that has no page
number, so there is nothing to match).

Verified offsets, for reference: statistics ar and fr +4, applied mathematics en
and fr +4, ICT ar +1. They differ per book, including between the Arabic and the
English edition of the same book.

### When the automatic offset cannot work: `CURRICULUM_OFFSET`

Some books cannot be scored at all. If every lesson title in the manifest begins
with the same word (`الفصل`, `الوحدة`, `الباب`, `احلديث`), that word appears in the
running header of every page, so every candidate offset scores the same and the
answer is arbitrary. Do not accept an arbitrary offset.

Set it by hand instead:

```bash
export CURRICULUM_OFFSET=5      # the value you established, not a guess
python3 scripts/curriculum/booklib.py extract "<bookKey>"
```

`probe` then reports `"offset_forced": true`, and the offset printed by `extract`
carries a line on stderr saying it was forced and to what. If the variable is set
to something that is not an integer the tool stops rather than falling back to
the automatic search, because a silent fallback would hide the fact that nobody
checked.

How to establish the value by hand, every time:

1. Pick a printed page you can identify, usually the first page of the first
   lesson, and read its printed folio number in the page image or footer.
2. Find which PDF page that is: `pdftotext -f N -l N book.pdf -` for a few N, or
   render pages with `pdftoppm -f N -l N -r 100 -png book.pdf out` and look.
3. `offset = pdfPage - printedPage`.
4. Confirm on a second lesson, far from the first. If the two disagree, the book
   has pages inserted mid-file and no single offset is right: stop and report it.

Unset the variable (`unset CURRICULUM_OFFSET`) as soon as that book is done, or
every later book in the same shell inherits it.

A forced offset with no hand check behind it is worse than a wrong automatic one,
because nobody questions it and every question in the bank is grounded in the
wrong page.

It is reported by `probe` and by `extract`. Still check it: print the first 100
characters of two or three lesson files. Each should open with its own heading,
not with the previous lesson's text. If it does not, the offset is wrong and every
question you write will be grounded in the wrong page.

## 6. Slice the book into lessons

```bash
python3 scripts/curriculum/booklib.py extract "<bookKey>"
```

This writes `.cache/lessons/<bookKey>/NN.txt`, one file per manifest lesson, where
`NN` is the lesson's index in manifest order (00, 01, 02 …). Each file is the
lesson's own text, repaired, with the printed page range printed in the summary:

```
offset +2, 15 lessons, 203546 chars
  00 p4-15  20816ch 1 - 1 Correlation
  01 p16-27 17025ch 1 - 2 Regression
```

Rules it applies, and the reasons:

- A lesson runs from its printed page to the page before the next lesson starts.
  The manifest usually lists only the first page, so without this every lesson
  would be one page long.
- The range is capped at 14 pages so one bad manifest entry cannot swallow a
  chapter.
- Entries with `null` pages get an empty file. Those are objectives and
  prerequisite pages; they get no questions and you say so in your report.
- Lesson text is passed through the repair map (step 7) before it is written.

For an OCR'd book, build the lesson text from `.cache/ocr/<bookKey>/pNNN.txt`
using the same printed ranges shifted by the offset. Concatenate the pages of the
range in order; do not re-run tesseract per lesson.

Read each lesson file before you write questions for it. Do not write questions
from a summary of the book or from what you know about the subject.

### When the manifest has no usable page ranges: derived-ranges sidecars

30 of the 216 manifest entries give no usable lesson pages, so `extract` produces
no lesson text at all for them. Two shapes:

- 20 keys have empty chapter lists (`l: []`). Examples: every `chemistry` book,
  `g|sec-3|english|any`, `g|prep-3|media|any`, the `english` and `second-english`
  books in most years, `g|sec-2|second-spanish|any`, `g|sec-2|second-italian|any`.
- 10 keys list chapter and lesson titles but no page numbers. Examples:
  `g|sec-2|english|any` (30 entries), `g|sec-1|second-spanish|any` (26),
  `g|prep-1|social|any` (11), `g|prep-2|library|any` (11),
  `g|sec-2|second-french|any` (10), `g|sec-1|second-french|any` (10),
  `g|sec-3|second-french|any` (8), `g|sec-2|second-english|any` (4),
  `g|sec-3|second-spanish|any` (1), `b|sec-2|accounting|fr` (1).

For those, read the book's own contents page by hand and write the ranges into
`scripts/curriculum/derived-ranges/<bookKey>.json`:

```json
{"bookKey": "g|sec-3|english|any", "lessons": [
  {"title": "Unit 1: ...", "first": 9,  "last": 24},
  {"title": "Unit 2: ...", "first": 25, "last": 40}
]}
```

`first` and `last` are printed page numbers, exactly as the manifest would have
carried them. A bare list of the same objects, or of `[title, first, last]`
triples, works too. The filename is the book key verbatim (the key has `|` in it;
that is fine on every filesystem we build on), and a key with `|` replaced by `_`
is accepted as well.

`extract` and every other tool that needs lesson ranges check the sidecar first:

- Sidecar present: it wins outright, the manifest is not read, and the log says
  `derived ranges: derived-ranges/<key>.json (N lessons, manifest skipped)`. The
  summary line ends `(ranges from derived)`. No page cap and no manifest merging
  is applied, because the person who read the contents page judged which entries
  are real lessons.
- No sidecar: the manifest path above, and the summary says `(ranges from
  manifest)`.

Rules for the sidecar:

- Only real lessons. Skip the contents page itself, the introduction if it is not
  taught, answer keys, and reference lists.
- Use the printed page numbers from the contents page, not PDF page numbers. The
  offset is applied on top, the same as for the manifest.
- If a lesson's last page is not printed, leave `last` out (or `0`) and the next
  lesson's first page is used as the boundary.
- Leave `title` in the book's own words. It is what the student sees.

## 7. The text repair map

`scripts/curriculum/ar_text.py`. Two functions:

- `clean(text)` — NFKC, drops presentation-form codepoints, tatweel, bidi marks
  and unmapped glyph runs, collapses runs of spaces.
- `fix(text)` — repairs the words the extraction reverses. Both `pdftotext` and
  tesseract turn `لا` into `ال` inside a word, so `العلاقة` comes back as
  `العالقة`, `الذى` for `الذي`, `خالل` for `خلال`, `مالحظاتك` for `ملاحظاتك`.
  The list of repaired words is `WORDS` in that file.
- `repair(text)` — `fix(clean(text))`, which is what the pipeline calls.

Applied already by `extract`, `ocr` and `build_bank`. Apply it to anything you
write by hand into a question too, and if you meet a damaged word that is not in
`WORDS`, add it there (word in, corrected word out) rather than fixing one
question by hand.

This is not cosmetic: a question that says `العالقة` where the book says
`العلاقة` reads as broken Arabic to a student, and a machine-written question with
a spelling defect loses the student's trust in the whole feature.

## 8. The question bank schema

Written by `scripts/curriculum/build_bank.py`. Shape:

```json
{
 "bookKey": "g|sec-3|statistics|ar",
 "generated": true,
 "questions": [
  {
   "id": "g|sec-3|statistics|ar|0#1",
   "lessonId": "g|sec-3|statistics|ar|0",
   "format": "blank",
   "prompt": "الارتباط طريقة إحصائية يمكن من خلالها تحديد ______ ونوع العلاقة بين متغيرين.",
   "answer": "درجة",
   "generated": true,
   "sourcePage": 4
  },
  {
   "id": "g|sec-3|statistics|ar|0#2",
   "lessonId": "g|sec-3|statistics|ar|0",
   "format": "mcq",
   "prompt": "ينعدم الارتباط عندما يكون معامل الارتباط يساوي:",
   "options": ["صفر", "1", "-1", "0.5"],
   "answer": "صفر",
   "generated": true,
   "sourcePage": 6
  }
 ],
 "perLesson": [
  {"lessonId": "g|sec-3|statistics|ar|0", "title": "1-1 الارتباط", "count": 12}
 ],
 "lessons": [
  {"lessonId": "g|sec-3|statistics|ar|0", "title": "1-1 الارتباط", "printedPage": 4, "pageTo": 15}
 ]
}
```

You do not write this file by hand. You write the authored list (step 9) and the
builder produces this.

Hard requirements the app enforces (`src/lib/questions.ts`, `validateBank`):

- `generated` is `true` on the bank and on every question.
- every question has a non-empty `answer`.
- `mcq` has at least two `options` and the answer is one of them (compared after
  stripping punctuation, so `-0.8` and `0.8-` are the same; do not rely on that).
- `blank` prompts contain the gap as six underscores: `______`.
- `format` is `blank` or `mcq`. Nothing else is auto-marked.
- the gap replaces a **whole word**. A gap cut out of the middle of a word ships a
  bare letter to the student: replacing the article inside `بالثقافة` gives
  `المتعلقة ب______ الثقافة`, and `لـ______` loses its tatweel in the repair pass
  and becomes `ل______`. Both the builder and `validate_bank.py` refuse a bank
  whose gap has a bare `ب`, `ل` or `ك` stuck to it when the article follows or the
  answer carries the article, or a gap with letters straight after it. `و` and `ف`
  are conjunctions and attach to the next word legitimately, so they are allowed.
  Reword the prompt rather than moving the gap half a word.
- `sourceNoteAr` (Arabic) and `sourceNoteEn` (English) are optional and free text,
  and they are an **internal audit trail**: never shown to a student, never
  rendered in the quiz, the review screen or anywhere else in the UI. They exist
  so a reviewer can tell later how the text behind a bank was obtained. The older
  spellings `sourceNote` and `note` are read by the builder as aliases and
  rewritten under these names; write the canonical ones.
  Set them whenever the way the text was obtained could matter to a reviewer
  later: a text layer that was scrambled and needed OCR, a book that was OCR'd at
  300 dpi with tessdata_best, a translation of another edition, a chapter the
  manifest splits badly. They survive a rebuild of the bank, and they are the only
  record of that judgement once the session is over.

## 9. Author the questions

Write one JSON list to a path of your choosing, for example
`.cache/authored/<bookKey>.json`:

```json
[
 {"lesson": 0, "format": "blank", "prompt": "...______...", "answer": "...", "sourcePage": 4},
 {"lesson": 0, "format": "mcq", "prompt": "...", "options": ["a","b","c"], "answer": "a", "sourcePage": 6}
]
```

- `lesson` is the index from the extract summary, not the page.
- `sourcePage` is the printed page the fact is on. If you are unsure, use the
  lesson's first printed page rather than inventing a number.
- Aim for 5 to 9 questions per lesson that has real content. One per fact, not one
  per sentence.
- A question must be answerable from the lesson text alone. If a fact needs
  knowledge from another lesson or from general knowledge, drop it.
- Numbers in worked examples are good questions when the lesson states the answer
  in its own solution ("in the example, the reaction at A equals …"). Do not ask
  the student to compute something the book never computes.
- Write the question in the book's own language: Arabic book, Arabic questions;
  English book, English questions.
- Do not duplicate the same fact in both formats to inflate the count. A `blank`
  and an `mcq` asking the same sentence is padding; the app shows both.

## 10. Gates: what a book must pass before it counts

Run all of these and paste the output into your report:

```bash
python3 scripts/curriculum/build_bank.py "<bookKey>" .cache/authored/<bookKey>.json
python3 scripts/curriculum/validate_bank.py src/data/questions/*.json
node --experimental-strip-types scripts/curriculum/check_banks.mts
python3 scripts/curriculum/register_banks.py
npx tsc --noEmit
npm test
```

`check_banks.mts` runs the app's own `validateBank` and `questionsForLesson` over
every bank on disk. `validate_bank.py` mirrors those rules for one file; this runs
the real ones over all of them and fails if any bank is rejected or if a lesson's
question count disagrees with what `perLesson` claims.

`validate_bank.py` is the same rule set as `build_bank.py`, applied to finished
files. Use it on any bank you did not build yourself: a bank that arrives from
another worker, a bank you inherited, a bank you edited by hand. It also checks
that the file name matches its `bookKey`, that every question points at a lesson
in `lessons[]`, that every question has a numeric `sourcePage`, and that the
`perLesson` counts match the questions.

- `build_bank.py` refuses to write a bank that breaks any schema rule above.
- `tsc --noEmit` must print nothing.
- `npm test` must end with `# fail 0` (it is `node --test tests/*.test.ts`; the
  suite is green on `main`, so a failure is yours).
- No empty lesson you cannot explain: a lesson with no questions is allowed only
  when it is an objectives, prerequisite or exercise-only page, and you must name
  it in your report.
- No thin lessons: a lesson whose extracted text is under about 80 characters has
  nothing to ask about. If a real content lesson comes back thin, your offset or
  your OCR is wrong. Fix it, do not generate around it.
- Read your own questions once, after the builder has written the bank, looking
  only at the prompts and answers. A question that is not a question, or an answer
  that is a fragment of a sentence, means stop on that book and say so. Twenty
  books that are genuinely right beat forty with junk in them.

## 11. Naming, so two workers never collide

- A half-finished book stays out of `src/data/questions`. Build it into
  `.cache/inprogress` until the last lesson is written (`build_bank.py` takes an
  optional output directory as its third argument), then build it into
  `src/data/questions`. A partial bank left in the questions directory gets
  registered and shipped by the next `register_banks.py`.
- The bank file is `src/data/questions/` + the book key with `|` replaced by `_` +
  `.json`. `g|sec-3|statistics|ar` becomes `g_sec-3_statistics_ar.json`. The
  builder does this for you and refuses nothing else, so one worker per book key
  means one file per worker.
- `src/data/questions/manifest.json` is shared. Never edit it by hand: run
  `python3 scripts/curriculum/register_banks.py`, which rebuilds it from the files
  on disk in sorted order (and re-copies the banks to `public/data/questions/`).
  Two workers who both run it end up with the same file, so the only conflict is a
  trivial one you resolve by running it again. The app reads the banks and the
  manifest from `public/data/questions/` at runtime, so the build copies them
  first (`npm run questions:index`, wired into `dev` and `build`).
- `.cache/` is per book and git-ignored. Never commit it.
- Do not touch another worker's book, and do not reformat a bank you did not
  build.

## 12. Taking a bank from another worker

If you are the one integrating other workers' banks:

1. Put each file at `src/data/questions/<bookKey with | replaced by _>.json`.
2. `python3 scripts/curriculum/validate_bank.py` the new files. A file that fails
   goes back to its author with the problem list; do not patch it silently.
3. If a book key is already on the branch, keep the version that is there and say
   which ones you skipped. Two banks for one key is a merge, not an import.
4. `register_banks.py`, `npx tsc --noEmit`, `npm test`, then one commit for the
   whole batch with the book keys and question counts in the message.

## 13. Report back

One message per book, with: book key and its title in English, lessons in the
book, lessons carrying questions (and the empty ones named), question count, the
gates' results, and anything you had to decide. Then take the next book.

## Appendix: where the first four banks came from

| book | lessons | questions | notes |
| --- | --- | --- | --- |
| `g|sec-3|psychology|ar` | 30 | 166 | first book, text layer |
| `g|sec-3|statistics|ar` | 15 | 101 | text layer, offset +2 |
| `g|sec-3|ict|ar` | 7 | 30 | text layer, offset +1 |
| `g|sec-3|math-applied|en` | 14 | 69 | text layer, offset +4, two prerequisite pages empty |
| `g|sec-3|statistics|en` | 15 | 66 | English variant of the Arabic statistics book |

## 14. Merging another worker's bank file

Every file that arrives is one of three things, and the count decides which:

| their file vs the branch | what it is | what to do |
| --- | --- | --- |
| bigger, and every prompt on the branch is in it | a real replacement | take it |
| smaller, and prompts on the branch are missing from it | a file built on an older base | **union**, then tell the owner how many they are missing |
| same count | a replacement | take it |

**Never replace a bank with a smaller file.** A worker who is on an older base is
not wrong, they just cannot see what the branch has. Compare by `prompt` and
`answer` after normalising (diacritics, hamza/ya/ta-marbuta, punctuation), never
by `id`: ids are renumbered between files. A merge script must refuse to write
when a single prompt on the branch has no counterpart in the incoming file; that
guard is what stops a 395-question loss from looking like a clean import.

**Duplicates.** Strip literal duplicates (same prompt *and* same answer) inside a
lesson. Cross-lesson repeats of the same vocabulary item are legitimate and stay.
A file whose builder keeps regenerating drill copies is a builder bug, not a
merge problem: report it to the owner and keep stripping.

**`perLesson.count` is `blank + mcq` only**, by design: the app's
`questionsForLesson` returns only auto-markable questions and `check_banks`
compares the two. An open-only lesson is not empty, and the UI shows it through
`lessonQuestionCounts` (`graded` + `reviewed`). When reporting coverage, give
both counters and keep "open only" separate from "no questions at all".

## 15. Manifest defects and `overrides.json`

`src/data/ministry/term1-2026-27.ts` is generated; every correction lives in
`src/data/ministry/overrides.json` and is applied by
`scripts/apply-ministry-overrides.py`. Rule keys, in the order they run:

- `dropLessons` / `dropTitles` / `dropIndices` / `dropTitlesAll` — remove entries.
  `dropIndices` works by position, so **the apply script must not run twice on the
  same file**: a second run deletes different rows. A stamp file in
  `.cache/ministry/` blocks the second run unless `--force` is passed on a freshly
  built file.
- `renameLessons`, `pageFixes` — retitle or re-page one entry.
- `lessonRanges` — replace the pages of several lessons in one book from the
  bank's verified ranges. This is the right tool when a book's manifest ranges
  are wrong as a set, not one at a time.
- `pageConvention` — whether a book's numbers are printed or PDF numbers.
- `bookIssues` — the audit trail of defects found in the book itself.

**The defect that keeps coming back:** an exercise block ("المناقشة والتدريبات")
sits *between* lessons and the manifest attributes it to the wrong one. It can
land at the end of the previous lesson's range (prep-3 fiqh-hanafi) or be the
first page of the next lesson's range (sec-2 fiqh-maliki), so the direction is
not fixed. For every lesson, open the first and last page of its range and
confirm both belong to it. Also watch for books whose manifest simply stops:
`a|sec-1|fiqh-hanafi` leaves 109 printed pages out of the manifest entirely.

### Open item: counting linking questions

The schema has three question formats — `mcq`, `blank`, `open` — and `validate_bank.py`
rejects anything else, so a "linking question" (a question that compares two rulings
from different lessons) is stored as an ordinary `mcq` and carries no machine-readable
mark. Any percentage of linking questions is therefore a builder's estimate, not a
count. If it ever needs to be measured, the cheapest change is a fixed token such as
`link:` at the start of `answerNote` on those questions, which needs no schema or
validator change. Not applied: adding a fourth format or touching the validator while
44k questions are in flight is a risk with no upside.

## 16. Getting text out of a book: what actually works

| book | method that worked |
| --- | --- |
| fiqh-maliki, fiqh-shafii (tables, fractions, inheritance) | `pdftotext -raw` |
| religion-islamic | default `pdftotext`, then strip the direction marks `\u202b \u202c \u200e \u200f \u200b \u2060` |
| math\|fr, math\|ar, math-pure (scanned) | page images, read by eye |
| Arabic books with a broken text layer | Arabic OCR at 200 dpi |
| French/English (Latin text) | plain `pdftotext` |

`-raw` is **not** a general rule: on some Arabic books it returns presentation
forms ("اﻟﻐﻔﻮر" instead of "الغفور"). Use it only for books whose content is
tables. Pages with heavy decoration, ornate headings or overlapping text come out
with doubled letters even in the default mode; those pages are images, so read
them as images.


### 16.1 Post-build superscript restore (mandatory for maths, physics, chemistry)

`ar_text.clean()` runs `unicodedata.normalize('NFKC', …)`, and NFKC folds
superscripts and subscripts into plain digits: `x³` → `x3`, `(2a−3)⁴` →
`(2a−3)4`, `10⁻⁵` → `10−5`, `H₂O` → `H2O`. In a maths bank that turns a power
into a product, so the question is mathematically wrong and the marked answer
is wrong with it.

Measured on the tree: 733 questions still carry proper superscript characters
in 8 banks, and about 775 lost theirs across the night's worker reports. The
two sets are not known to be disjoint.

**The fix is not a regex and not a change to `repair`.** The source PDFs carry
the superscripts correctly; what is missing is a step that puts them back after
the build:

1. Build the bank as usual.
2. Re-read each question's `sourcePage` from the source file **with NFKC
   disabled** (`unicodedata.normalize` skipped for `U+2070–U+209F`,
   `U+00B2/B3/B9`, `U+2080–U+209F`).
3. For every question whose prompt or options contain a letter-or-bracket
   followed by a digit, look for the same expression in the source text; if
   the source has a superscript there, restore it.
4. Never convert in the other direction, and never touch `^` (a caret is
   already correct and is displayed literally — there is no math renderer in
   the app).

**Do not guess:** `H2O`, `Na2CO3`, `cm3`, `m3` are chemical formulas and units
with subscripts, not powers. `R2` in statistics is a power, `R2` in a
programming bank is not. A mechanical pass must be checked against the source
page before it writes.

**Banks flagged `needsRebuild` in `src/data/ministry/overrides.json`** until
this step runs: `g|sec-2|math-pure|ar`, `g|sec-2|math-general|en`,
`g|sec-2|math-applied|fr`, `g|sec-2|physics|fr`. Add `g|sec-1|math|ar`,
`g|sec-2|math|en` and `g|sec-2|math|fr` as their remaining losses are
confirmed.

**Worse than a folded power:** NFKC also drops the sign of a negative exponent.
`10⁻⁵` becomes `105` — not a formatting problem but a different number
(0.00001 vs 105). Any physics or maths bank built through `repair` with negative
exponents in the source is wrong in a way a reader cannot spot from the built
text alone. Until the restore step above exists, treat any bank rebuilt with the
old `repair` as `needsRebuild` even when its file looks clean.

## `answerSource` — مصدر الإجابة

`source` بيقول مصدر **نص السؤال** (`printed` / `authored` / `ocr-generated`)، و`answerSource` بيقول مصدر **الإجابة**:

| القيمة | معناها |
|---|---|
| `generated` | إجابة مولّدة (والمراجعة مسؤولية من ولّدها) |
| `printed` | إجابة مطبوعة في الكتاب نفسه |
| `printed_supplement` | إجابة من ملحق/كتاب إجابات منفصل |

**الحالة في الكود:** `validateBank` بيرفض أي قيمة تانية غير التلاتة دول. الحقل **اختياري** عشان البنوك القديمة، لكن **إلزامي لأي بنك خارجي جديد** (اللي أسئلته عليها `sourceBook`).

**الفجوة المعروفة:** من ٩٬٤٧٨ سؤال خارجي على المنصة، ٨٬٢٩٥ عندهم `answerSource` (٨٧٫٥٪). الباقي (١٬١٨٣) أسئلة بنوك اترفعت قبل ما الحقل يتوحّد، وأغلبها كتاب الطالب عربي بكالوريا (٨٥٨) — ملفها المصدر مش موجود عندنا، فمينفعش نستنتج القيمة من غير المصدر.
