import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import Boolean, DateTime, Text, Uuid, inspect, text
from sqlalchemy.dialects import postgresql
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.exc import IntegrityError
from sqlalchemy.schema import CreateTable
from sqlmodel import Session, SQLModel, select

from app.models import ClothingItem, DraftGarment, ProcessingJob, UploadPhoto, User
from tests.utils.user import create_random_user

ARRAY_FIELDS = ("colors", "styles", "seasons")
JSON_FIELDS = ("details", "image_paths")
SOURCE_FK = "fk_clothing_item_source_draft_owner_draft_garment"


def make_item(user_id: uuid.UUID, **values: Any) -> ClothingItem:
    return ClothingItem(
        **{
            "owner_id": user_id,
            "name": "Saved item",
            "category": "unfinalized-category",
            **values,
        }
    )


def create_source(db: Session, owner_id: uuid.UUID) -> DraftGarment:
    upload = UploadPhoto(
        owner_id=owner_id,
        original_file_path=f"{owner_id}/{uuid.uuid4()}.jpg",
        original_filename="photo.jpg",
    )
    db.add(upload)
    db.flush()
    draft = DraftGarment(
        owner_id=owner_id,
        upload_id=upload.id,
        predicted={},
        model_version="test-model-v1",
        review_state="approved",
    )
    db.add(draft)
    db.commit()
    return draft


@pytest.fixture
def source(item_db: Session, owner: User) -> DraftGarment:
    return create_source(item_db, owner.id)


def raw_values(owner_id: uuid.UUID) -> dict[str, Any]:
    return {
        "id": uuid.uuid4(),
        "owner_id": owner_id,
        "name": "Saved item",
        "category": "unfinalized-category",
    }


def insert_raw(db: Session, values: dict[str, Any]) -> dict[str, Any]:
    parameters = ", ".join(
        f"CAST(:{column} AS JSONB)"
        if column in JSON_FIELDS
        else f"CAST(:{column} AS TEXT[])"
        if column in ARRAY_FIELDS
        else f":{column}"
        for column in values
    )
    schema = db.info["test_schema"]
    return dict(
        db.execute(
            text(
                f'INSERT INTO "{schema}".clothing_item ({", ".join(values)}) '
                f"VALUES ({parameters}) RETURNING *, now() AS database_now"
            ),
            values,
        )
        .mappings()
        .one()
    )


def test_insert_with_uuid_utc_timestamps_and_defaults(
    item_db: Session, owner: User
) -> None:
    before = datetime.now(UTC)
    item = make_item(owner.id)
    assert isinstance(item.id, uuid.UUID) and item.id.version == 4
    assert before <= item.created_at <= item.updated_at <= datetime.now(UTC)
    assert item.created_at.utcoffset() == item.updated_at.utcoffset() == timedelta(0)
    assert all(getattr(item, field) == [] for field in ARRAY_FIELDS)
    assert all(getattr(item, field) == {} for field in JSON_FIELDS)
    assert item.favorite is False
    assert (item.type, item.brand, item.notes, item.source_draft_id) == (None,) * 4
    item_id, expected = item.id, item.model_dump()
    item_db.add(item)
    item_db.commit()
    item_db.expunge_all()
    stored = item_db.get(ClothingItem, item_id)
    assert stored is not None and stored.model_dump() == expected


def test_database_defaults(item_db: Session, owner: User) -> None:
    row = insert_raw(item_db, raw_values(owner.id))
    assert all(row[field] == [] for field in ARRAY_FIELDS)
    assert all(row[field] == {} for field in JSON_FIELDS)
    assert row["favorite"] is False
    assert row["archived"] is False
    assert all(
        row[field] is None for field in ("type", "brand", "notes", "source_draft_id")
    )
    assert row["created_at"] == row["updated_at"] == row["database_now"]
    assert row["created_at"].tzinfo is not None


