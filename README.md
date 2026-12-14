# Digital Closet

## Project Overview

Digital Closet is the academic project and repository. Its application and website,
Armoire, help people browse, organize and style their wardrobe, inspired by
*Clueless*-style wardrobe tools and fashion catalog interfaces. Existing technical
identifiers, database names and folders retain their current names.

Current features include:

- Wardrobe and closet management
- Adding, editing, and deleting clothing items
- Browser-side image processing and background removal
- Clothing tags, categories, colors, and filtering
- Manual outfit building and saved looks
- Outfit recommendations and anchored “Style With AI” suggestions
- Local ML-backed category and color suggestions during item upload

ML predictions are suggestions only. Users can review and change generated tags before saving an item.

## Current Architecture

- **Frontend:** React, Vite, and TypeScript under `frontend/`
- **BE-1 skeleton:** Independent FastAPI service under `backend/`, with email/password JWT authentication, PostgreSQL 18 from the pgvector image, a worker and Caddy in root Docker Compose
- **Item and outfit metadata:** Browser `localStorage`
- **Wardrobe images:** Browser IndexedDB
- **Image processing:** Runs primarily in the browser, including compression, cutout processing, and background removal
- **ML inference:** A local Python service provides category and color prediction endpoints
- **Development orchestration:** `scripts/start-ml-backend.mjs` starts the Python service as part of the combined local workflow
- **ML workspace:** `ml/` contains datasets, experiment definitions, model contracts, and Python scripts

The Vite development server proxies category and color prediction requests to the local Python backend on port `8000`.

The BE-1 backend is not yet connected to the frontend or ML pipeline. The agreed
job architecture is a PostgreSQL jobs table and a separate worker, without Redis
or Celery. The current worker only logs; the jobs table and execution are future work.
Deployment to the university VM is planned, with Supabase only as a fallback if
the VM is unavailable. Neither deployment nor the fallback is implemented here.

## Repository Structure

```text
.
├── frontend/             React app: package.json, Vite and TypeScript configs
│   ├── src/components/   UI components, modals, closet, looks, and recommendations
│   ├── src/lib/          Storage, image processing, recommendations, weather, and ML clients
│   └── scripts/          Taxonomy verification scripts and their baselines
├── backend/             FastAPI backend; Python 3.14 and its own uv environment
│   ├── app/             API routes, schemas/models, authentication, migrations and worker
│   ├── tests/           Backend API, database and startup tests
│   ├── scripts/         Startup, quality checks and test wrappers
│   ├── pyproject.toml   Backend dependencies and tool configuration
│   ├── uv.lock          Reproducible backend dependency versions
│   └── Dockerfile       Backend and worker image
├── scripts/              Cross-stack local development scripts (ML backend launcher)
├── docker-compose.yml   Local database, backend, worker and Caddy services
├── Caddyfile            API reverse proxy configuration
└── ml/
    ├── dataset/          Canonical labels, dataset metadata, and local image locations
    ├── experiments/      Frozen evaluation sets and experiment artifacts
    ├── models/           Model contracts and local trained model locations
    └── scripts/          ML preparation, training, evaluation, and inference code
```

Additional ML-specific guidance is available in [`ml/README.md`](ml/README.md).

## BE-1 Backend Skeleton

`backend/` is a separate FastAPI service adapted from the official full-stack FastAPI
template at commit `a79cf1c`; its original [LICENSE](backend/LICENSE) is unchanged.
It provides user registration, JWT login and user management. It does not yet connect
the wardrobe frontend or ML service to PostgreSQL. Browser data stays where it is.

### Local Docker setup (Windows, macOS and Linux)

Use Docker Desktop on Windows/macOS (Linux containers on Windows), or Docker Engine
with Compose on Linux. Run the following commands from the repository root. Python
3.14 is included in the backend image; local Python is not required for Docker setup.

If a root `.env` exists, **do not copy `.env.example` over it.** Merge only the BE-1
settings that are missing, preserving existing entries.
Replace the example password/secret placeholders; the backend rejects placeholders.
For a new clone only, create `.env` from the example if no `.env` exists.

