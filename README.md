# Digital Closet

## Project Overview

Digital Closet is the academic project and repository. Its application and website,
Armoire, help people browse, organize and style their wardrobe, inspired by
*Clueless*-style wardrobe tools and fashion catalog interfaces. Existing technical
identifiers, database names and folders retain their current names.

Current features include:

- Wardrobe and closet management
- Adding, editing, and deleting clothing items
- Adding pieces from a photo: the photo pipeline finds each garment and the user reviews the drafts
- Browser-side photo resizing when a piece is added by hand or its image is replaced
- Clothing tags, categories, colors, and filtering
- Manual outfit building and saved looks
- Outfit recommendations and anchored “Style With AI” suggestions
- AI suggestions when a piece is added by hand, and color suggestions from the local ML server

AI and ML predictions are suggestions only. Users can review and change generated tags before saving an item.

## Current Architecture

- **Frontend:** React, Vite, and TypeScript under `frontend/`
- **Backend:** FastAPI service under `backend/`, with email/password JWT authentication, closet items, photo uploads, drafts, signed image links, saved looks and the calendar; PostgreSQL 18 from the pgvector image, a worker, Caddy and an optional garment extraction service in root Docker Compose
- **Closet items and their photos:** PostgreSQL and the server disk, through the backend
- **Saved looks and the calendar:** PostgreSQL, through the backend
- **Image processing:** Photos for the pipeline are uploaded as they are. The browser resizes only the image of a piece added or edited by hand, and does not remove backgrounds; the pipeline cuts the garments out
- **ML inference:** A local Python service provides category and color prediction endpoints
- **Development orchestration:** `scripts/start-ml-backend.mjs` starts the Python service as part of the combined local workflow
- **ML workspace:** `ml/` contains datasets, experiment definitions, model contracts, Python scripts, and the garment extraction service