def test_independent_defaults_and_multiple_manual_items(
    item_db: Session, owner: User
) -> None:
    first, second = make_item(owner.id), make_item(owner.id)
    assert first.id != second.id
    fields = ARRAY_FIELDS + JSON_FIELDS
    assert (
        len({id(getattr(item, field)) for item in (first, second) for field in fields})
        == 10
    )
    first.colors.append("unfinalized-color")
    first.details["arbitrary"] = {"values": [1, None]}
    first.image_paths["unfinalized-role"] = "private/items/example.png"
    expected = {item.id: item.model_dump() for item in (first, second)}
    assert second.colors == second.styles == second.seasons == []
    assert second.details == second.image_paths == {}
    item_db.add_all([first, second])
    item_db.commit()
    item_db.expunge_all()
    stored = {
        item.id: item.model_dump() for item in item_db.exec(select(ClothingItem)).all()
    }
    assert stored == expected
    assert all(item["source_draft_id"] is None for item in stored.values())


@pytest.mark.parametrize(
    ("field", "omit"),
    [
        (field, False)
        for field in (
            "id",
            "owner_id",
            "name",
            "category",
            *ARRAY_FIELDS,
            *JSON_FIELDS,
            "favorite",
            "archived",
            "created_at",
            "updated_at",
        )
    ]
    + [(field, True) for field in ("id", "owner_id", "name", "category")],
)
def test_required_columns(
    item_db: Session, owner: User, field: str, omit: bool
) -> None:
    now = datetime.now(UTC)
    values = {
        **raw_values(owner.id),
        **dict.fromkeys(ARRAY_FIELDS, "{}"),
        **dict.fromkeys(JSON_FIELDS, "{}"),
        "favorite": False,
        "archived": False,
        "created_at": now,
        "updated_at": now,
    }
    if omit:
        del values[field]
    else:
        values[field] = None
    with pytest.raises(IntegrityError) as error:
        insert_raw(item_db, values)
    assert error.value.orig.sqlstate == "23502"
    assert error.value.orig.diag.column_name == field


@pytest.mark.parametrize("provided", [False, True])
def test_nullable_fields_and_unrestricted_payloads(
    item_db: Session, owner: User, provided: bool
) -> None:
    item = make_item(
        owner.id,
        type="unfinalized-type" if provided else None,
        brand="" if provided else None,
        notes="" if provided else None,
        details={"arbitrary": [True, None, {"nested": "value"}]},
        image_paths={"unfinalized-role": "private/items/example.png"},
        favorite=True,
    )
    expected = item.model_dump()
    item_db.add(item)
    item_db.commit()
    item_db.refresh(item)
    assert item.model_dump() == expected


@pytest.mark.parametrize("field", JSON_FIELDS)
@pytest.mark.parametrize("value", ["null", "[]", "[1]", '"text"', "1", "true"])
def test_json_fields_reject_non_objects(
    item_db: Session, owner: User, field: str, value: str
) -> None:
    with pytest.raises(IntegrityError) as error:
        insert_raw(item_db, {**raw_values(owner.id), field: value})
    assert error.value.orig.sqlstate == "23514"
    assert error.value.orig.diag.constraint_name == f"ck_clothing_item_{field}_object"


@pytest.mark.parametrize("field", ARRAY_FIELDS)
@pytest.mark.parametrize(
    "value",
    [
        "{NULL}",
        "{one,NULL}",
        "{{one,two},{three,four}}",
        "{{one,NULL},{three,four}}",
        "{{{one}}}",
    ],
)
def test_arrays_reject_null_elements_and_multiple_dimensions(
    item_db: Session, owner: User, field: str, value: str
) -> None:
    with pytest.raises(IntegrityError) as error:
        insert_raw(item_db, {**raw_values(owner.id), field: value})
    assert error.value.orig.sqlstate == "23514"
    assert error.value.orig.diag.constraint_name == f"ck_clothing_item_{field}_array"


@pytest.mark.parametrize("field", ARRAY_FIELDS)
@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("{}", []),
        ("{unfinalized-value}", ["unfinalized-value"]),
        ('{"",other}', ["", "other"]),
        ("[0:1]={alpha,beta}", ["alpha", "beta"]),
    ],
)
def test_arrays_allow_empty_or_one_dimensional_values(
    item_db: Session, owner: User, field: str, value: str, expected: list[str]
) -> None:
    row = insert_raw(item_db, {**raw_values(owner.id), field: value})
    assert row[field] == expected