Windows PowerShell:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
# After filling in the settings below:
docker compose config --quiet
docker compose up --build -d --wait --wait-timeout 120
docker compose ps
Invoke-RestMethod http://localhost:8000/api/health
Invoke-RestMethod http://localhost:8080/api/health
docker compose logs --tail=20 worker
```

macOS/Linux terminal:

```sh
[ -f .env ] || cp .env.example .env
nano .env
# After filling in the settings below:
docker compose config --quiet
docker compose up --build -d --wait --wait-timeout 120
docker compose ps
curl --fail http://localhost:8000/api/health
curl --fail http://localhost:8080/api/health
docker compose logs --tail=20 worker
```

Both health requests return `{"status":"ok"}`. API documentation is at
http://localhost:8000/docs. Caddy listens on localhost:8080 and forwards `/api` and
`/api/*` unchanged to the backend; other paths return 404. There is no frontend
container. The worker uses the backend image and logs `waiting for jobs` every five
seconds. It has no queue, database access or processing logic yet.

The database uses `pgvector/pgvector:0.8.7-pg18`, has no published host port, and stores
data in the `postgres_data` named volume mounted at `/var/lib/postgresql` (the PG18
volume location). Backend startup waits for the database health check, applies
migrations and creates the initial admin. Caddy and the worker wait for backend
health. The health endpoint is a liveness check, not continuous database readiness.

Stop the stack with `docker compose down`; this keeps the database volume. Do not
add `--volumes` unless you explicitly intend to delete database data.

**Port conflict:** the existing ML server also uses port 8000. Stop that server
before starting BE-1. To run the frontend alongside BE-1, run the existing
`npm run dev` from `frontend/`. Do not run the combined `npm start` at the same time.
BE-1 does not provide ML prediction routes. Existing frontend commands are unchanged;
simultaneous ML/backend routing is a later team decision.

### Environment variables

Real `.env` files and their variants are ignored. `.env.example` contains only sample
values. Do not paste secrets into logs or issue descriptions; `docker compose config
--quiet` validates configuration without printing resolved credentials.

| Variable | Purpose / default |
| --- | --- |
| `SECRET_KEY` | Required random JWT signing secret, at least 32 characters |
| `FIRST_SUPERUSER` | Required initial administrator email |
| `FIRST_SUPERUSER_PASSWORD` | Required initial admin password, 8-128 characters |
| `POSTGRES_PASSWORD` | Required database password |
| `POSTGRES_USER` | Database login, defaults to `digital_closet` |
| `POSTGRES_DB` | Database name, defaults to `digital_closet` |
| `PROJECT_NAME` | API title, defaults to `Digital Closet` |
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
and example item routes are removed. No email verification or refresh-token flow is
implemented. The inherited JWT lifetime remains configurable.

### Backend checks and disposable test database

From the repository root, build the current image and start the database. Create a
separate disposable test database before running pytest. These commands work in
PowerShell and macOS/Linux shells:

```sh
docker compose build backend worker
docker compose up -d --wait db
echo "SELECT 'CREATE DATABASE digital_closet_test' WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'digital_closet_test') \gexec" | docker compose exec -T db sh -c 'psql -X -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1'
docker compose run --rm backend bash scripts/tests-start.sh
docker compose run --rm backend bash scripts/lint.sh
# After tests pass, validate startup against the development database:
docker compose up --build -d --wait --wait-timeout 120
docker compose exec backend alembic current
docker compose exec backend alembic check
```

The creation command checks PostgreSQL's database catalog and creates
`digital_closet_test` only when absent. It leaves existing databases unchanged and
stops on database errors. Reuse `digital_closet_test` only as a disposable test
database; it must be separate from development, even if the development database
name ends in `_test`.

The test wrapper supplies `TEST_DATABASE_URL` for `digital_closet_test` unless
already set in the container, without printing credentials. Before database setup,
the fixtures require the `_test` suffix and compare effective development and test
targets, ignoring differences in credentials and URL formatting. Unsafe or
ambiguous targets are rejected. Tests apply migrations and delete test users.
Do not point them at development data.

Compose copies source into the image; rebuild before checking changes. The
separate test container uses the rebuilt code before the updated development
backend starts. Windows host pytest skips the Bash startup tests, so use Docker
for the complete suite. Shell scripts must use LF line endings; Docker builds and
the regression tests run the existing line-ending checks.

After startup, check both health URLs and worker logs using the setup commands
above. Confirm migrations finish before user initialization and the backend is
not restarting. Try the changed routes in Swagger, including authentication and
access denial where applicable. Report unavailable checks as "Not run".

For host-side Python development/checks, `backend/.python-version` pins Python 3.14.
Run `uv sync --locked` from `backend/`. Do not reuse the ML virtual environment.
See [backend/README.md](backend/README.md)
for direct check commands. PostgreSQL remains private to Compose; run DB-dependent
commands in the backend container unless you have a separate local test database.

## Prerequisites

Choose the tools for the part you are running:

- Node.js 24 (pinned in `frontend/.nvmrc`; with nvm, run `nvm use` inside `frontend/`)
- npm
- Python 3.12 for the local ML service, in the root `.venv-type-v2/` environment
- Python 3.14 and uv for host-side BE-1 development, in `backend/.venv/`
- Docker with Compose for the BE-1 stack; its image includes Python 3.14
- Git

## Frontend Setup

Clone the repository and install the JavaScript dependencies:

```bash
git clone <repository-url>
cd <repository-folder>/frontend
npm ci
```

Start the frontend by itself:

```bash
npm run dev
```

This opens the Vite frontend on port `5173`. Local ML suggestions will not work unless the Python backend is also running.

## Frontend and ML Setup (Python 3.12)

The combined frontend/ML command expects `.venv-type-v2` at the repository root.
This is separate from the BE-1 environment in `backend/.venv/`; do not share their
dependencies. In the following commands, `python` must resolve to Python 3.12.

Create and prepare it in Windows PowerShell:

```powershell
python -m venv .venv-type-v2
.\.venv-type-v2\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r ml\requirements.txt
```

> **Current limitation:** `ml/requirements.txt` is being cleaned up and may not yet include every package required by the active category/color backend. Coordinate with the project owner if installation reports a missing Python dependency.

After installing the ML environment and obtaining the required model artifacts,
start the frontend and local ML service with:

```bash
npm start
```

`npm start` launches both processes with separate `FRONTEND` and `BACKEND` log
prefixes. Here `BACKEND` means the ML service, not BE-1. No second terminal or manual
environment activation is required after the environment has been created.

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

These commands are defined in `frontend/package.json` and run from the `frontend/` folder:

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite frontend on port `5173` |
| `npm run dev:frontend` | Start the frontend directly; equivalent frontend process used by the combined command |
| `npm run dev:backend` | Start only the local Python ML backend |
| `npm run dev:all` | Start frontend and backend together with labeled logs |
| `npm start` | Normal development command; runs `npm run dev:all` |
| `npm run build` | Create a production Vite build |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run ESLint across the repository |
| `npm run typecheck` | Run the TypeScript compiler without emitting files |
| `npm run verify` | Run the taxonomy verification scripts in `frontend/scripts/` |
| `npm run format` | Format all frontend files with Prettier |
| `npm run format:check` | Check formatting without changing files |
| `npm run check` | Run every check in order and stop at the first failure |

Before you say a task is done or open a pull request, follow the steps in the
"Frontend: before you say a task is done or open a pull request" section of
`AGENTS.md`.

To format automatically, turn on "format on save" in your editor with the
Prettier extension.

## Current ML Status

- The deployed broad category model is integrated into the local backend.
- The canonical RGB13 color mapper is integrated into the local backend.
- The Add Item and replacement-image flows can request category and color suggestions from the backend.
- Additional category and type model experiments exist under `ml/models/` and `ml/scripts/`, but they are not necessarily deployed.
- `ml/experiments/` contains development sets, frozen evaluation definitions, holdouts, and generated experiment outputs.
- Experiment names such as `v2`, `current`, and `final` include historical context. Check the active backend paths and experiment ground truth before assuming that a model or output is current.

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

- The Python requirements file is still being cleaned up.
- Distribution of local model binaries is being formalized.
- Some historical ML names still use `v2`, `current`, `final`, or experiment-specific naming even when parts of those files support the current pipeline.
- Raw and held-out image datasets require a separate authorized handoff because they are not stored in normal Git.

## First-Time Frontend and ML Checklist

For BE-1, use the separate Docker setup and backend checks above.

- [ ] Clone the repository.
- [ ] Run `npm ci` inside `frontend/`.
- [ ] Create `.venv-type-v2` with Python 3.12.
- [ ] Install `ml/requirements.txt` and resolve any documented missing backend dependency with the project owner.
- [ ] Obtain the required category and RGB13 color model binaries.
- [ ] Place the model binaries at their documented paths.
- [ ] Run `npm start`.
- [ ] Confirm the frontend opens on port `5173`.
- [ ] Confirm the backend starts on port `8000`.
- [ ] Verify that `/api/category-prediction` and `/api/color-prediction` requests reach the backend during an item upload.
