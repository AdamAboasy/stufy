# Delivery file naming

**Rule: the delivered file name is the bank's `bookKey` with `|` replaced by `_`.**

Nothing else. No book nicknames, no language suffixes that are not in the key.

| `bookKey` | file name |
| --- | --- |
| `a\|prep-3\|fiqh-maliki\|any` | `a_prep-3_fiqh-maliki_any.json` |
| `a\|prep-3\|fiqh-hanafi\|any` | `a_prep-3_fiqh-hanafi_any.json` |
| `g\|prep-3\|math\|fr` | `g_prep-3_math_fr.json` |

## Why this is written down

Twice in one night the same file went out as `g_prep-3_<book>_ar.json` when the
bank's own key said `a|prep-3|<book>|any`:

- `g_prep-3_fiqh-hanafi_ar.json`
- `g_prep-3_fiqh-maliki_ar.json`

The first segment (`a|` vs `g|`) is the curriculum stream, and the last segment
(`|any` vs `|ar` vs `|fr`) is the language variant. Both are load-bearing: a
wrong name makes the merge centre file the bank under the wrong key, so it
neither merges nor reports a conflict. It just quietly lands nowhere.

## Check before every send

```bash
python3 -c "import json,sys;print(json.load(open(sys.argv[1],encoding='utf-8'))['bookKey'].replace('|','_'))" src/data/questions/<file>.json
```

The printed name must equal the delivered file name.

---

# Gate: a translated bank must follow its source's lesson order

Every bank that is a translation of another bank runs this before delivery:

```bash
python3 scripts/curriculum/check_translation_order.py \
    src/data/questions/<source>.json \
    src/data/questions/<translation>.json
```

It checks three things:

1. the two banks have the same number of lessons;
2. the `pageTo` sequences are equal, which is what proves the **lesson order** matches
   (identical pagination alone does not: a book can share page numbers with its
   translation and still move a lesson);
3. every `authored` question in the translation sits in a lesson that has a source
   question on the same `sourcePage`.

It exits non-zero on any failure, so it belongs in the same gate line as
`validate_bank.py`, `tsc --noEmit` and `npm test`.

## Lessons must carry at least 10 questions

A bank is not finished while any lesson holds fewer than ten questions. Count with:

```bash
python3 -c "
import json,collections,sys
b=json.load(open(sys.argv[1],encoding='utf-8'))
c=collections.Counter(q['lessonId'] for q in b['questions'])
for l in b['lessons']:
    n=c.get(l['lessonId'],0)
    if n<10: print(l['lessonId'].rsplit('|',1)[-1], n, (l.get('title') or '')[:40])
" src/data/questions/<bank>.json
```