@pytest.mark.parametrize("field", ["name", "category", "type"])
@pytest.mark.parametrize("value", ["", "   ", "\t\n\r"])
def test_nonblank_fields(item_db: Session, owner: User, field: str, value: str) -> None:
    item_db.add(make_item(owner.id, **{field: value}))
    with pytest.raises(IntegrityError) as error:
        item_db.flush()
    assert error.value.orig.diag.constraint_name == f"ck_clothing_item_{field}_nonblank"


@pytest.mark.parametrize("seconds", [-1, 0, 1])
def test_timestamp_order(item_db: Session, owner: User, seconds: int) -> None:
    created_at = datetime(2026, 1, 1, tzinfo=UTC)
    item = make_item(
        owner.id,
        created_at=created_at,
        updated_at=created_at + timedelta(seconds=seconds),
    )
    item_db.add(item)
    if seconds < 0:
        with pytest.raises(IntegrityError) as error:
            item_db.flush()
        assert (
            error.value.orig.diag.constraint_name == "ck_clothing_item_timestamp_order"
        )
    else:
        item_db.commit()
        item_db.refresh(item)
        assert item.created_at == created_at
        assert item.updated_at == created_at + timedelta(seconds=seconds)
        assert item.created_at.tzinfo is not None and item.updated_at.tzinfo is not None


def test_updated_at_changes_on_update(item_db: Session, owner: User) -> None:
    item = make_item(owner.id)
    item_db.add(item)
    item_db.commit()
    first_update = item.updated_at
    item.name = "Renamed item"
    item_db.commit()
    assert item.updated_at > first_update
    assert item.updated_at >= item.created_at


@pytest.mark.parametrize("field", ["owner_id", "source_draft_id"])
def test_nonexistent_references(item_db: Session, owner: User, field: str) -> None:
    item_db.add(make_item(owner.id, **{field: uuid.uuid4()}))
    with pytest.raises(IntegrityError) as error:
        item_db.flush()
    assert error.value.orig.sqlstate == "23503"


def test_cross_user_source_is_rejected(item_db: Session, source: DraftGarment) -> None:
    other_owner = create_random_user(item_db)
    item_db.add(make_item(other_owner.id, source_draft_id=source.id))
    with pytest.raises(IntegrityError) as error:
        item_db.flush()
    assert error.value.orig.diag.constraint_name == SOURCE_FK


@pytest.mark.parametrize("change", ["item_owner", "item_source", "source_owner"])
def test_cross_user_sources_are_protected_on_updates(
    item_db: Session, source: DraftGarment, change: str
) -> None:
    other_owner = create_random_user(item_db)
    other_source = create_source(item_db, other_owner.id)
    item = make_item(source.owner_id, source_draft_id=source.id)
    item_db.add(item)
    item_db.commit()
    if change == "item_owner":
        item.owner_id = other_owner.id
    elif change == "item_source":
        item.source_draft_id = other_source.id
    else:
        # Keep the draft's own upload/owner pair valid while changing its owner.
        source.owner_id, source.upload_id = other_owner.id, other_source.upload_id
    with pytest.raises(IntegrityError) as error:
        item_db.flush()
    assert error.value.orig.diag.constraint_name == SOURCE_FK


def test_one_item_per_source_draft(item_db: Session, source: DraftGarment) -> None:
    item_db.add(make_item(source.owner_id, source_draft_id=source.id))
    item_db.commit()
    item_db.add(make_item(source.owner_id, source_draft_id=source.id))
    with pytest.raises(IntegrityError) as error:
        item_db.flush()
    assert error.value.orig.diag.constraint_name == "uq_clothing_item_source_draft_id"


def test_deleting_item_preserves_source(item_db: Session, source: DraftGarment) -> None:
    item = make_item(source.owner_id, source_draft_id=source.id)
    item_db.add(item)
    item_db.commit()
    item_id, source_id, upload_id, owner_id = (
        item.id,
        source.id,
        source.upload_id,
        source.owner_id,
    )
    item_db.delete(item)
    item_db.commit()
    item_db.expunge_all()
    assert item_db.get(ClothingItem, item_id) is None
    assert item_db.get(DraftGarment, source_id) is not None
    assert item_db.get(UploadPhoto, upload_id) is not None
    assert item_db.get(User, owner_id) is not None


