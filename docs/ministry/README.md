# Ministry books — 2026/27, Term 1 (reference data)

Source: the "all stages" table supplied by the project owner (PDF text export; columns: stage, track, subject,
term, unit/lesson, page, verification status, book link).

- `books-2026-27-term1.json` — the 130 official book PDFs (stage, grade, file, direct URL). Reliable
  (extracted by pattern from the file). Basis for the future "sync with the ministry" job.
- `term1-2026-27.parsed-partial.json` — units/lessons/pages parsed from the table. **Partial and not used
  by the app.** The PDF text export scrambles right-to-left rows, so many rows are lost or garbled
  (`occurrences` = rows in the table for that book, `parsedRows` = rows recovered).
  `complete: true` only where every row was recovered.

To ingest the full curriculum reliably, export the original table as **.xlsx or .csv** (not PDF) and a
parser can read each cell directly.
