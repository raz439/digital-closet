# Backend agent instructions

Read the shared [root instructions](../AGENTS.md). Paths are repository-relative;
commands specify their working directories. See the [backend README](README.md) for
the folder map and template origin, and the [root README](../README.md#be-1-backend-skeleton)
for setup and environment variables.

## Current architecture

BE-1 uses FastAPI for registration, email/password JWT login and user management,
with Alembic migrations. Compose runs PostgreSQL 18 (`pgvector/pgvector:0.8.7-pg18`),
the backend, a worker and Caddy. Startup migrates before creating the first
superuser; it does not reset existing credentials.

The backend is not yet integrated with the frontend or ML pipeline. The worker
only logs "waiting for jobs"; it does not process jobs. The vector extension,
vector columns, server-side wardrobe persistence and file storage are not implemented.

## Agreed architecture, not implemented yet

The final backend design document is the source of truth for backend decisions.

Images will be stored as private files on the server disk and accessed through
short-lived signed links.

Workers will claim jobs from a PostgreSQL jobs table using `FOR UPDATE SKIP LOCKED`.
Jobs allow up to 3 retries. On startup, each worker will requeue jobs stuck in
processing for over 10 minutes. Do not add Redis or Celery. The table and execution
are not implemented yet.

Deployment to the university VM is planned. Supabase is only a fallback if the
VM is unavailable; it is not part of the current implementation.

## Backend development rules

- Follow the current layout: routes in `backend/app/api/routes/`, request/response
  schemas and SQLModel tables in `backend/app/models.py`, shared database and
  business logic in `backend/app/crud.py`, and configuration, security and database
  setup in `backend/app/core/`. Authentication/session dependencies live in
  `backend/app/api/deps.py`.
- Scope every user-owned resource to the authenticated user. Derive ownership
  from `CurrentUser`; never trust an owner ID supplied by the client. Keep
  administrator permissions explicit. Every query for a user-owned resource
  must filter by the authenticated user's ID.
- Every database schema change needs an Alembic migration in
  `backend/app/alembic/versions/`. Do not bypass migrations with table creation
  in application startup or tests. The explicitly approved, temporary BE-2
  testing exception is described below.
- Every new API route needs automated tests. User-owned resources also need
  cross-user isolation tests.
- Never expose passwords, password hashes, secrets or authentication tokens in
  logs, reports or committed files. Use public response schemas that exclude
  passwords, hashes and secrets; return tokens only in intended authentication
  responses.
- Never commit real environment files. Keep examples free of secrets.
- Keep dependencies reproducible through the committed `backend/uv.lock`.
  Include lockfile updates with intentional dependency changes in `backend/pyproject.toml`.
- Shell scripts must use LF line endings. Run the line-ending check before builds;
  Git attributes do not repair existing local files before Docker copies them.
- Keep TensorFlow and other ML model dependencies out of the backend.
- Do not introduce additional services without team approval.

## Current BE-2 status

`UploadPhoto` has isolated PostgreSQL tests but no migration, upload API or storage.
The approved plan defers one additive BE-2 migration until all four models are
implemented and reviewed. Its temporary fixture copies the migrated user-table
structure and creates the upload table in rollback-only schemas in a guarded
disposable database. Migration tests and guards are unchanged; the schema-drift
check detects the pending upload table and index.

## Database safety

- Never run tests against development data, even if the development database name
  ends in `_test`. Use a separate disposable PostgreSQL database.
- `TEST_DATABASE_URL` is mandatory for host tests; there is no fallback to the
  development `DATABASE_URL`. Before database setup, the guard requires the `_test`
  suffix and compares effective targets, ignoring credential and URL-format
  differences. Unsafe or ambiguous targets are rejected.
- The container test wrapper defaults an unset or empty `TEST_DATABASE_URL` to
  `digital_closet_test`, without printing credentials. It must remain disposable
  and separate from development.
- Tests replace runtime credentials with temporary test values, apply migrations
  and delete test users. Do not point them at data you want to keep.
- Never overwrite an existing `.env`. Follow the root README's placeholder,
  quoting and URL-encoding instructions. Environment changes do not reset existing
  database or administrator passwords.
- PostgreSQL has no published host port. Run database-dependent commands in the
  backend container unless a separate local test database is available.
- Keep the database volume when stopping the stack; do not add `--volumes`.
- Migration downgrade/upgrade round trips are only for disposable test databases;
  never downgrade a database whose data you want to keep.

## Development and validation

Use Python 3.14 (`backend/.python-version`), uv and `backend/.venv/`, never the ML
environment. Docker includes Python and test tools. Mypy is strict; ty warnings
fail. These are the canonical backend commands.

1. From `backend/`, sync the environment, format and check the backend:

   ```sh
   uv sync --locked
   uv run ruff format app tests
   uv run ruff check app tests
   uv run mypy app
   uv run ty check app
   uv run python scripts/check_shell_scripts.py
   ```

2. From the repository root, with Docker running and `.env` configured, validate
   without printing secrets, rebuild and start the database. Compose copies source
   into images, so rebuild after code changes:

   ```sh
   docker compose config --quiet
   docker compose build backend worker
   docker compose up -d --wait db
   ```

3. Create the disposable database in PowerShell or macOS/Linux shells. This checks
   the catalog, creates only if absent, preserves existing databases and stops on errors:

   ```sh
   echo "SELECT 'CREATE DATABASE digital_closet_test' WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'digital_closet_test') \gexec" | docker compose exec -T db sh -c 'psql -X -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1'
   ```

4. Test the rebuilt image before starting an updated development backend:

   ```sh
   docker compose run --rm backend bash scripts/tests-start.sh
   docker compose run --rm backend bash scripts/lint.sh
   ```

   The lint script checks line endings, mypy, ty, Ruff lint and formatting.
   Windows host pytest skips Bash startup tests; Docker runs the complete suite.
   `backend/scripts/test.sh` adds coverage and forwards pytest arguments in a
   container or on macOS.

5. After tests pass, start the stack using the
   [root README startup command](../README.md#local-docker-setup-windows-macos-and-linux).
   From the repository root, check runtime state and migrated schema:

   ```sh
   docker compose ps
   docker compose logs --tail=20 worker
   docker compose exec backend alembic current
   docker compose exec backend alembic check
   ```

   Check both health URLs; each must return `{"status":"ok"}`:

   | Shell | Direct backend | Through Caddy |
   | --- | --- | --- |
   | PowerShell | `Invoke-RestMethod http://localhost:8000/api/health` | `Invoke-RestMethod http://localhost:8080/api/health` |
   | macOS/Linux | `curl --fail http://localhost:8000/api/health` | `curl --fail http://localhost:8080/api/health` |

   Confirm migrations finish before user initialization, the backend is not restarting,
   and worker waiting messages. Health checks liveness, not continuous database
   readiness. Try changed routes at
   http://localhost:8000/docs, including authentication and access denial.

Report unavailable checks as "Not run" with the reason; never claim Docker validation
passed without running it. Finish the [root backend pre-PR checklist](../AGENTS.md#backend-before-you-say-a-task-is-done-or-open-a-pull-request).

### Additional development commands

| Working directory | Command | Purpose |
| --- | --- | --- |
| `backend/` | `uv run ruff check app tests --fix` | Apply lint fixes; review the changes |
| `backend/` | `uv run ruff format app tests --check` | Check formatting without changing files |
| `backend/` | `uv run pytest tests` | Host tests after setting a safe, reachable `TEST_DATABASE_URL`; use this instead of the Bash wrapper on Windows |
| `backend/` | `python scripts/check_shell_scripts.py` | Standalone LF check before installing dependencies or configuring a database |
| Repository root | `docker compose exec backend bash scripts/lint.sh` | Check an already running, rebuilt backend image |
| Repository root | `docker compose exec backend alembic upgrade head` | Apply migrations manually; startup also applies them |
| Repository root | `docker compose down` | Stop the stack while preserving its database volume |

For a disposable migration round trip, from `backend/` with `DATABASE_URL` set
explicitly to the separate disposable test target, run `uv run alembic downgrade base`
followed by `uv run alembic upgrade head`. This removes test data; the ordinary
pytest `TEST_DATABASE_URL` guard does not protect standalone Alembic commands.
