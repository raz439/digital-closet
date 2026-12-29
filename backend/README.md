# Digital Closet backend

Digital Closet is the academic project; Armoire is the application and website.
Technical identifiers and folder names remain unchanged.

Adapted from `fastapi/full-stack-fastapi-template` commit `a79cf1c`.
The original [LICENSE](LICENSE) is preserved unchanged.

See the [setup guide](../docs/setup.md#backend) for setup, environment
variables and startup. Read [backend/AGENTS.md](AGENTS.md)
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
| `app/worker.py` | Worker that claims photo jobs and saves their drafts |
| `app/pipeline.py` | Photo analysis the worker runs; `PIPELINE_ADAPTER` picks how |
| `app/trace.py` | Records what each pipeline step did, for the admin panel |
| `app/stages/` | The three pipeline stages, one file each, and the contract between them (`contract.py`) |
| `app/storage.py` | Checking, cleaning, saving and deleting image files under `MEDIA_ROOT` |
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
absent. Existing credentials are not reset. `alembic check` (run inside the backend
container) confirms the models and the migrated schema agree.
