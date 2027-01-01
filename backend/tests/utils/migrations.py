import uuid
from collections.abc import Generator
from contextlib import contextmanager
from unittest.mock import patch

from alembic.config import Config
from pydantic import PostgresDsn
from sqlalchemy import Engine, create_engine
from sqlmodel import Session

from app.core.config import settings
from tests.conftest import development_url
from tests.utils.database import database_target, validate_test_database

BE1 = "e2412789c190"
BE2 = "7b6e2f4a9c10"
BE2_TABLES = ("upload_photo", "processing_job", "draft_garment", "clothing_item")
BE9 = "c4d8e1f2a3b5"
BE9_TABLES = ("outfit", "outfit_item", "calendar_entry")
ALL_TABLES = (
    *BE2_TABLES,
    *BE9_TABLES,
    "pipeline_step",
    "taste_quiz",
    "style_photo",
    "rejected_look",
)
HEAD = "c2e4a6b8d0f1"
GUARDS = {"guard_draft_garment_review", "guard_clothing_item_source"}
TRIGGERS = {"trg_draft_garment_review", "trg_clothing_item_source"}


@contextmanager
def disposable_database(db: Session) -> Generator[Engine]:
    """Create and remove only a freshly generated, separately guarded test DB."""
    base = db.get_bind()
    assert isinstance(base, Engine)
    name = f"be2_{uuid.uuid4().hex}_test"
    url = base.url.set(database=name)
    if "dbname" in url.query:
        url = url.update_query_dict({"dbname": name})
    target = validate_test_database(
        development_url, url.render_as_string(hide_password=False)
    )
    assert database_target(target)[2] == name
    # The parent db fixture has already guarded this connection. CREATE without
    # IF NOT EXISTS ensures we never adopt or later drop a pre-existing database.
    with base.connect().execution_options(isolation_level="AUTOCOMMIT") as admin:
        admin.exec_driver_sql(f'CREATE DATABASE "{name}"')
    engine = create_engine(target, hide_parameters=True)
    try:
        with engine.connect() as connection:
            assert (
                connection.exec_driver_sql("SELECT current_database()").scalar_one()
                == name
            )
            assert (
                int(connection.exec_driver_sql("SHOW server_version_num").scalar_one())
                // 10000
                == 18
            )
        yield engine
    finally:
        engine.dispose()
        with base.connect().execution_options(isolation_level="AUTOCOMMIT") as admin:
            admin.exec_driver_sql(f'DROP DATABASE "{name}"')


@contextmanager
def migration_config(engine: Engine) -> Generator[Config]:
    # env.py intentionally reads application settings. Redirect them only for
    # this synchronous Alembic command, restoring the guarded suite DB afterward.
    target = validate_test_database(
        development_url, engine.url.render_as_string(hide_password=False)
    )
    with patch.object(settings, "DATABASE_URL", PostgresDsn(target)):
        yield Config("alembic.ini")
