# SorotNota

SorotNota reads an invoice or receipt, points each value back to the words on the document, and flags what does not add up. You check it, correct it, and export it.

![The review screen: the total on a receipt is highlighted next to its field, with a warning that the parts do not add up](docs/screenshots/review.webp)

**Status:** the app is complete and runs locally. It is not deployed yet. The accuracy numbers and the stored results of the samples come from the real model, `gemini-3.5-flash-lite`.

## What it does

- **Source for every value.** Select a field and its words are marked on the document. A value without matching words says so.
- **Checks in code, not by the model.** Totals, line sums, missing fields, duplicates, and dates that can be read two ways.
- **Review with the keyboard.** Jump between flags, correct, approve. With the mouse, a click on a printed word fills the chosen field. Corrections save by themselves and never overwrite another tab silently.
- **CSV and JSON export** of approved documents.
- **Samples without a daily quota.** Six fictional documents open without an AI call.
- English and Indonesian, light and dark.

![Inbox with documents, flags, and status](docs/screenshots/inbox.webp)

## A two-minute tour

1. Choose **Try a sample document** on the start page. A receipt opens with one flag: its parts add up to `Rp 499.500`, but it says `Rp 599.500`.
2. The Total field has the focus and its words are marked on the receipt. Press `Tab` or select another field and the mark moves.
3. Type `499500` as the total. The warning disappears and the first reading stays next to the field.
4. Press `Ctrl+Enter` to approve, then export the CSV.
5. Open **Unclear date** from the start page: `03/04/2026` can be read two ways, so the app asks instead of guessing.

## How it works

```mermaid
flowchart LR
  B[Browser] -->|upload| W[Web app<br/>Next.js]
  W -->|document, quota, job<br/>in one transaction| P[(PostgreSQL)]
  W -->|file| S[(S3 storage)]
  P -->|job| K[Worker]
  S --> K
  K -->|words and boxes| O[PDF text layer<br/>or Tesseract OCR]
  K -->|numbered words,<br/>pictures of OCR pages| G[Gemini]
  G -->|values and word numbers| K
  K -->|checked values| P
```

The model never returns coordinates or a confidence score. It names word numbers, and code checks that those words contain the value. A photo or scan is also sent as a picture, because OCR misreads many phone photos; a PDF page with a usable text layer is not. The main decisions are written down in [docs/adr](docs/adr).

| Part | Built with |
| :--- | :--- |
| Web | Next.js 16, React 19, TypeScript, Tailwind CSS 4, TanStack Query, next-intl |
| Data and queue | PostgreSQL 18, Drizzle, pg-boss |
| Reading | pdf.js, Tesseract.js, Gemini behind a provider interface |
| Files | Any S3 service: Cloudflare R2 in production, SeaweedFS locally |

## Run it locally

You need Docker with Compose. From an empty checkout:

```bash
cp .env.example .env
docker compose up --build
```

Open <http://localhost:3040>. A one-shot `setup` service creates the database schema, the job queues, the storage bucket, and the samples before the app starts. Health check: <http://localhost:3040/api/v1/health>.

Without an API key the app uses `AI_PROVIDER=mock`. That provider follows simple label rules and is not AI, so its results on your own documents are rough. For the real model set `AI_PROVIDER=gemini` and `GEMINI_API_KEY` in `.env`.

If a port is taken, change `WEB_PORT`, `DB_PORT`, or `STORAGE_PORT` in `.env`, together with the addresses that use them.

## Develop

Node 26 is required.

```bash
npm ci
docker compose up -d --wait postgres storage
npm run db:migrate
npm run dev          # web, on port 3040
npm run dev:worker   # in a second terminal
```

| Command | What it does |
| :--- | :--- |
| `npm run lint`, `npm run typecheck` | Static checks |
| `npm run i18n:check` | Missing or different translations and hardcoded text |
| `npm test` | Unit and integration tests; needs the database and storage from above |
| `npm run build` | Production build of web and worker |
| `npm run check:queue` | Sends one job through the queue and waits for the running worker |
| `npm run demo:reset` | Runs the daily cleanup now; `-- --all` deletes every workspace |
| `npm run samples:render`, `npm run samples:extract` | Rebuild the sample files and their stored results |
| `npm run eval:render`, `npm run eval` | Rebuild the 44 test documents, or measure the model on them |

## Tests

The tests cover what must not go wrong: money and number parsing, matching values to words, quotas and approvals under parallel requests, late and repeated jobs, access by another workspace, and safe CSV cells. Integration tests run against a real PostgreSQL and S3 storage. No test calls a live AI service.

## Accuracy

`npm run eval` runs the real model over 44 synthetic documents with known answers and writes `evaluation/results.json`, which the `/accuracy` page shows, failures included. The mock provider can only write a private report.

In the run of 26 December 2026, 42 of the 44 documents needed no correction and every total was right. These documents are drawn, so they are cleaner than daily life.

As a second check, 36 photos of real Indonesian receipts from the public [CORD v2](https://huggingface.co/datasets/naver-clova-ix/cord-v2) dataset (CC BY 4.0) were read with the same code. The total was right on 34 of the 35 photos whose answer key has one; one photo could not be read at all. On 25 of the 35 photos that were read, the total could also be marked on the photo. The rules for the model were improved while looking at these photos, so new photos may do worse. The photos are not in this repository.

## Deploy

[compose.prod.yaml](compose.prod.yaml) runs PostgreSQL, the web app, and the worker behind a reverse proxy; settings come from `.env.prod` (see [.env.prod.example](.env.prod.example)). [scripts/deploy.sh](scripts/deploy.sh) pulls one image version, runs the migrations, restarts, and checks what is running. If the new version does not become healthy, it stops with an error and names the previous version to deploy again.

The deploy workflow does nothing until these exist:

| Where | What |
| :--- | :--- |
| Server | A folder with `.env.prod`, a private bucket, and access to the images: `docker login ghcr.io` with a read-only token, or public packages |
| Repository secrets | `DEPLOY_HOST`, `DEPLOY_PORT`, `DEPLOY_USER`, `DEPLOY_PATH`, `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS` (a port other than 22 is written as `[host]:port`) |
| Repository variables | `PUBLIC_URL`, and `DEPLOY_ENABLED` set to `true` last |

## Limits

- Files up to 10 MB and 5 pages; PDF, JPG, and PNG; IDR and USD.
- On a phone photo a value can be right although its words cannot be marked, because OCR misread them. The app says so.
- A photo on which OCR finds no word at all is refused.
- One worker reads one document at a time.
- No accounts: a workspace lives in one browser and is deleted daily at 03:00 WIB.

## Security

See [SECURITY.md](SECURITY.md). Every company, person, and document in this repository is fictional.

## License

All rights reserved. See [LICENSE](LICENSE).
