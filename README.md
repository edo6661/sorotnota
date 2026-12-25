# SorotNota

An app for turning invoices and receipts into checked, export-ready data.

> Work in progress: the foundation runs, the product features are being built.

## Run it locally

You need Docker with Compose. From an empty checkout:

```bash
cp .env.example .env
docker compose up --build
```

Open <http://localhost:3040>. A one-shot `setup` service creates the database schema, the job queues, and the storage bucket before the app starts. Health check: <http://localhost:3040/api/v1/health>.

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

## License

All rights reserved. See [LICENSE](LICENSE).
