# 2. The model names words, not coordinates

**Status:** accepted

## Context
The product promise is that every value can be traced to the document. Language models return convincing but wrong coordinates and confidence scores.

## Decision
The words and their boxes come from the PDF text layer or from Tesseract OCR, before the model is called. Each word has a number. The model receives the numbered words and returns each value with the numbers of its words. Code then checks that those words really contain the value. If they do not, the value is kept but marked as having no source.

The app shows no confidence percentage. It shows facts instead: source found, no source, amounts that do not add up, a date with two readings.

## Consequences
- A highlight is always a real word of the document.
- A wrong value next to a matching word is still possible, so a person approves every document.
- If OCR misses a word, its value cannot be grounded, even when the model reads it from the picture ([ADR 6](0006-pictures-for-pages-that-need-ocr.md)). The accuracy page must report this openly.