@pytest.mark.parametrize("delete_upload", [False, True], ids=["draft", "upload"])
def test_source_deletion_preserves_items_and_only_clears_source(
    item_db: Session, source: DraftGarment, delete_upload: bool
) -> None:
    sibling_source = DraftGarment(
        upload_id=source.upload_id,
        owner_id=source.owner_id,
        predicted={},
        model_version="test-model-v1",
        review_state="approved",
    )
    item_db.add(sibling_source)
    item_db.commit()
    other_owner = create_random_user(item_db)
    other_source = create_source(item_db, other_owner.id)
    source_id, sibling_id, upload_id = source.id, sibling_source.id, source.upload_id
    other_source_id = other_source.id
    sources = (source, sibling_source, other_source)
    items = [
        make_item(
            draft.owner_id,
            source_draft_id=draft.id,
            image_paths={"unfinalized-role": f"private/items/{uuid.uuid4()}.png"},
            details={"arbitrary": [1, None]},
            colors=["unfinalized-color"],
        )
        for draft in sources
    ]
    items.append(make_item(source.owner_id))
    item_db.add_all(items)
    item_db.commit()
    expected = {item.id: item.model_dump() for item in items}
    removed_sources = {source_id, sibling_id} if delete_upload else {source_id}
    for values in expected.values():
        if values["source_draft_id"] in removed_sources:
            values["source_draft_id"] = None
    target = item_db.get(UploadPhoto, upload_id) if delete_upload else source
    assert target is not None
    item_db.delete(target)
    item_db.commit()
    item_db.expunge_all()
    assert {
        item.id: item.model_dump() for item in item_db.exec(select(ClothingItem)).all()
    } == expected
    assert item_db.get(DraftGarment, source_id) is None
    assert (item_db.get(DraftGarment, sibling_id) is None) == delete_upload
    assert (item_db.get(UploadPhoto, upload_id) is None) == delete_upload
    assert item_db.get(DraftGarment, other_source_id) is not None


def test_owner_deletion_removes_complete_graph_and_preserves_other_user(
    item_db: Session, job_db: Session, owner: User
) -> None:
    other_owner = create_random_user(item_db)
    owner_id, other_id = owner.id, other_owner.id
    for user_id in (owner_id, other_id):
        for _ in range(2):
            draft = create_source(item_db, user_id)
            job_db.add(ProcessingJob(owner_id=user_id, upload_id=draft.upload_id))
            sibling = DraftGarment(
                owner_id=user_id,
                upload_id=draft.upload_id,
                predicted={},
                model_version="test-model-v1",
                review_state="approved",
            )
            item_db.add(sibling)
            item_db.flush()
            item_db.add_all(
                [
                    make_item(user_id, source_draft_id=draft.id),
                    make_item(user_id, source_draft_id=sibling.id),
                    make_item(user_id),
                ]
            )
            item_db.commit()
    models = (User, UploadPhoto, ProcessingJob, DraftGarment, ClothingItem)
    expected = {
        model: {
            row.id: row.model_dump()
            for row in item_db.exec(select(model)).all()
            if (row.id if model is User else row.owner_id) == other_id
        }
        for model in models
    }
    item_db.delete(owner)
    item_db.commit()
    item_db.expunge_all()
    for model in models:
        assert {
            row.id: row.model_dump() for row in item_db.exec(select(model)).all()
        } == expected[model]


def test_source_fk_metadata_generated_ddl_and_postgresql_definition(
    item_db: Session,
) -> None:
    table = SQLModel.metadata.tables["clothing_item"]
    foreign_key = next(
        fk for fk in table.foreign_key_constraints if fk.name == SOURCE_FK
    )
    assert foreign_key.ondelete == "SET NULL (source_draft_id)"
    ddl = str(CreateTable(table).compile(dialect=postgresql.dialect()))
    assert (
        f"CONSTRAINT {SOURCE_FK} FOREIGN KEY(source_draft_id, owner_id) "
        "REFERENCES draft_garment (id, owner_id) ON DELETE SET NULL (source_draft_id)"
    ) in ddl
    definition, cleared_columns, source_column = item_db.execute(
        text(
            "SELECT pg_get_constraintdef(c.oid), c.confdelsetcols, a.attnum "
            "FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid "
            "JOIN pg_namespace n ON n.oid = t.relnamespace "
            "JOIN pg_attribute a ON a.attrelid = t.oid AND a.attname = 'source_draft_id' "
            "WHERE n.nspname = :schema AND t.relname = 'clothing_item' AND c.conname = :name"
        ),
        {"schema": item_db.info["test_schema"], "name": SOURCE_FK},
    ).one()
    assert definition.endswith("ON DELETE SET NULL (source_draft_id)")
    assert cleared_columns == [source_column]


