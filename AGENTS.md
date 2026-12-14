# Digital Closet

A web app for managing a personal wardrobe: upload clothing photos, get
automatic tags (category, color), browse and filter items, and build outfits.
Final project for a B.Sc. in Data Science and Engineering, built by a team of four.

The academic project and repository are Digital Closet. The application and
website are named Armoire. Keep existing technical identifiers, database names,
folders and the repository name unchanged.

## Current architecture

The app runs locally. The frontend still stores item and outfit data in
localStorage and images in IndexedDB. A separate local Python server returns
ML predictions.

FastAPI is the agreed backend framework. BE-1 implements user registration,
email/password login with JWT authentication, user management and Alembic
migrations. Docker Compose runs PostgreSQL 18 from the pgvector image, the
backend, a worker and Caddy. Startup applies migrations before creating the
first superuser; it does not reset an existing user's credentials.

The backend is not yet integrated with the frontend or ML pipeline. The worker
only logs "waiting for jobs"; it does not process jobs. The vector extension,
vector columns, server-side wardrobe persistence and file storage are not implemented.

## Agreed architecture, not implemented yet

The final backend design document is the source of truth for backend decisions.

Images will be stored as private files on the server disk and accessed through
short-lived signed links.

Background jobs will use a PostgreSQL jobs table. Workers will claim jobs using
`FOR UPDATE SKIP LOCKED`. Jobs support up to 3 retries. When a worker starts, it
will requeue jobs stuck in processing for over 10 minutes. Do not add Redis or
Celery. BE-1 has the worker process, but no jobs table or job execution yet.

Deployment to the university VM is planned. Supabase is only a fallback if the
VM is unavailable; it is not part of the current implementation.

## Repo map

| Path | What is in it |
| --- | --- |
| `frontend/` | The React + TypeScript + Vite app, and its taxonomy check scripts |
| `backend/` | FastAPI user/authentication API, SQLModel schemas and models, Alembic migrations, worker and backend tests |
| `ml/` | Dataset metadata, experiments, model contracts and Python ML scripts. TensorFlow today, moving to PyTorch |
| `scripts/` | `start-ml-backend.mjs`, which starts the local Python ML server |
| `docker-compose.yml` | Local database, backend, worker and Caddy services, health checks and PostgreSQL volume |
| `Caddyfile` | Proxies `/api` and `/api/*` to the backend; other paths return 404 |

## Commands

Run from `frontend/`, with Node 24 (see `frontend/.nvmrc`):

| Command | What it does |
| --- | --- |
| `npm ci` | Install dependencies |
| `npm run dev` | Start the app on port 5173 |
| `npm start` | Start the app and the local ML server together |
| `npm run typecheck` | Check TypeScript types |
| `npm run lint` | Run ESLint. Any error or warning fails |
| `npm run build` | Make a production build |
| `npm run verify` | Run the taxonomy check scripts |
| `npm run format` | Format the code with Prettier |
| `npm run format:check` | Check formatting without changing files |
| `npm run check` | Run every check in order and stop at the first failure |

## Backend commands

Run these from `backend/`, with Python 3.14 and uv. Use the backend's own
environment, not the ML environment.

| Command | What it does |
| --- | --- |
| `uv sync --locked` | Install dependencies from `uv.lock` without changing it |
| `uv run ruff check app tests --fix` | Apply Ruff lint fixes; review the changes |
| `uv run ruff format app tests` | Format backend code and tests |
| `uv run ruff check app tests` | Check lint rules |
| `uv run ruff format app tests --check` | Check formatting without changing files |
| `uv run mypy app` | Run strict type checks |
| `uv run ty check app` | Run the additional type checker; warnings fail |
| `uv run python scripts/check_shell_scripts.py` | Reject CR/CRLF in backend shell scripts; also runs in Docker builds |
| `uv run pytest tests` | Run tests after setting `TEST_DATABASE_URL` to a reachable disposable PostgreSQL database ending in `_test` |

Run these from the repository root, with Docker running and the root `.env`
configured as described in `README.md`. Never overwrite an existing `.env`.

