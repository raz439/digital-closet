import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import DateTime, Integer, Text, Uuid, inspect, text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from app.models import DraftGarment, ProcessingJob, UploadPhoto, User
from tests.utils.user import create_random_user


def create_upload(db: Session, owner_id: uuid.UUID) -> UploadPhoto:
    upload = UploadPhoto(
        owner_id=owner_id,
        original_file_path=f"{owner_id}/{uuid.uuid4()}.jpg",
        original_filename="photo.jpg",
    )
    db.add(upload)
    db.commit()
    return upload


@pytest.fixture
def upload(draft_db: Session, owner: User) -> UploadPhoto:
    return create_upload(draft_db, owner.id)


def make_draft(upload: UploadPhoto, **values: Any) -> DraftGarment:
    return DraftGarment(
        **{
            "owner_id": upload.owner_id,
            "upload_id": upload.id,
            "predicted": {},
            "model_version": "test-model-v1",
            **values,
        }
    )


def insert_raw(db: Session, values: dict[str, Any]) -> dict[str, Any]:
    """Bypass ORM defaults and distinguish SQL NULL from JSON null."""
    columns = ", ".join(values)
    parameters = ", ".join(
        f"CAST(:{column} AS JSONB)"
        if column in {"predicted", "edited_values"}
        else f":{column}"
        for column in values
    )
    schema = db.info["test_schema"]
    return dict(
        db.execute(
            text(
                f'INSERT INTO "{schema}".draft_garment ({columns}) '
                f"VALUES ({parameters}) RETURNING *, now() AS database_now"
            ),
            values,
        )
        .mappings()
        .one()
    )


@pytest.mark.parametrize(
    "predicted",
    [{}, {"arbitrary": {"values": [1, "raw", None]}, "flag": True}],
)
def test_insert_with_uuid_utc_timestamp_and_defaults(
    draft_db: Session, upload: UploadPhoto, predicted: dict[str, Any]
) -> None:
    before = datetime.now(UTC)
    draft = make_draft(upload, predicted=predicted)
    assert isinstance(draft.id, uuid.UUID) and draft.id.version == 4
    assert before <= draft.created_at <= datetime.now(UTC)
    assert draft.created_at.utcoffset() == timedelta(0)
    assert draft.edited_values == {} and draft.review_state == "pending"
    assert draft.cutout_path is None
    draft_id, owner_id, upload_id, created_at = (
        draft.id,
        upload.owner_id,
        upload.id,
        draft.created_at,
    )
    draft_db.add(draft)
    draft_db.commit()
    draft_db.expunge_all()
    stored = draft_db.get(DraftGarment, draft_id)
    assert stored is not None
    assert (stored.owner_id, stored.upload_id) == (owner_id, upload_id)
    assert stored.predicted == predicted and stored.edited_values == {}
    assert stored.model_version == "test-model-v1" and stored.review_state == "pending"
    assert stored.created_at == created_at and stored.created_at.tzinfo is not None
    assert stored.cutout_path is None


def test_database_defaults(draft_db: Session, upload: UploadPhoto) -> None:
    row = insert_raw(
        draft_db,
        {
            "id": uuid.uuid4(),
            "owner_id": upload.owner_id,
            "upload_id": upload.id,
            "predicted": "{}",
            "model_version": "test-model-v1",
        },
    )
    assert row["edited_values"] == {} and row["review_state"] == "pending"
    assert row["cutout_path"] is None
    assert row["created_at"] == row["database_now"]
    assert row["created_at"].tzinfo is not None


