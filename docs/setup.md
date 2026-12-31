# Setup on your computer

How to run Armoire on Windows, macOS or Linux. You need the backend and the frontend.

To check your changes before a pull request, follow the checklists in
[AGENTS.md](../AGENTS.md).

## Prerequisites

Choose the tools for the part you are running:

- Node.js 24 (pinned in `frontend/.nvmrc`; with nvm, run `nvm install` inside `frontend/`)
- npm
- Python 3.14 and uv for host-side backend development, in `backend/.venv/`
- Docker with Compose for the backend stack; its image includes Python 3.14
- Git

Clone the repository first:

```bash
git clone https://github.com/raz439/digital-closet
cd digital-closet
```

## Backend

Use Docker Desktop on Windows/macOS (Linux containers on Windows), or Docker Engine
with Compose on Linux. Run the following commands from the repository root. Python
3.14 is included in the backend image; local Python is not required for Docker setup.

If a root `.env` exists, **do not copy `.env.example` over it.** Merge only the
settings that are missing, preserving existing entries.
Replace the example password/secret placeholders; the backend rejects placeholders.
For a new clone only, create `.env` from the example if no `.env` exists.

Windows PowerShell:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
```

macOS/Linux terminal:

```sh
[ -f .env ] || cp .env.example .env
nano .env
```

After filling in the [settings below](#environment-variables), start the stack from the repository root on
either platform:

```sh
docker compose up --build -d --wait --wait-timeout 120
docker compose ps
docker compose logs --tail=20 worker
```

Check the backend directly and through Caddy. Both return `{"status":"ok"}`.
In PowerShell use `Invoke-RestMethod`, on macOS/Linux use `curl --fail`:

```sh
curl --fail http://localhost:8000/api/health
curl --fail http://localhost:8080/api/health
```

API documentation is at http://localhost:8000/docs. Caddy listens on localhost:8080 and forwards `/api` and
`/api/*` unchanged to the backend; other paths return 404. This local stack has no
frontend container. The workers use the backend image and process photo jobs from the
`processing_job` table, one photo each; by default they return a made-up draft
(`PIPELINE_ADAPTER=fake`).

The database uses `pgvector/pgvector:0.8.7-pg18`, has no published host port, and stores
data in the `postgres_data` named volume mounted at `/var/lib/postgresql` (the PG18
volume location). Backend startup waits for the database health check, applies
migrations and creates the initial admin. Caddy and the worker wait for backend
health. The health endpoint is a liveness check, not continuous database readiness.

Stop the stack with `docker compose down`; this keeps the database volume. Do not
add `--volumes`.

## Environment variables

Git ignores real `.env` files, and `.env.example` contains only sample values. Never
paste secrets into logs or issue descriptions.

| Variable | Purpose / default |
| --- | --- |
| `SECRET_KEY` | Required random JWT signing secret, at least 32 characters |
| `FIRST_SUPERUSER` | Required initial administrator email |
| `FIRST_SUPERUSER_PASSWORD` | Required initial admin password, 8-128 characters |
| `POSTGRES_PASSWORD` | Required database password |
| `POSTGRES_USER` | Database login, defaults to `digital_closet` |
| `POSTGRES_DB` | Database name, defaults to `digital_closet` |
| `PROJECT_NAME` | API title, defaults to `Digital Closet` |
| `PIPELINE_ADAPTER` | Photo analysis: `fake` (made-up drafts, the default) or `stages` (the three stages below) |
| `WORKER_COUNT` | How many photos are processed at the same time, defaults to `3` |
| `PHOTO_UPLOAD_EMAILS` | Accounts that may upload photos to the pipeline, with commas between them; empty (the default) means everyone |
| `SEGMENTATION_STAGE`, `SEGMENTATION_URL` | `fake` (default) or `service`, and the address of the garment extraction service, defaults to `http://host.docker.internal:8002` |
| `CATALOG_STAGE`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` | `fake` (default) or `openrouter`, which needs the key and costs about $0.04 a garment; the model defaults to `bytedance-seed/seedream-5-5` |
| `ATTRIBUTES_STAGE`, `OLLAMA_URL`, `OLLAMA_MODEL` | `fake` (default) or `ollama`, which needs the server's address and also turns on the AI suggestions; the model defaults to `muse-glimmer-1.5:latest` |
| `OLLAMA_VERIFY_TLS`, `OLLAMA_TIMEOUT_SECONDS` | `false` only for a self-signed certificate, defaults to `true`; seconds to wait for each answer, defaults to `90` |
| `ROBOFLOW_API_KEY`, `COMPOSE_PROFILES` | Key for the garment extraction service's hosted mode; `COMPOSE_PROFILES=garments` runs that service in Docker |
| `FRONTEND_HOST` | Allowed CORS origin, defaults to `http://localhost:5173` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Positive token lifetime, defaults to `11520` |
| `POSTGRES_SERVER`, `POSTGRES_PORT` | Compose fixes these to `db` and `5432`; used by direct Python runs too |
| `DATABASE_URL` | Optional PostgreSQL URL for direct Python/Alembic runs; overrides separate database fields. Compose deliberately ignores it |
| `TEST_DATABASE_URL` | Required only for tests; points to a disposable PostgreSQL database ending in `_test` |

Use a password manager or `python -c "import secrets; print(secrets.token_urlsafe(32))"`
to generate each secret separately (on macOS and Linux the command is `python3`). Use
single quotes around secret values in `.env` if they contain `$` to prevent
interpolation. Compose supplies database fields separately, so the application
constructs and escapes its connection URL. For a manually supplied `DATABASE_URL`,
URL-encode special characters in credentials. Changing `.env` does not rotate an
existing database password or existing admin password; these values bootstrap a fresh
installation.

## Frontend

From `frontend/`, install the JavaScript dependencies:

```bash
npm ci
```

Turn on the automatic install, once per clone:

```bash
git config core.hooksPath .githooks
```

From then on, when a `git pull` changes the frontend's packages, Git runs `npm ci` for you.

Start the frontend:

```bash
npm run dev
```

This opens the Vite frontend on port `5173`. Logging in and the closet need the
backend above.
