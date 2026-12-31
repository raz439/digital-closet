import hashlib
import secrets
import uuid
from datetime import UTC, datetime

from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import Connection, Engine, inspect, text
from sqlalchemy.schema import CreateSchema
from sqlmodel import Session, SQLModel

from app.core.security import get_password_hash
from app.models import ClothingItem, DraftGarment, ProcessingJob, UploadPhoto
from tests.utils.migrations import (
    ALL_TABLES,
    BE1,
    GUARDS,
    HEAD,
    TRIGGERS,
    migration_config,
)


def inventory(connection: Connection) -> tuple[set[str], set[str]]:
    functions = set(
        connection.execute(
            text(
                "SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace "
                "WHERE n.nspname = 'public' AND p.proname LIKE 'guard_%'"
            )
        ).scalars()
    )
    triggers = set(
        connection.execute(
            text(
                "SELECT t.tgname FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid "
                "JOIN pg_namespace n ON n.oid = c.relnamespace "
                "WHERE n.nspname = 'public' AND NOT t.tgisinternal"
            )
        ).scalars()
    )
    return functions, triggers


def users_fingerprint(connection: Connection) -> bytes:
    # Compare every BE-1 field without letting pytest print password hashes.
    rows = connection.execute(
        text(
            "SELECT id, email, is_active, is_superuser, full_name, hashed_password, "
            'created_at FROM public."user" ORDER BY id'
        )
    ).all()
    return hashlib.sha256(repr(rows).encode()).digest()


def test_fresh_upgrade_and_complete_model_parity(empty_database: Engine) -> None:
    with empty_database.connect() as connection:
        assert inspect(connection).get_table_names() == []
    with migration_config(empty_database) as config:
        command.upgrade(config, "head")
        command.check(config)
    with empty_database.connect() as connection:
        assert set(inspect(connection).get_table_names()) == {
            "user",
            "alembic_version",
            *ALL_TABLES,
        }
        assert (
            connection.execute(
                text("SELECT version_num FROM alembic_version")
            ).scalar_one()
            == HEAD
        )
        assert inventory(connection) == (GUARDS, TRIGGERS)
        # Also compare server defaults; the ordinary Alembic check stays intact.
        context = MigrationContext.configure(
            connection, opts={"compare_type": True, "compare_server_default": True}
        )
        assert compare_metadata(context, SQLModel.metadata) == []

        # PostgreSQL normalizes check expressions. Compare its actual catalog
        # definitions with metadata-built reference tables in a rollback schema.
        schema = f"metadata_test_{uuid.uuid4().hex}"
        connection.execute(CreateSchema(schema))
        connection.exec_driver_sql(
            f'CREATE TABLE "{schema}"."user" (LIKE public."user" INCLUDING ALL)'
        )
        connection.execution_options(schema_translate_map={None: schema})
        for name in ALL_TABLES:
            SQLModel.metadata.tables[name].create(connection)
        for name in ALL_TABLES:
            query = text(
                "SELECT c.conname, c.contype, pg_get_constraintdef(c.oid) "
                "FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid "
                "JOIN pg_namespace n ON n.oid = t.relnamespace "
                "WHERE n.nspname = :schema AND t.relname = :table ORDER BY c.conname"
            )
            actual = connection.execute(
                query, {"schema": "public", "table": name}
            ).all()
            expected = connection.execute(
                query, {"schema": schema, "table": name}
            ).all()
            assert actual == [
                (n, kind, definition.replace(f"{schema}.", ""))
                for n, kind, definition in expected
            ]
            query = text(
                "SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = :schema AND tablename = :table ORDER BY indexname"
            )
            actual = connection.execute(
                query, {"schema": "public", "table": name}
            ).all()
            expected = connection.execute(
                query, {"schema": schema, "table": name}
            ).all()
            assert actual == [
                (n, definition.replace(f"{schema}.", "public."))
                for n, definition in expected
            ]
        connection.rollback()


def test_be1_users_survive_upgrade_downgrade_and_reupgrade(
    empty_database: Engine,
) -> None:
    with migration_config(empty_database) as config:
        command.upgrade(config, BE1)
    with Session(empty_database) as session:
        users = [
            {
                "id": uuid.uuid4(),
                "email": f"{uuid.uuid4()}@example.com",
                "is_active": admin,
                "is_superuser": admin,
                "full_name": "Existing admin" if admin else "Existing regular user",
                "hashed_password": get_password_hash(secrets.token_urlsafe(24)),
                "created_at": datetime(2025, 1, 1, tzinfo=UTC),
            }
            for admin in (False, True)
        ]
        # Only the BE-1 columns exist here, and the User model already has later ones.
        session.execute(SQLModel.metadata.tables["user"].insert(), users)
        session.commit()
        owner_id = users[0]["id"]
    with empty_database.connect() as connection:
        original = users_fingerprint(connection)
        user_oid = connection.execute(
            text("SELECT 'public.\"user\"'::regclass::oid")
        ).scalar_one()

    with migration_config(empty_database) as config:
        command.upgrade(config, "head")
    with empty_database.connect() as connection:
        assert users_fingerprint(connection) == original
        assert (
            connection.execute(
                text("SELECT 'public.\"user\"'::regclass::oid")
            ).scalar_one()
            == user_oid
        )
        assert inventory(connection) == (GUARDS, TRIGGERS)
    # Populate the new dependency graph before exercising the destructive downgrade.
    with Session(empty_database) as session:
        upload = UploadPhoto(
            owner_id=owner_id,
            original_filename="photo.jpg",
            original_file_path="private/photo.jpg",
        )
        session.add(upload)
        session.flush()
        session.add(ProcessingJob(owner_id=owner_id, upload_id=upload.id))
        draft = DraftGarment(
            owner_id=owner_id, upload_id=upload.id, predicted={}, model_version="test"
        )
        session.add(draft)
        session.flush()
        draft.review_state = "approved"
        session.flush()
        session.add(
            ClothingItem(
                owner_id=owner_id,
                source_draft_id=draft.id,
                name="Saved",
                category="test",
            )
        )
        session.commit()
    with migration_config(empty_database) as config:
        command.downgrade(config, BE1)
    with empty_database.connect() as connection:
        assert set(inspect(connection).get_table_names()) == {"user", "alembic_version"}
        assert inventory(connection) == (set(), set())
        assert (
            connection.execute(
                text("SELECT version_num FROM alembic_version")
            ).scalar_one()
            == BE1
        )
        assert users_fingerprint(connection) == original
        assert (
            connection.execute(
                text("SELECT 'public.\"user\"'::regclass::oid")
            ).scalar_one()
            == user_oid
        )
    with migration_config(empty_database) as config:
        command.upgrade(config, "head")
        command.check(config)
    with empty_database.connect() as connection:
        assert users_fingerprint(connection) == original
        assert (
            connection.execute(
                text("SELECT 'public.\"user\"'::regclass::oid")
            ).scalar_one()
            == user_oid
        )
        assert inventory(connection) == (GUARDS, TRIGGERS)
        assert (
            connection.execute(
                text("SELECT version_num FROM alembic_version")
            ).scalar_one()
            == HEAD
        )