def test_independent_json_defaults_and_multiple_drafts_per_upload(
    draft_db: Session, upload: UploadPhoto
) -> None:
    first, second = make_draft(upload), make_draft(upload)
    assert first.id != second.id
    assert first.edited_values is not second.edited_values
    first.edited_values["override"] = {"nested": [True, None]}
    assert second.edited_values == {}
    ids = first.id, second.id
    upload_id = upload.id
    draft_db.add_all([first, second])
    draft_db.commit()
    draft_db.expunge_all()
    stored = {draft.id: draft for draft in draft_db.exec(select(DraftGarment)).all()}
    assert set(stored) == set(ids)
    assert stored[ids[0]].edited_values == {"override": {"nested": [True, None]}}
    assert stored[ids[1]].edited_values == {}
    assert all(draft.upload_id == upload_id for draft in stored.values())


@pytest.mark.parametrize(
    ("field", "omit"),
    [
        (field, False)
        for field in (
            "id",
            "upload_id",
            "owner_id",
            "predicted",
            "model_version",
            "edited_values",
            "review_state",
            "created_at",
        )
    ]
    + [
        (field, True)
        for field in (
            "id",
            "upload_id",
            "owner_id",
            "predicted",
            "model_version",
        )
    ],
)
def test_required_columns(
    draft_db: Session, upload: UploadPhoto, field: str, omit: bool
) -> None:
    values = {
        "id": uuid.uuid4(),
        "owner_id": upload.owner_id,
        "upload_id": upload.id,
        "predicted": "{}",
        "model_version": "test-model-v1",
        "edited_values": "{}",
        "review_state": "pending",
        "created_at": datetime.now(UTC),
    }
    if omit:
        del values[field]
    else:
        values[field] = None
    with pytest.raises(IntegrityError) as error:
        insert_raw(draft_db, values)
    assert error.value.orig.sqlstate == "23502"
    assert error.value.orig.diag.column_name == field


@pytest.mark.parametrize("cutout_path", [None, "private/cutouts/item.png"])
def test_nullable_cutout_path(
    draft_db: Session, upload: UploadPhoto, cutout_path: str | None
) -> None:
    draft = make_draft(upload, cutout_path=cutout_path)
    draft_db.add(draft)
    draft_db.commit()
    draft_db.refresh(draft)
    assert draft.cutout_path == cutout_path


@pytest.mark.parametrize("field", ["predicted", "edited_values"])
@pytest.mark.parametrize("value", ["[]", "[1]", '"text"', "0", "true", "false", "null"])
def test_json_fields_reject_non_objects(
    draft_db: Session, upload: UploadPhoto, field: str, value: str
) -> None:
    values = {
        "id": uuid.uuid4(),
        "owner_id": upload.owner_id,
        "upload_id": upload.id,
        "predicted": "{}",
        "model_version": "test-model-v1",
        "edited_values": "{}",
    }
    values[field] = value
    with pytest.raises(IntegrityError) as error:
        insert_raw(draft_db, values)
    assert error.value.orig.sqlstate == "23514"
    assert error.value.orig.diag.constraint_name == f"ck_draft_garment_{field}_object"


@pytest.mark.parametrize("field", ["model_version", "cutout_path"])
@pytest.mark.parametrize("value", ["", "   ", "\t\n\r", " \t \n "])
def test_text_fields_reject_blank_values(
    draft_db: Session, upload: UploadPhoto, field: str, value: str
) -> None:
    draft_db.add(make_draft(upload, **{field: value}))
    with pytest.raises(IntegrityError) as error:
        draft_db.flush()
    assert error.value.orig.diag.constraint_name == f"ck_draft_garment_{field}_nonblank"


@pytest.mark.parametrize("state", ["pending", "approved", "rejected"])
def test_valid_review_states(
    draft_db: Session, upload: UploadPhoto, state: str
) -> None:
    draft = make_draft(upload, review_state=state)
    draft_db.add(draft)
    draft_db.commit()
    draft_db.refresh(draft)
    assert draft.review_state == state


@pytest.mark.parametrize(
    "state", ["", "Pending", "queued", "processing", "ready_for_review"]
)
def test_invalid_review_states(
    draft_db: Session, upload: UploadPhoto, state: str
) -> None:
    draft_db.add(make_draft(upload, review_state=state))
    with pytest.raises(IntegrityError) as error:
        draft_db.flush()
    assert error.value.orig.diag.constraint_name == "ck_draft_garment_review_state"