The Vite development server proxies category and color prediction requests to the local ML server on port `8001`.
The FastAPI backend uses port `8000`, so both can run at the same time. See the
[port table](AGENTS.md#local-ports).

Semester B adds the recommendation system and the AI chat. Importing the data that the
older version kept in the browser waits for Semester B.

The frontend uses the backend for login, sign-up, closet items, photo uploads and draft
review, AI suggestions, saved looks and the calendar. Photo processing runs through a
PostgreSQL jobs table and a separate worker, without Redis or Celery. By default the
worker returns a made-up draft;
`PIPELINE_ADAPTER=ml_server` makes it call the local ML server instead, and
`PIPELINE_ADAPTER=stages` runs the three pipeline stages, which can also run on the VM
([Turning on the photo pipeline](#turning-on-the-photo-pipeline)).
The app runs on the university VM at https://armoire.cis.bgu.ac.il; see
[Deploying to the VM](#deploying-to-the-vm). The ML server is not set up there for now.

## Repository Structure

See the [project map](AGENTS.md#repo-map) for the repository layout,
the [backend folder map](backend/README.md#folder-structure) for backend responsibilities,
and [ml/README.md](ml/README.md) for ML-specific guidance. Frontend components live in
`frontend/src/components/`; storage, image processing and ML clients are in
`frontend/src/lib/`, and taxonomy checks are in `frontend/scripts/`.

## Backend

`backend/` provides accounts, closet items, photo uploads, drafts, signed image
links, saved looks and the calendar. The frontend uses it for login, sign-up, closet
items and their photos, finding pieces in an uploaded photo and reviewing them, saved
looks and the calendar. Looks and calendar days saved
by the older, browser-only version stay in that browser until they can be imported
in Semester B. See [backend/README.md](backend/README.md) for the pinned template
origin and folder map, and [backend/AGENTS.md](backend/AGENTS.md) for backend
architecture and rules.

### Local Docker setup (Windows, macOS and Linux)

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

After filling in the settings below, start the stack from the repository root on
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
frontend container. The worker uses the backend image and processes photo jobs from the
`processing_job` table; by default it returns a made-up draft (`PIPELINE_ADAPTER=fake`).

The database uses `pgvector/pgvector:0.8.7-pg18`, has no published host port, and stores
data in the `postgres_data` named volume mounted at `/var/lib/postgresql` (the PG18
volume location). Backend startup waits for the database health check, applies
migrations and creates the initial admin. Caddy and the worker wait for backend
health. The health endpoint is a liveness check, not continuous database readiness.

Stop the stack with `docker compose down`; this keeps the database volume. Do not
add `--volumes`.

The ML server runs on port 8001, so `npm start` and this stack can run at the same
time. To make the worker use the ML server, set `PIPELINE_ADAPTER=ml_server` in `.env`.

### Environment variables

Real `.env` files and their variants are ignored. `.env.example` contains only sample
values. Do not paste secrets into logs or issue descriptions. The
[backend validation workflow](AGENTS.md#backend-before-you-say-a-task-is-done-or-open-a-pull-request) checks
Compose without printing resolved credentials.

| Variable | Purpose / default |
| --- | --- |
| `SECRET_KEY` | Required random JWT signing secret, at least 32 characters |
| `FIRST_SUPERUSER` | Required initial administrator email |
| `FIRST_SUPERUSER_PASSWORD` | Required initial admin password, 8-128 characters |
| `POSTGRES_PASSWORD` | Required database password |
| `POSTGRES_USER` | Database login, defaults to `digital_closet` |
| `POSTGRES_DB` | Database name, defaults to `digital_closet` |
| `PROJECT_NAME` | API title, defaults to `Digital Closet` |
| `PIPELINE_ADAPTER` | Photo analysis: `fake` (made-up drafts, the default), `ml_server` (needs `npm run dev:ml`) or `stages` (the three stages below) |
| `PHOTO_UPLOAD_EMAILS` | Accounts that may upload photos to the pipeline, with commas between them; empty (the default) means everyone |
| `SEGMENTATION_STAGE`, `SEGMENTATION_URL` | `fake` (default) or `service`, and the address of the garment extraction service, defaults to `http://host.docker.internal:8002` |
| `CATALOG_STAGE`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` | `fake` (default) or `openrouter`, which needs the key and costs about $0.04 a garment; the model defaults to `bytedance-seed/seedream-5-5` |
| `ATTRIBUTES_STAGE`, `OLLAMA_URL`, `OLLAMA_MODEL` | `fake` (default) or `ollama`, which needs the server's address and also turns on the AI suggestions; the model defaults to `muse-glimmer-1.5:latest` |
| `OLLAMA_VERIFY_TLS`, `OLLAMA_TIMEOUT_SECONDS` | `false` only for a self-signed certificate, defaults to `true`; seconds to wait for each answer, defaults to `90` |
| `ROBOFLOW_API_KEY`, `COMPOSE_PROFILES` | Key for the garment extraction service's hosted mode; `COMPOSE_PROFILES=garments` runs that service in Docker |
| `ML_SERVER_URL` | ML server address for `PIPELINE_ADAPTER=ml_server`, defaults to `http://host.docker.internal:8001` |
| `FRONTEND_HOST` | Allowed CORS origin, defaults to `http://localhost:5173` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Positive token lifetime, defaults to `11520` |
| `POSTGRES_SERVER`, `POSTGRES_PORT` | Compose fixes these to `db` and `5432`; used by direct Python runs too |
| `DATABASE_URL` | Optional PostgreSQL URL for direct Python/Alembic runs; overrides separate database fields. Compose deliberately ignores it |
| `TEST_DATABASE_URL` | Required only for tests; points to a disposable PostgreSQL database ending in `_test` |

Use a password manager or `python -c "import secrets; print(secrets.token_urlsafe(32))"`
to generate each secret separately. Use single quotes around secret values in `.env`
if they contain `$` to prevent interpolation. Compose supplies database fields
separately, so the application constructs and escapes its connection URL. For a
manually supplied `DATABASE_URL`, URL-encode special characters in credentials.
Changing `.env` does not rotate an existing database password or existing admin
password; these values bootstrap a fresh installation.

### Authentication and user routes

All routes below are under `/api/v1`:

- `POST /users/signup`: public registration (always a regular user).
- `POST /login/access-token`: form-encoded `username` (email) and `password`; returns a bearer JWT.
- `POST /login/test-token` and `GET /users/me`: authenticate the current user.
- `PATCH /users/me`, `PATCH /users/me/password`, `DELETE /users/me`: manage the current account; password changes require the current password.
- `GET /users/`, `POST /users/`, `PATCH /users/{user_id}`, `DELETE /users/{user_id}`: administrator-only user management.
- `GET /users/{user_id}`: own account or administrator access.

Email sending, password recovery/reset links, the template's private test endpoint,
and the template's example item routes are removed. The closet, photo upload, draft,
image, saved look and calendar routes are listed in [docs/api-contract.md](docs/api-contract.md). No email verification or refresh-token flow is
implemented. The inherited JWT lifetime remains configurable.

### Backend checks and disposable test database

The backend pre-PR checklist, including the disposable test database setup, is in
[AGENTS.md](AGENTS.md#backend-before-you-say-a-task-is-done-or-open-a-pull-request).
Backend rules and database safety notes are in [backend/AGENTS.md](backend/AGENTS.md).
Use a separate disposable PostgreSQL test database; never run tests against
development data, even if its name ends in `_test`.

## Prerequisites

Choose the tools for the part you are running:

- Node.js 24 (pinned in `frontend/.nvmrc`; with nvm, run `nvm use` inside `frontend/`)
- npm
- Python 3.12 for the local ML service, in the root `.venv-type-v2/` environment
- Python 3.14 and uv for host-side backend development, in `backend/.venv/`
- Docker with Compose for the backend stack; its image includes Python 3.14
- Git

## Frontend Setup

Clone the repository and install the JavaScript dependencies:

```bash
git clone <repository-url>
cd <repository-folder>/frontend
npm ci
```

Turn on the automatic install, once per clone:

```bash
git config core.hooksPath .githooks
```

From then on, when a `git pull` changes the frontend's packages, Git runs `npm ci` for you.

Start the frontend by itself:

```bash
npm run dev
```

This opens the Vite frontend on port `5173`. The local color suggestions will not work unless the ML server is also running.

## Frontend and ML Setup (Python 3.12)

The combined frontend/ML command expects `.venv-type-v2` at the repository root.
This is separate from the backend environment in `backend/.venv/`; do not share their
dependencies. In the following commands, `python` must resolve to Python 3.12.

Create and prepare it in Windows PowerShell:

```powershell
python -m venv .venv-type-v2
.\.venv-type-v2\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r ml\requirements.txt
```

> `ml/requirements.txt` lists the packages the category/color server imports, but does not pin their versions.

After installing the ML environment and obtaining the required model artifacts,
start the frontend and local ML service with:

```bash
npm start
```

`npm start` launches both processes with separate `FRONTEND` and `ML` log
prefixes. No second terminal or manual environment activation is required after
the environment has been created.

## Local ML Artifacts

Trained model binaries are intentionally excluded from normal Git history. The current local runtime requires:

```text
ml/models/category_model.keras
ml/models/color/rgb13_v2/color_rgb13_knn_v2.joblib
```

Teammates must obtain these files from the project owner or shared project storage and place them at the exact paths above. No public download URL is currently defined.

The small model contracts—such as class names and calibrated thresholds—are tracked in Git, but they do not replace the trained binary artifacts.

Without the model binaries, the frontend can still run, but the local ML backend and prediction endpoints cannot start successfully.

## Local Dataset Artifacts

Large image collections are intentionally local-only:

- Raw category/type training images under `ml/dataset/raw/images/`
- Personal wardrobe and test/holdout images under `ml/dataset/test/images/`
- Reproducible processed image folders

Canonical workbooks, frozen split definitions, ground-truth files, and small metadata contracts are tracked in Git.

For ML work, workbook and ground-truth labels are authoritative. Physical folder placement is an organization and validation aid, but it must not be treated as a replacement for the canonical labels.

Do not use final holdout or external evaluation sets for tuning unless the experiment documentation explicitly allows it.

## Development Commands

- [Root AGENTS.md](AGENTS.md): shared rules, frontend commands and both pre-PR checklists.
- [backend/AGENTS.md](backend/AGENTS.md): canonical backend commands and safety rules.
- [backend/README.md](backend/README.md): template origin, folder responsibilities and migrations.
- [ml/README.md](ml/README.md) and [ml/ARTIFACTS.md](ml/ARTIFACTS.md): ML workflow and artifact handoff.

Before declaring work done or opening a pull request, follow the relevant checklist
in the root instructions. For automatic formatting, enable Prettier's format-on-save
in your editor.

## Current ML Status

- The broad category model is served by the local ML server. Only the backend's `PIPELINE_ADAPTER=ml_server` uses it.
- The canonical RGB13 color mapper is served by the local ML server.
- Adding a piece by hand and replacing a piece's image request color suggestions from the ML server. The other AI suggestions come from the vision model, through the backend.
- Additional category and type model experiments are archived under `ml/archive/` and are not in use.
- `ml/experiments/` contains development sets, frozen evaluation definitions, holdouts, and generated experiment outputs.
- Experiment names such as `v2`, `current`, and `final` include historical context. Check the ML server's model paths and experiment ground truth before assuming that a model or output is current.

## Important Local-Only Files

The following should not be committed through normal Git workflows:

- `.env`
- `.venv-type-v2/`
- `node_modules/`
- `dist/`
- Large trained model binaries such as `.keras` and `.joblib`
- Raw training images
- Personal wardrobe test and holdout images
- Generated caches, debug panels, predictions, and reproducible build output

Before committing, review `git status` and verify that canonical workbooks or manually curated ground truth were not changed unintentionally.

## Deploying to the VM

The app runs on the university VM at https://armoire.cis.bgu.ac.il. Only port 443 is
open to the internet; logging in to the VM needs the BGU VPN. The repository is public,
so the VM's address and user name are not written here; ask Itay or Raz for them.

- `docker-compose.prod.yml` adds production settings on top of `docker-compose.yml`:
  Caddy is built from `frontend/Dockerfile`, so it also serves the website, and it
  listens on port 443 with `Caddyfile.prod`.
- Caddy gets and renews the HTTPS certificate itself, through the TLS-ALPN challenge on
  port 443. The certificate is kept in the `caddy_data` volume.
- The VM's settings and secrets are in `~/armoire/.env` on the VM. They are made on the
  VM and never committed. A new required setting in `.env.example` must be added there
  too before deploying.
- Every merge to `main` deploys by itself. Every minute the VM runs
  `scripts/auto-deploy.sh` from its own clone, `~/armoire/digital-closet`. When `main` has
  a new commit, it runs `scripts/deploy.sh`, which rebuilds the images and restarts what
  changed; the database and photos stay in their volumes. A failed deploy is tried again
  after 15 minutes, or as soon as there is a newer commit.
- https://armoire.cis.bgu.ac.il/version.txt shows the commit that is live. If it isn't
  your merge after a few minutes, the reason is in `~/armoire/deploy.log` on the VM.
  GitHub Actions can't check this: its computers can't reach the site.
- To deploy without a new commit, for example after changing `~/armoire/.env`, run
  `bash ~/armoire/digital-closet/scripts/auto-deploy.sh now` on the VM.
- **Never connect a self-hosted GitHub runner to this repository.** It is public, so a
  stranger's pull request could run commands on the VM. The VM only reads from GitHub.
- The photo pipeline is off (made-up drafts) until `~/armoire/.env` turns it on; see
  [Turning on the photo pipeline](#turning-on-the-photo-pipeline).
- To try the deployed app over the VPN without the public name, open an SSH tunnel with
  `ssh -L 8443:127.0.0.1:8080 USER@VM_ADDRESS` and go to http://localhost:8443.

The VM's setup for deploys, done once:

```bash
git clone https://github.com/raz439/digital-closet ~/armoire/digital-closet
bash ~/armoire/digital-closet/scripts/auto-deploy.sh now
```

Then this line, added with `crontab -e`:

```bash
* * * * * bash $HOME/armoire/digital-closet/scripts/auto-deploy.sh >> $HOME/armoire/deploy.log 2>&1
```

### Turning on the photo pipeline

The VM has no GPU, so the `garments` container runs the
[garment extraction service](ml/garment_extraction/README.md#hosted-mode) in its hosted
mode. Add these lines to `~/armoire/.env` on the VM, replacing any that are already there,
and [deploy again](#deploying-to-the-vm) with `auto-deploy.sh now`:

```sh
COMPOSE_PROFILES=garments
PIPELINE_ADAPTER=stages
PHOTO_UPLOAD_EMAILS=the-team's-emails-with-commas-between-them
SEGMENTATION_STAGE=service
SEGMENTATION_URL=http://garments:8002
ROBOFLOW_API_KEY=the-roboflow-key
CATALOG_STAGE=openrouter
OPENROUTER_API_KEY=the-openrouter-key
ATTRIBUTES_STAGE=ollama
OLLAMA_URL=the-faculty-server-address
OLLAMA_VERIFY_TLS=false
```

- `PHOTO_UPLOAD_EMAILS` keeps the pipeline to these accounts. Without it, anyone who signs
  up can spend the credit. Emails are not verified, so list only ones that already have an
  account.
- **Privacy:** the whole photo, including the face, goes to Roboflow and to the faculty
  Ollama server. Read the hosted mode's privacy note first.
- Each garment costs about $0.04 on OpenRouter. With `CATALOG_STAGE=fake` the drafts show
  the cut-outs instead, for free.
- A missing key stops the deploy with an unhealthy container. To turn everything off
  again, set `COMPOSE_PROFILES=` and `PIPELINE_ADAPTER=fake`, and run `auto-deploy.sh now`.
- To see what happened to a photo, run `docker logs --tail 50 digital-closet-worker-1` or
  `docker logs --tail 50 digital-closet-garments-1` on the VM.

### Backups

`scripts/backup.sh` runs on the VM every night at 03:00 (Israel time) from the
VM user's crontab. Each night gets a folder in `~/armoire/backups`, named by date,
with a full copy of the database (`database.dump`) and a snapshot of the photos
(`photos/`). Photos never change once saved, so a photo already in the previous
night's snapshot is hard-linked rather than copied, and the photos take about one
copy's worth of disk however many nights are kept. The newest 2 nights are kept.
The backups are on the VM's own disk, so they protect against mistakes and bad
updates, not against losing the VM. The log is `~/armoire/backup.log`.

The crontab line, added once with `crontab -e`:

```bash
0 3 * * * bash $HOME/armoire/digital-closet/scripts/backup.sh >> $HOME/armoire/backup.log 2>&1
```

To restore a night, replace `NIGHT` with its folder name. This replaces the live
data, so stop the site first with `docker stop digital-closet-caddy-1`, and run
`auto-deploy.sh now` afterwards to start it again.

```bash
docker exec -i digital-closet-db-1 sh -c 'pg_restore --username="$POSTGRES_USER" --dbname="$POSTGRES_DB" --clean --if-exists --no-owner' < ~/armoire/backups/NIGHT/database.dump
```

```bash
docker run --rm --entrypoint sh -v digital-closet_media_data:/data/media -v ~/armoire/backups/NIGHT/photos:/from:ro digital-closet-backend:local -c 'cp -a /from/. /data/media/'
```

## Team Workflow

1. Pull the latest changes before starting work.
2. Create a focused feature or fix branch.
3. Keep commits small and limited to one logical change when possible.
4. Do not commit generated datasets, model binaries, virtual environments, or build output.
5. Do not overwrite canonical ML workbooks, frozen splits, or ground truth without coordinating with the team.
6. Treat holdout and external evaluation sets as frozen unless a task explicitly says otherwise.
7. Record experiment methods and conclusions, but avoid committing every generated prediction table, cache, or debug image.
8. Run the relevant typecheck, build, lint, or ML verification before requesting review.

## Known Onboarding Gaps

- The Python requirements file does not pin versions.
- Distribution of local model binaries is being formalized.
- Some historical ML names still use `v2`, `current`, `final`, or experiment-specific naming even when parts of those files support the current pipeline.
- Raw and held-out image datasets require a separate authorized handoff because they are not stored in normal Git.

## First-Time Frontend and ML Checklist

For the backend, use the separate Docker setup and backend checks above.

- [ ] Clone the repository.
- [ ] Run `npm ci` inside `frontend/`.
- [ ] Run `git config core.hooksPath .githooks`, so later pulls install new packages by themselves.
- [ ] Create `.venv-type-v2` with Python 3.12.
- [ ] Install `ml/requirements.txt`.
- [ ] Obtain the required category and RGB13 color model binaries.
- [ ] Place the model binaries at their documented paths.
- [ ] Run `npm start`.
- [ ] Confirm the frontend opens on port `5173`.
- [ ] Confirm the ML server starts on port `8001`.
- [ ] Verify that a `/api/color-prediction` request reaches the ML server when you add a piece by hand.
