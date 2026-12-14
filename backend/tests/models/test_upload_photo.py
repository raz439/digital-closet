import uuid
from collections.abc import Generator
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import DateTime, Text, Uuid, inspect, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.schema import CreateSchema
from sqlmodel import Session, SQLModel, select

from app.models import UploadPhoto, User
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


def test_insert_upload_with_uuid_and_utc_timestamp(
    upload_db: Session, owner: User
) -> None:
    owner_id = owner.id
    before = datetime.now(UTC)
    upload = UploadPhoto(
        owner_id=owner_id,
        original_file_path=f"{owner_id}/photo.jpg",
        original_filename="photo.jpg",
    )
    assert isinstance(upload.id, uuid.UUID)
    assert upload.id.version == 4
    assert upload.created_at.utcoffset() == timedelta(0)
    assert before <= upload.created_at <= datetime.now(UTC)
    upload_id, created_at = upload.id, upload.created_at

    upload_db.add(upload)
    upload_db.commit()
    upload_db.expunge_all()
    stored = upload_db.get(UploadPhoto, upload_id)
    assert stored is not None
    assert stored.owner_id == owner_id
    assert stored.original_file_path == f"{owner_id}/photo.jpg"
    assert stored.original_filename == "photo.jpg"
    assert stored.created_at == created_at
    assert stored.created_at.tzinfo is not None


def test_database_timestamp_default(upload_db: Session, owner: User) -> None:
    schema = upload_db.info["test_schema"]
    # Raw SQL bypasses Python/SQLAlchemy defaults and exercises the server default.
    created_at, database_now = upload_db.execute(
        text(
            f'INSERT INTO "{schema}".upload_photo '
            "(id, owner_id, original_file_path, original_filename) "
            "VALUES (:id, :owner_id, :path, :filename) RETURNING created_at, now()"
        ),
        {
            "id": uuid.uuid4(),
            "owner_id": owner.id,
            "path": "uploads/photo.jpg",
            "filename": "photo.jpg",
        },
    ).one()
    assert created_at == database_now
    assert created_at.tzinfo is not None


@pytest.mark.parametrize(
    ("field", "omit"),
    [
        ("id", False),
        ("owner_id", False),
        ("original_file_path", False),
        ("original_filename", False),
        ("created_at", False),
        ("owner_id", True),
        ("original_file_path", True),
        ("original_filename", True),
    ],
)
def test_required_columns(
    upload_db: Session, owner: User, field: str, omit: bool
) -> None:
    values = {
        "id": uuid.uuid4(),
        "owner_id": owner.id,
        "original_file_path": "uploads/photo.jpg",
        "original_filename": "photo.jpg",
        "created_at": datetime.now(UTC),
    }
    if omit:
        del values[field]
    else:
        values[field] = None
    columns = ", ".join(values)
    parameters = ", ".join(f":{column}" for column in values)
    schema = upload_db.info["test_schema"]
    with pytest.raises(IntegrityError) as error:
        upload_db.execute(
            text(
                f'INSERT INTO "{schema}".upload_photo ({columns}) VALUES ({parameters})'
            ),
            values,
        )
    assert error.value.orig.sqlstate == "23502"
    assert error.value.orig.diag.column_name == field


@pytest.mark.parametrize("field", ["original_file_path", "original_filename"])
@pytest.mark.parametrize("value", ["", "   ", "\t\n\r", " \t \n "])
def test_file_fields_reject_blank_values(
    upload_db: Session, owner: User, field: str, value: str
) -> None:
    values = {
        "original_file_path": "uploads/photo.jpg",
        "original_filename": "photo.jpg",
    }
    values[field] = value
    upload_db.add(UploadPhoto(owner_id=owner.id, **values))
    with pytest.raises(IntegrityError) as error:
        upload_db.flush()
    assert error.value.orig.sqlstate == "23514"
    assert error.value.orig.diag.constraint_name == f"ck_upload_photo_{field}_nonblank"


