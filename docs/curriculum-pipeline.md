# Curriculum → questions pipeline

State as of 15 Dec, on branch `feat/curriculum-questions`.

## What runs today

```
node scripts/build-lesson-content.mjs "g|sec-3|psychology|ar" /path/book.pdf --ocr
node scripts/generate-questions.mjs src/data/lessons/g_sec-3_psychology_ar.json
```

1. `build-lesson-content` reads the Ministry index for the book from
   `src/data/ministry/term1-2026-27.ts`, works out the printed-page → PDF-page
   offset by matching lesson titles (it found +5 for the psychology book), and
   writes each lesson's text to `src/data/lessons/<book>.json`.
   `--ocr` renders each page and reads it with tesseract (`ara`), which fixes the
   lam-alef damage pdftotext leaves (`العلاقة` → `العالقة`). It is ~4 s a page.
2. `generate-questions` turns each lesson's own sentences into objective items:
   the sentence with one word removed, that word as the answer. Two formats,
   fill-in-the-blank and multiple choice, both auto-markable, both marked
   `generated: true` with the source page.

## What exists in the app

- `src/lib/questions.ts` — grading, validation, per-lesson selection (tested).
- `src/components/student/LessonQuiz.tsx` — the student quiz.
- `src/components/admin/QuestionsReview.tsx` — admin review, two-tap bulk delete.
- `firestore.rules` — `question_hidden/{id}`: read for signed-in, write for admin.

## What is missing

1. **Wiring.** No screen opens the quiz yet and no admin tab renders the review.
2. **Session → lesson mapping.** `StudySession` carries `titleAr`, `pageFrom`,
   `pageTo`, `chapterTitleAr`, but no lesson id and no book key. To open a quiz
   from a session we need to resolve (student's book, page range) → lesson id.
   The cheapest honest fix: write the lesson metadata (id, title, printed page
   range) into the bank file, then match a session by page overlap.
3. **Scale.** 216 books, 3,556 lessons. Most general and Azhar books are
   image-only scans, so they need the OCR path: ~100 hours of machine time for
   the whole set. The psychology bank (166 questions) is a build target, not
   student-ready, because it was generated before the OCR pass.

## Order of work

1. Wire the quiz to a session (needs item 2 above).
2. Wire the admin review behind the admin role.
3. Re-generate psychology with `--ocr`, spot-check 30 questions by eye.
4. Then the stage order the user asked for: third secondary across systems,
   second secondary, third prep, then the rest.
