import uuid
from collections.abc import Generator

import pytest
from sqlalchemy import inspect
from sqlalchemy.schema import CreateSchema
from sqlmodel import Session, SQLModel

from app.models import User
from tests.utils.user import create_random_user


@pytest.fixture
def upload_db(db: Session) -> Generator[Session]:
    """Provision the unmigrated model only inside a rollback-only test schema."""
    # The parent db fixture validates TEST_DATABASE_URL and applies BE-1 migrations.
    # Copy its migrated user table so every write here stays inside this schema.
    schema = f"upload_photo_test_{uuid.uuid4().hex}"
    with db.get_bind().connect() as connection:
        transaction = connection.begin()
        try:
            connection.execute(CreateSchema(schema))
            connection.exec_driver_sql(
                f'CREATE TABLE "{schema}"."user" (LIKE public."user" INCLUDING ALL)'
            )
            connection.execution_options(schema_translate_map={None: schema})
            SQLModel.metadata.tables["upload_photo"].create(connection)
            # Session commits release savepoints; they cannot commit the outer DDL.
            with Session(
                connection, join_transaction_mode="create_savepoint"
            ) as session:
                session.info["test_schema"] = schema
                yield session
        finally:
            transaction.rollback()
        assert not inspect(connection).has_schema(schema)


@pytest.fixture
def owner(upload_db: Session) -> User:
    return create_random_user(upload_db)


@pytest.fixture
def job_db(upload_db: Session) -> Session:
    """Add ProcessingJob within the same isolated schema and outer transaction."""
    SQLModel.metadata.tables["processing_job"].create(upload_db.connection())
    return upload_db


@pytest.fixture
def draft_db(upload_db: Session) -> Session:
    """Add DraftGarment within the same isolated schema and outer transaction."""
    SQLModel.metadata.tables["draft_garment"].create(upload_db.connection())
    return upload_db


@pytest.fixture
def item_db(draft_db: Session) -> Session:
    """Add ClothingItem within the same isolated schema and outer transaction."""
    SQLModel.metadata.tables["clothing_item"].create(draft_db.connection())
    return draft_db