def test_nonexistent_owner_is_rejected(upload_db: Session) -> None:
    upload_db.add(
        UploadPhoto(
            owner_id=uuid.uuid4(),
            original_file_path="uploads/photo.jpg",
            original_filename="photo.jpg",
        )
    )
    with pytest.raises(IntegrityError) as error:
        upload_db.flush()
    assert error.value.orig.sqlstate == "23503"
    assert error.value.orig.diag.constraint_name == "fk_upload_photo_owner_id_user"


def test_original_filenames_are_not_unique(upload_db: Session, owner: User) -> None:
    uploads = [
        UploadPhoto(
            owner_id=owner.id,
            original_file_path=f"uploads/{number}/photo.jpg",
            original_filename="photo.jpg",
        )
        for number in range(2)
    ]
    assert uploads[0].id != uploads[1].id
    upload_db.add_all(uploads)
    upload_db.commit()
    assert len(upload_db.exec(select(UploadPhoto)).all()) == 2


def test_user_deletion_cascades_only_to_owned_uploads(
    upload_db: Session, owner: User
) -> None:
    other_owner = create_random_user(upload_db)
    owner_id, other_owner_id = owner.id, other_owner.id
    uploads = [
        UploadPhoto(
            owner_id=user_id,
            original_file_path=f"{user_id}/{number}.jpg",
            original_filename="photo.jpg",
        )
        for user_id in (owner_id, other_owner_id)
        for number in range(2)
    ]
    other_upload_ids = {
        upload.id for upload in uploads if upload.owner_id == other_owner_id
    }
    upload_db.add_all(uploads)
    upload_db.commit()

    upload_db.delete(owner)
    upload_db.commit()
    upload_db.expunge_all()
    assert upload_db.get(User, owner_id) is None
    assert upload_db.get(User, other_owner_id) is not None
    remaining = upload_db.exec(select(UploadPhoto)).all()
    assert {upload.id for upload in remaining} == other_upload_ids
    assert all(upload.owner_id == other_owner_id for upload in remaining)


def test_database_schema_contract(upload_db: Session) -> None:
    inspector = inspect(upload_db.connection())
    schema = upload_db.info["test_schema"]
    columns = {
        column["name"]: column
        for column in inspector.get_columns("upload_photo", schema=schema)
    }
    assert set(columns) == {
        "id",
        "owner_id",
        "original_file_path",
        "original_filename",
        "created_at",
    }
    assert all(not column["nullable"] for column in columns.values())
    assert isinstance(columns["id"]["type"], Uuid)
    assert isinstance(columns["owner_id"]["type"], Uuid)
    assert isinstance(columns["original_file_path"]["type"], Text)
    assert isinstance(columns["original_filename"]["type"], Text)
    assert isinstance(columns["created_at"]["type"], DateTime)
    assert columns["created_at"]["type"].timezone
    primary_key = inspector.get_pk_constraint("upload_photo", schema=schema)
    assert primary_key["name"] == "pk_upload_photo"
    assert primary_key["constrained_columns"] == ["id"]
    unique = inspector.get_unique_constraints("upload_photo", schema=schema)
    assert [
        (constraint["name"], constraint["column_names"]) for constraint in unique
    ] == [("uq_upload_photo_id_owner_id", ["id", "owner_id"])]
    foreign_keys = inspector.get_foreign_keys("upload_photo", schema=schema)
    assert len(foreign_keys) == 1
    foreign_key = foreign_keys[0]
    assert foreign_key["name"] == "fk_upload_photo_owner_id_user"
    assert foreign_key["constrained_columns"] == ["owner_id"]
    assert foreign_key["referred_schema"] == schema
    assert foreign_key["referred_table"] == "user"
    assert foreign_key["referred_columns"] == ["id"]
    assert foreign_key["options"]["ondelete"] == "CASCADE"
    assert any(
        index["name"] == "ix_upload_photo_owner_created_id"
        and index["column_names"] == ["owner_id", "created_at", "id"]
        and not index["unique"]
        for index in inspector.get_indexes("upload_photo", schema=schema)
    )
