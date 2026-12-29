# Digital Closet

A web app for managing a personal wardrobe: upload clothing photos, get
automatic tags (category, type, color and more), browse and filter items, and build
outfits.
Final project for a B.Sc. in Data Science and Engineering, built by a team of four.

The academic project and repository are Digital Closet. The application and
website are named Armoire. Keep existing technical identifiers, database names,
folders and the repository name unchanged.

Before changing anything in backend/, read backend/AGENTS.md.

## Current architecture

The app runs on the university VM (see Deployment) and on each developer's laptop.
Login, sign-up, closet items and their photos, saved looks and the calendar use the
FastAPI backend and PostgreSQL, with image files on the server disk served through
short-lived signed links. A separate Python ML server returns category and color
predictions. It runs on laptops only: the team is not setting it up on the VM until it
is clear whether an own model is needed.

Add Piece sends photos to the photo-processing pipeline, and the user reviews the
drafts it returns. The browser uploads those photos as they are; it resizes only the
image of a piece added or edited by hand. The pipeline returns made-up drafts until
settings turn the real stages on, which on the VM is done in its `.env` (see
[Turning on the photo pipeline](docs/deployment.md#turning-on-the-photo-pipeline)).
Semester B adds the recommendation system and the AI chat. Importing the data that the
older version kept in the browser waits for Semester B.

## Local ports

| Port | Service | Started by |
| --- | --- | --- |
| 5173 | Frontend (Vite) | `npm run dev` in `frontend/` |
| 8000 | FastAPI backend | `docker compose up` |
| 8001 | ML server (category and color predictions) | `npm run dev:ml` or `npm start` in `frontend/` |
| 8002 | Garment extraction service (local mode needs a GPU, hosted mode does not) | See `ml/garment_extraction/README.md`. On the VM it is the `garments` container, with no published port |
| 8080 | Caddy, forwards `/api` to the backend | `docker compose up` |

The frontend reaches the ML server through the Vite proxy for
`/api/category-prediction` and `/api/color-prediction`, and the backend through
the Vite proxy for `/api/v1`, which goes to Caddy on port 8080. See [backend/AGENTS.md](backend/AGENTS.md)
for backend architecture, agreed plans, rules and the backend checklist.

## Deployment

The app runs on the university VM at https://armoire.cis.bgu.ac.il. `scripts/deploy.sh`
builds and restarts the Compose stack with `docker-compose.prod.yml`, where Caddy
also serves the built website (`frontend/Dockerfile`) and gets its HTTPS certificate
on port 443 (`Caddyfile.prod`), the only port open to the internet. The VM's settings
and secrets live in `~/armoire/.env` on the VM, never in the repository. Managing the
VM needs the BGU VPN. Every merge to `main` deploys automatically: every minute the VM
runs `scripts/auto-deploy.sh`, which checks `main` and runs `scripts/deploy.sh` when
there is a new commit. https://armoire.cis.bgu.ac.il/version.txt shows the commit that is
live. The repository is public, so never connect a self-hosted GitHub runner to it: a
stranger's pull request could run commands on the VM. Don't merge during a live demo.
`scripts/backup.sh` backs up the database and photos every night to `~/armoire/backups`
on the VM.
See [docs/deployment.md](docs/deployment.md).

## Repo map

| Path | What is in it |
| --- | --- |
| `frontend/` | The React + TypeScript + Vite app, and its taxonomy check scripts |
| `backend/` | FastAPI API (accounts, closet items, photo uploads, drafts, signed image links, saved looks, the calendar and the admin panel), SQLModel schemas and models, Alembic migrations, the photo-processing worker and backend tests |
| `ml/` | Dataset metadata, experiments, model contracts, Python ML scripts and the garment extraction service. TensorFlow today, moving to PyTorch |
| `docs/api-contract.md` | The backend routes the frontend uses, their answers and the shared error shape |
| `docs/setup.md`, `docs/deployment.md` | Setup on a laptop with every environment variable, and running the app on the VM |
| `.githooks/` | Runs `npm ci` after a `git pull` that changed the frontend's packages. Turned on once per clone (see [docs/setup.md](docs/setup.md#frontend)) |
| `scripts/` | `start-ml-backend.mjs` starts the local Python ML server, `auto-deploy.sh` deploys new commits on `main` to the VM through `deploy.sh`, and `backup.sh` is the VM's nightly backup |
| `docker-compose.yml` | Local database, backend, worker and Caddy services, an optional garment extraction service, health checks and PostgreSQL volume |
| `Caddyfile` | Proxies `/api` and `/api/*` to the backend; other paths return 404 |
| `docker-compose.prod.yml`, `Caddyfile.prod`, `frontend/Dockerfile` | Production additions for the VM: Caddy serves the built website and HTTPS on port 443 |

See [docs/setup.md](docs/setup.md) for setup and startup, and
[backend/README.md](backend/README.md) for the backend folder map and template origin.

## Commands

Run from `frontend/`, with Node 24 (see `frontend/.nvmrc`):

| Command | What it does |
| --- | --- |
| `npm ci` | Install dependencies |
| `npm run dev` | Start the app on port 5173 |
| `npm run dev:frontend` | Start only the frontend; equivalent to `npm run dev` |
| `npm run dev:ml` | Start only the local Python ML server |
| `npm run dev:all` | Start the frontend and ML server together; also used by `npm start` |
| `npm start` | Start the app and the local ML server together |
| `npm run typecheck` | Check TypeScript types |
| `npm run lint` | Run ESLint. Any error or warning fails |
| `npm run build` | Make a production build |
| `npm run preview` | Preview the production build locally |
| `npm run verify` | Run the taxonomy check scripts |
| `npm run test:e2e` | Open the production build in a headless browser and check the main screens draw. Needs `npm run build` first, and `npx playwright install chromium` once. CI runs it on every pull request |
| `npm run format` | Format the code with Prettier |
| `npm run format:check` | Check formatting without changing files |
| `npm run check` | Run every check in order and stop at the first failure |

## Frontend: before you say a task is done or open a pull request

Run every command from `frontend/`. If a step fails, fix it and start again
from step 2.

1. `npm ci`
2. `npm run format`
3. `npm run check` (format:check, lint, typecheck, verify, build)
4. `npm run test:e2e`, which CI also runs. It fakes the backend's answers, so
   when the app starts calling a new backend route on load, fake it in
   `e2e/app.spec.ts` too.
5. `npm run dev`, then try the screens you changed at http://localhost:5173.
   If you cannot open a browser, write "Not tried in the browser" instead.
6. Commit, push your branch and open a pull request into `main`. In the pull
   request, write what you tried in step 5.

## Backend: before you say a task is done or open a pull request

Run steps 1-2 from `backend/` and steps 3-7 from the repository root, with
Docker running and `.env` configured. If a step fails, fix it and start again
from step 1.

1. `uv sync --locked`
2. `uv run ruff format app tests`
3. `docker compose build backend worker`
4. `docker compose up -d --wait db`
5. `echo "SELECT 'CREATE DATABASE digital_closet_test' WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'digital_closet_test') \gexec" | docker compose exec -T db sh -c 'psql -X -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1'`
6. `docker compose run --rm backend bash scripts/check.sh`
7. `docker compose up --build -d --wait`, then try the change at http://localhost:8000/docs.
8. Commit, push your branch and open a pull request into `main`. In the pull
   request, write what you tried in step 7.

`scripts/check.sh` runs every backend check: line endings, Ruff lint and format,
mypy, ty, and the tests, which also fail when a model change has no migration.
GitHub Actions runs the same checks on every pull request
(`.github/workflows/backend-checks.yml` and `.github/workflows/frontend-checks.yml`),
each as its own named step, so a failed pull request shows which check broke.
A new check goes in both places: the script (`scripts/check.sh` or
`npm run check`) and the workflow.

## How we work

- Never push to `main`. Every change goes through a branch, started from the latest
  `main`, and a pull request.
- One branch per task, named by type: `feature/...`, `fix/...`, `refactor/...`, `chore/...`.
- Keep pull requests small and about one thing, ideally under 400 changed lines.
- Never commit secrets (`.env`), model files or datasets. The repository is public, so
  don't write server addresses, user names or login steps in it either.
- Put each fact in one place: `README.md` presents the project to people, `docs/` holds
  the guides, `ml/README.md` the ML workflow, and the `AGENTS.md` files the rules for
  coding agents.
- Itay is responsible for GitHub Actions; do not implement that task here.

## Not decided yet

- Linting for `ml/` Python. It is not linted yet; add Ruff for `ml/` once the
  ML code settles.
- Whether we also need an own model, next to the vision model on the university's
  Ollama server (`OLLAMA_MODEL`, `muse-glimmer-1.5` by default) that analyzes photos now.
- Where model files and datasets are stored and shared.
- ML evaluation rules: which metrics and pass thresholds.

Ask the team instead of guessing. Record each decision in this file, or in a
folder's own `AGENTS.md`, in the pull request that settles it. The team's design
documents outside the repository are background only.