def test_database_schema_contract(item_db: Session) -> None:
    inspector = inspect(item_db.connection())
    schema = item_db.info["test_schema"]
    columns = {
        c["name"]: c for c in inspector.get_columns("clothing_item", schema=schema)
    }
    expected_types = {
        "id": Uuid,
        "owner_id": Uuid,
        "name": Text,
        "category": Text,
        "type": Text,
        "colors": ARRAY,
        "styles": ARRAY,
        "seasons": ARRAY,
        "details": JSONB,
        "favorite": Boolean,
        "archived": Boolean,
        "brand": Text,
        "notes": Text,
        "image_paths": JSONB,
        "source_draft_id": Uuid,
        "created_at": DateTime,
        "updated_at": DateTime,
    }
    assert set(columns) == set(expected_types)
    for name, column_type in expected_types.items():
        assert isinstance(columns[name]["type"], column_type)
        assert columns[name]["nullable"] == (
            name in {"type", "brand", "notes", "source_draft_id"}
        )
    assert all(
        isinstance(columns[name]["type"].item_type, Text) for name in ARRAY_FIELDS
    )
    assert (
        columns["created_at"]["type"].timezone
        and columns["updated_at"]["type"].timezone
    )
    primary_key = inspector.get_pk_constraint("clothing_item", schema=schema)
    assert primary_key["name"] == "pk_clothing_item" and primary_key[
        "constrained_columns"
    ] == ["id"]
    unique = inspector.get_unique_constraints("clothing_item", schema=schema)
    assert [(c["name"], c["column_names"]) for c in unique] == [
        ("uq_clothing_item_source_draft_id", ["source_draft_id"])
    ]
    foreign_keys = inspector.get_foreign_keys("clothing_item", schema=schema)
    assert {
        (
            fk["name"],
            tuple(fk["constrained_columns"]),
            fk["referred_table"],
            tuple(fk["referred_columns"]),
            fk["options"]["ondelete"],
        )
        for fk in foreign_keys
    } == {
        ("fk_clothing_item_owner_id_user", ("owner_id",), "user", ("id",), "CASCADE"),
        (
            SOURCE_FK,
            ("source_draft_id", "owner_id"),
            "draft_garment",
            ("id", "owner_id"),
            "SET NULL (source_draft_id)",
        ),
    }
    assert all(fk["referred_schema"] == schema for fk in foreign_keys)
    assert {
        c["name"]
        for c in inspector.get_check_constraints("clothing_item", schema=schema)
    } == {
        "ck_clothing_item_name_nonblank",
        "ck_clothing_item_category_nonblank",
        "ck_clothing_item_type_nonblank",
        "ck_clothing_item_details_object",
        "ck_clothing_item_image_paths_object",
        "ck_clothing_item_colors_array",
        "ck_clothing_item_styles_array",
        "ck_clothing_item_seasons_array",
        "ck_clothing_item_timestamp_order",
    }
    indexes = {
        i["name"]: i
        for i in inspector.get_indexes("clothing_item", schema=schema)
        if not i.get("duplicates_constraint")
    }
    assert {name: index["column_names"] for name, index in indexes.items()} == {
        "ix_clothing_item_owner_created_id": ["owner_id", "created_at", "id"],
        "ix_clothing_item_owner_category_type": ["owner_id", "category", "type"],
    }
    assert all(
        not index["unique"]
        and index.get("dialect_options", {}).get("postgresql_using", "btree") == "btree"
        for index in indexes.values()
    )
