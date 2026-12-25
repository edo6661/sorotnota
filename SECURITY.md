# Security

SorotNota is a public demo. Do not upload confidential documents to it.

## Report a problem

Please use GitHub's private vulnerability reporting for this repository ("Security" tab, "Report a vulnerability"). Do not open a public issue, and do not test with other people's data or with load.

## What protects the demo

- A guest owns one workspace through an `HttpOnly` cookie. The database stores only a hash of its token. Another workspace's documents, files, and exports answer `404`.
- Changes are accepted only from the app's own origin.
- Uploads are checked by content, size, page count, and pixel count. PDF files are first opened in a separate thread with time and memory limits.
- Text on a document is data. The model returns values and word numbers in a fixed schema, and code checks each text, amount, date, and currency against those words. The model has no tools.
- With the real model switched on, the words of an uploaded document are sent to Google Gemini. The app says so before the upload.
- Limits per workspace, per network address, and per day are claimed in the database before each AI call. Addresses are stored as keyed hashes.
- Pages use a content security policy with a nonce per request.
- Cells in CSV exports cannot start a formula.
- Workspaces, documents, and files are deleted every day at 03:00 WIB.
