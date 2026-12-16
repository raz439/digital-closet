# Digital Closet backend (BE-1)

Digital Closet is the academic project; Armoire is the application and website.
Technical identifiers and folder names remain unchanged.

Adapted from `fastapi/full-stack-fastapi-template` commit `a79cf1c`.
The original [LICENSE](LICENSE) is preserved unchanged.

See the [root README](../README.md#be-1-backend-skeleton) for Windows, macOS and Linux
setup, environment variables, Docker commands and the port 8000 limitation.

This backend contains users, JWT authentication, Alembic migrations and a logging-only
worker. The frontend's existing local persistence and ML service are independent.
The agreed job architecture is a PostgreSQL jobs table and a separate worker,
without Redis or Celery. The table and job execution are not implemented in BE-1.

## Development checks

Python 3.14 and uv are required for checks outside Docker. Use `backend/.venv/`,
not the root Python 3.12 ML environment `.venv-type-v2/`. From this directory:

```sh
uv sync --locked
uv run ruff check app tests --fix
uv run ruff format app tests
uv run python scripts/check_shell_scripts.py
uv run mypy app
uv run ty check app
uv run ruff check app tests
uv run ruff format app tests --check
```

The line-ending check also runs during Docker builds and in `scripts/lint.sh`.
It needs only Python and can run before installing dependencies or configuring a
database: `python scripts/check_shell_scripts.py`. Shell scripts must be saved as
LF; `.gitattributes` enforces LF on Git checkout but cannot repair existing local
files before Docker copies them.

Run tests only against a disposable PostgreSQL database whose name ends in `_test`.
Confirm it is different from the development database; the suffix is only a guard.
The root README includes commands to create one inside the Compose database without
publishing a database port. `TEST_DATABASE_URL` is mandatory; tests override runtime
credentials with temporary test values, apply Alembic migrations and delete test users.
They never fall back to the development `DATABASE_URL`.

```sh
# Set TEST_DATABASE_URL in your shell before running:
uv run pytest tests
```

The Docker image includes the test tools for this local skeleton. On Windows, use
`uv run pytest tests` rather than the Bash test wrapper. In a container or on macOS,
`scripts/test.sh` adds coverage reporting and forwards pytest arguments.
Host Windows tests skip the Bash startup tests; run those in Docker. Compose copies
source into the image, so rebuild before testing changes. Follow the backend
completion workflow in the root [AGENTS.md](../AGENTS.md).

## Migrations

`app/alembic/versions/e2412789c190_initialize_models.py` is the fresh BE-1 baseline:
UUID user IDs, unique email, password hash, account flags and creation timestamp.
The copied template's item migrations were removed before use. This baseline is
for a new BE-1 database, not an upgrade path for a database previously running the
original template. No browser storage is read or migrated.

Startup runs `alembic upgrade head`, then `python -m app.initial_data` to create the
first administrator if absent. Existing administrators are not reset on restart.
`alembic check` verifies model/schema agreement. A disposable test database can be
used for `alembic downgrade base` followed by `alembic upgrade head`; never run a
downgrade against data you want to keep.

The pgvector image is required by BE-1, but the vector extension, vector columns,
clothing models, job processing and ML integration are intentionally not implemented.
