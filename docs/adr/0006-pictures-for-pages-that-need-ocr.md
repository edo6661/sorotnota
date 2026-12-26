# 6. Pages that need OCR are also sent as a picture

**Status:** accepted

## Context
At first the model received only words. That works for PDF files with their own text. On phone photos of receipts OCR misses or misreads many words, and the model cannot repair what it never sees.

A trial with 24 public photos of real receipts gave the correct total for 9 of them with words only, and for 20 with the photo added.

## Decision
A photo or scanned page is sent to the model together with its OCR words. The picture is made smaller and written anew, so location and other data from the phone are not sent. A page with its own text is still sent as words only.

Values are read from the picture. The words keep their one job: showing where a value is printed ([ADR 2](0002-word-numbers-instead-of-coordinates.md)).

## Consequences
- Many more photos are read correctly.
- A correct value can have no source when OCR misread its words. The app says so, and the person checks it.
- Pictures of uploaded documents reach the AI provider. The upload screen and the landing page say this.
- Such a page costs roughly a thousand more input tokens.