@pytest.mark.parametrize("field", ["owner_id", "upload_id"])
def test_nonexistent_references(
    draft_db: Session, upload: UploadPhoto, field: str
) -> None:
    draft_db.add(make_draft(upload, **{field: uuid.uuid4()}))
    with pytest.raises(IntegrityError) as error:
        draft_db.flush()
    assert error.value.orig.sqlstate == "23503"


def test_cross_user_reference_is_rejected(
    draft_db: Session, upload: UploadPhoto
) -> None:
    other_owner = create_random_user(draft_db)
    draft_db.add(make_draft(upload, owner_id=other_owner.id))
    with pytest.raises(IntegrityError) as error:
        draft_db.flush()
    assert (
        error.value.orig.diag.constraint_name
        == "fk_draft_garment_upload_owner_upload_photo"
    )


@pytest.mark.parametrize("change", ["draft_owner", "draft_upload", "upload_owner"])
def test_cross_user_references_are_protected_on_updates(
    draft_db: Session, upload: UploadPhoto, change: str
) -> None:
    other_owner = create_random_user(draft_db)
    other_upload = create_upload(draft_db, other_owner.id)
    draft = make_draft(upload)
    draft_db.add(draft)
    draft_db.commit()
    if change == "draft_owner":
        draft.owner_id = other_owner.id
    elif change == "draft_upload":
        draft.upload_id = other_upload.id
    else:
        upload.owner_id = other_owner.id
    with pytest.raises(IntegrityError) as error:
        draft_db.flush()
    assert (
        error.value.orig.diag.constraint_name
        == "fk_draft_garment_upload_owner_upload_photo"
    )


def test_edits_persist_separately_from_predictions(
    draft_db: Session, upload: UploadPhoto
) -> None:
    predicted = {"arbitrary": {"values": [1, "raw", None]}, "flag": True}
    draft = make_draft(upload, predicted=predicted)
    draft_db.add(draft)
    draft_db.commit()
    draft_id = draft.id
    # Replace the JSON document to persist overrides, leaving predictions intact.
    for edits in ({"arbitrary": {"values": [2]}, "extra": "user value"}, {}):
        draft.edited_values = edits
        draft_db.commit()
        draft_db.expunge_all()
        stored = draft_db.get(DraftGarment, draft_id)
        assert stored is not None
        assert stored.edited_values == edits and stored.predicted == predicted
        assert (
            stored.model_version == "test-model-v1" and stored.review_state == "pending"
        )
        draft = stored


def test_review_state_and_job_status_are_independent(
    draft_db: Session, job_db: Session, upload: UploadPhoto
) -> None:
    draft = make_draft(upload)
    job = ProcessingJob(owner_id=upload.owner_id, upload_id=upload.id)
    draft_db.add(draft)
    job_db.add(job)
    draft_db.commit()
    job.status, job.attempts, job.started_at = "processing", 1, datetime.now(UTC)
    draft_db.commit()
    draft_db.refresh(draft)
    assert draft.review_state == "pending"
    draft.review_state = "rejected"
    draft_db.commit()
    draft_db.refresh(job)
    assert job.status == "processing" and job.attempts == 1


