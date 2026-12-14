# Digital Closet backend

Digital Closet is the academic project; Armoire is the application and website.
Technical identifiers and folder names remain unchanged.

Adapted from `fastapi/full-stack-fastapi-template` commit `a79cf1c`.
The original [LICENSE](LICENSE) is preserved unchanged.

See the [root README](../README.md#be-1-backend-skeleton) for setup, environment
variables, startup and the port 8000 limitation. Read [backend/AGENTS.md](AGENTS.md)
for backend architecture, development commands, validation and safety rules.

## Folder structure

Paths below are relative to `backend/`.

| Path | Responsibility |
| --- | --- |
| `app/api/routes/` | FastAPI routes |
| `app/api/deps.py` | Authentication and session dependencies |
| `app/models.py` | Request/response schemas and SQLModel tables |
| `app/crud.py` | Shared database and business logic |
| `app/core/` | Configuration, security and database setup |
| `app/alembic/` | Migration environment and versioned schema changes |
| `app/worker.py` | Worker entry point; currently only logs waiting messages |
| `tests/` | API, database, configuration and startup tests |
| `scripts/` | Startup, quality checks and test wrappers |
| `pyproject.toml`, `uv.lock` | Backend dependencies, tool configuration and locked versions |
| `Dockerfile`, `alembic.ini` | Backend/worker image and Alembic configuration |

## Migrations

`app/alembic/versions/e2412789c190_initialize_models.py` is the fresh BE-1 baseline:
UUID user IDs, unique email, password hash, account flags and creation timestamp.
The template's example item migrations were removed before use. This baseline is
not an upgrade path from an existing template database; browser data is not migrated.

Startup applies Alembic migrations before creating the first administrator if
absent. Existing credentials are not reset. Model/schema agreement is checked in
the [backend validation workflow](AGENTS.md#development-and-validation).
The [BE-2 status note](AGENTS.md#current-be-2-status) distinguishes the unmigrated
UploadPhoto model from operational features; storage and job processing remain unimplemented.