| Command | What it does |
| --- | --- |
| `docker compose config --quiet` | Validate Compose without printing resolved secrets |
| `docker compose build backend worker` | Rebuild the shared backend/worker image after code changes |
| `docker compose up --build -d --wait --wait-timeout 120` | Build and start the stack, waiting for services to be running or healthy |
| `docker compose ps` | Check service state and health |
| `docker compose logs --tail=20 worker` | Check the worker's waiting messages |
| `docker compose exec backend bash scripts/lint.sh` | Run line-ending, mypy, ty, Ruff lint and format checks in the image |
| `docker compose exec backend alembic upgrade head` | Apply migrations; startup also runs this automatically |
| `docker compose exec backend alembic current` | Show the database's current revision |
| `docker compose exec backend alembic check` | Check that models and the migrated schema agree |
| `docker compose down` | Stop the stack while keeping the database volume; do not add `--volumes` |

See [README.md](README.md#backend-checks-and-disposable-test-database) for
cross-platform setup, test-database safety and runtime checks. Never run tests
against the development database, even if its name ends in `_test`.

## Frontend: before you say a task is done or open a pull request

Run every command from `frontend/`. If a step fails, fix it and start again
from step 2.

1. `npm ci`
2. `npm run format`
3. `npm run check` (format:check, lint, typecheck, verify, build)
4. `npm run dev`, then try the screens you changed at http://localhost:5173.
   If you cannot open a browser, write "Not tried in the browser" instead.
5. Commit, push your branch and open a pull request into `main`. In the pull
   request, write what you tried in step 4.

## Backend: before you say a task is done or open a pull request

Run steps 1-5 from `backend/` and steps 6-10 from the repository root.

1. `uv sync --locked`
2. `uv run ruff format app tests`
3. `uv run ruff check app tests`
4. `uv run mypy app`
5. `uv run ty check app`
6. `docker compose build backend worker`
7. `docker compose up -d --wait db`
8. `echo "SELECT 'CREATE DATABASE digital_closet_test' WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'digital_closet_test') \gexec" | docker compose exec -T db sh -c 'psql -X -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1'`
9. `docker compose run --rm backend bash scripts/tests-start.sh`
10. `docker compose up --build -d --wait`, then try the change at http://localhost:8000/docs.
11. Commit, push your branch and open a pull request into `main`, writing what
    you tried in step 10.

Report unavailable checks as "Not run" with the reason. Never claim Docker
validation passed without running it.

## Backend development rules

- Follow the current layout: routes in `backend/app/api/routes/`, request/response
  schemas and SQLModel tables in `backend/app/models.py`, shared database and
  business logic in `backend/app/crud.py`, and configuration, security and database
  setup in `backend/app/core/`. Authentication/session dependencies live in
  `backend/app/api/deps.py`.
- Scope every user-owned resource to the authenticated user. Derive ownership
  from `CurrentUser`; never trust an owner ID supplied by the client. Keep
  administrator permissions explicit.
- Every database schema change needs an Alembic migration in
  `backend/app/alembic/versions/`. Do not bypass migrations with table creation
  in application startup or tests.
- Every new API route needs automated tests. User-owned resources also need
  cross-user isolation tests.
- Never expose passwords, password hashes, secrets or authentication tokens in
  logs, reports or committed files. Use public response schemas that exclude
  passwords, hashes and secrets; return tokens only in intended authentication
  responses.
- Never commit real environment files. Keep examples free of secrets.
- Keep dependencies reproducible through the committed `backend/uv.lock`.
  Include lockfile updates with intentional dependency changes in `pyproject.toml`.
- Shell scripts must use LF line endings. Run the line-ending check before builds;
  Git attributes do not repair existing local files before Docker copies them.
- Keep TensorFlow and other ML model dependencies out of the backend.
- Do not introduce additional services without team approval.

## How we work

- Never push to `main`. Every change goes through a branch and a pull request.
- One branch per task, named by type: `feature/...`, `fix/...`, `refactor/...`, `chore/...`.
- Keep pull requests small and about one thing, ideally under 400 changed lines.
- Never commit secrets (`.env`), model files or datasets. Models and data
  live on Hugging Face.
- Itay is responsible for GitHub Actions; do not implement that task here.

## Not decided yet

University VM details and access to the required models still need confirmation.
Ask the team instead of guessing, and record confirmed decisions in the final
backend design document.
