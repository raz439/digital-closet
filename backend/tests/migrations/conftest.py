from collections.abc import Generator

import pytest
from alembic import command
from sqlalchemy import Engine
from sqlmodel import Session

from tests.utils.migrations import disposable_database, migration_config


@pytest.fixture
def empty_database(db: Session) -> Generator[Engine]:
    with disposable_database(db) as engine:
        yield engine


@pytest.fixture(scope="module")
def migrated_engine(db: Session) -> Generator[Engine]:
    with disposable_database(db) as engine:
        with migration_config(engine) as config:
            command.upgrade(config, "head")
        yield engine


@pytest.fixture
def migrated_db(migrated_engine: Engine) -> Generator[Session]:
    # This uses the real migration-installed public schema, including triggers.
    with migrated_engine.connect() as connection:
        transaction = connection.begin()
        try:
            with Session(
                connection, join_transaction_mode="create_savepoint"
            ) as session:
                yield session
        finally:
            transaction.rollback()