@pytest.mark.parametrize("delete_user", [False, True], ids=["upload", "user"])
def test_cascades_remove_only_owned_unreferenced_drafts(
    draft_db: Session, owner: User, upload: UploadPhoto, delete_user: bool
) -> None:
    other_owner = create_random_user(draft_db)
    sibling_upload = create_upload(draft_db, owner.id)
    other_upload = create_upload(draft_db, other_owner.id)
    drafts = [
        make_draft(item, review_state=state)
        for item in (upload, sibling_upload, other_upload)
        for state in ("pending", "approved", "rejected")
    ]
    owner_id, other_id, upload_id = owner.id, other_owner.id, upload.id
    expected_uploads = (
        {other_upload.id} if delete_user else {sibling_upload.id, other_upload.id}
    )
    expected_drafts = {
        draft.id for draft in drafts if draft.upload_id in expected_uploads
    }
    draft_db.add_all(drafts)
    draft_db.commit()
    draft_db.delete(owner if delete_user else upload)
    draft_db.commit()
    draft_db.expunge_all()
    assert draft_db.get(UploadPhoto, upload_id) is None
    assert (draft_db.get(User, owner_id) is None) == delete_user
    assert draft_db.get(User, other_id) is not None
    assert {
        item.id for item in draft_db.exec(select(UploadPhoto)).all()
    } == expected_uploads
    assert {
        draft.id for draft in draft_db.exec(select(DraftGarment)).all()
    } == expected_drafts


def test_database_schema_contract(draft_db: Session) -> None:
    inspector = inspect(draft_db.connection())
    schema = draft_db.info["test_schema"]
    columns = {
        c["name"]: c for c in inspector.get_columns("draft_garment", schema=schema)
    }
    expected_types = {
        "id": Uuid,
        "upload_id": Uuid,
        "owner_id": Uuid,
        "predicted": JSONB,
        "model_version": Text,
        "edited_values": JSONB,
        "cutout_path": Text,
        "image_paths": ARRAY,
        "image_number": Integer,
        "garment_path": Text,
        "garment_box": ARRAY,
        "garment_type": Text,
        "review_state": Text,
        "created_at": DateTime,
    }
    assert set(columns) == set(expected_types)
    for name, column_type in expected_types.items():
        assert isinstance(columns[name]["type"], column_type)
        assert columns[name]["nullable"] == (
            name in ("cutout_path", "garment_path", "garment_box", "garment_type")
        )
    assert columns["created_at"]["type"].timezone
    primary_key = inspector.get_pk_constraint("draft_garment", schema=schema)
    assert primary_key["name"] == "pk_draft_garment"
    assert primary_key["constrained_columns"] == ["id"]
    unique = inspector.get_unique_constraints("draft_garment", schema=schema)
    assert [(c["name"], c["column_names"]) for c in unique] == [
        ("uq_draft_garment_id_owner_id", ["id", "owner_id"])
    ]
    foreign_keys = inspector.get_foreign_keys("draft_garment", schema=schema)
    assert {
        (
            fk["name"],
            tuple(fk["constrained_columns"]),
            fk["referred_table"],
            tuple(fk["referred_columns"]),
        )
        for fk in foreign_keys
    } == {
        ("fk_draft_garment_owner_id_user", ("owner_id",), "user", ("id",)),
        (
            "fk_draft_garment_upload_owner_upload_photo",
            ("upload_id", "owner_id"),
            "upload_photo",
            ("id", "owner_id"),
        ),
    }
    assert all(
        fk["referred_schema"] == schema and fk["options"]["ondelete"] == "CASCADE"
        for fk in foreign_keys
    )
    assert {
        c["name"]
        for c in inspector.get_check_constraints("draft_garment", schema=schema)
    } == {
        "ck_draft_garment_review_state",
        "ck_draft_garment_predicted_object",
        "ck_draft_garment_edited_values_object",
        "ck_draft_garment_model_version_nonblank",
        "ck_draft_garment_cutout_path_nonblank",
        "ck_draft_garment_image_number",
    }
    indexes = {
        i["name"]: i
        for i in inspector.get_indexes("draft_garment", schema=schema)
        if not i.get("duplicates_constraint")
    }
    assert {name: index["column_names"] for name, index in indexes.items()} == {
        "ix_draft_garment_upload_owner": ["upload_id", "owner_id"],
        "ix_draft_garment_owner_review_created_id": [
            "owner_id",
            "review_state",
            "created_at",
            "id",
        ],
    }
    assert all(not index["unique"] for index in indexes.values())
