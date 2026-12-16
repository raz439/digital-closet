import uuid
from datetime import UTC, datetime, timedelta
from itertools import product

import pytest
from sqlalchemy import DateTime, Integer, Text, Uuid, inspect, text
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from app.models import ProcessingJob, UploadPhoto, User
from tests.utils.user import create_random_user

START = datetime(2026, 1, 1, tzinfo=UTC)
FINISH = START + timedelta(minutes=1)
STATUSES = ("queued", "processing", "ready_for_review", "failed")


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
def upload(job_db: Session, owner: User) -> UploadPhoto:
    return create_upload(job_db, owner.id)


def test_insert_job_with_uuid_and_defaults(
    job_db: Session, upload: UploadPhoto
) -> None:
    job = ProcessingJob(owner_id=upload.owner_id, upload_id=upload.id)
    assert isinstance(job.id, uuid.UUID) and job.id.version == 4
    assert job.status == "queued" and job.attempts == 0
    assert (job.step, job.error, job.started_at, job.finished_at) == (None,) * 4
    job_id, owner_id, upload_id = job.id, upload.owner_id, upload.id
    job_db.add(job)
    job_db.commit()
    job_db.expunge_all()
    stored = job_db.get(ProcessingJob, job_id)
    assert stored is not None
    assert (stored.owner_id, stored.upload_id) == (owner_id, upload_id)
    assert stored.status == "queued" and stored.attempts == 0
    assert (stored.step, stored.error, stored.started_at, stored.finished_at) == (
        None,
    ) * 4


def test_database_defaults(job_db: Session, upload: UploadPhoto) -> None:
    schema = job_db.info["test_schema"]
    row = job_db.execute(
        text(
            f'INSERT INTO "{schema}".processing_job (id, owner_id, upload_id) '
            "VALUES (:id, :owner_id, :upload_id) "
            "RETURNING status, attempts, step, error, started_at, finished_at"
        ),
        {"id": uuid.uuid4(), "owner_id": upload.owner_id, "upload_id": upload.id},
    ).one()
    assert tuple(row) == ("queued", 0, None, None, None, None)


@pytest.mark.parametrize(
    ("field", "omit"),
    [(field, False) for field in ("id", "owner_id", "upload_id", "status", "attempts")]
    + [(field, True) for field in ("id", "owner_id", "upload_id")],
)
def test_required_columns(
    job_db: Session, upload: UploadPhoto, field: str, omit: bool
) -> None:
    values = {
        "id": uuid.uuid4(),
        "owner_id": upload.owner_id,
        "upload_id": upload.id,
        "status": "queued",
        "attempts": 0,
    }
    if omit:
        del values[field]
    else:
        values[field] = None
    columns = ", ".join(values)
    parameters = ", ".join(f":{column}" for column in values)
    schema = job_db.info["test_schema"]
    with pytest.raises(IntegrityError) as error:
        job_db.execute(
            text(
                f'INSERT INTO "{schema}".processing_job ({columns}) VALUES ({parameters})'
            ),
            values,
        )
    assert error.value.orig.sqlstate == "23502"
    assert error.value.orig.diag.column_name == field


@pytest.mark.parametrize(
    ("status", "attempts"),
    [("queued", attempts) for attempts in (0, 1, 2)]
    + list(product(STATUSES[1:], (1, 2, 3))),
)
def test_valid_statuses_and_attempt_boundaries(
    job_db: Session, upload: UploadPhoto, status: str, attempts: int
) -> None:
    job = ProcessingJob(
        owner_id=upload.owner_id,
        upload_id=upload.id,
        status=status,
        attempts=attempts,
        started_at=None if status == "queued" else START,
        finished_at=FINISH if status in ("ready_for_review", "failed") else None,
    )
    job_db.add(job)
    job_db.commit()
    job_db.refresh(job)
    assert (job.status, job.attempts) == (status, attempts)


@pytest.mark.parametrize("status", ["", "Queued", "done", "ready", "cancelled"])
def test_invalid_statuses(job_db: Session, upload: UploadPhoto, status: str) -> None:
    job_db.add(
        ProcessingJob(
            owner_id=upload.owner_id, upload_id=upload.id, status=status, attempts=1
        )
    )
    with pytest.raises(IntegrityError) as error:
        job_db.flush()
    assert error.value.orig.sqlstate == "23514"


@pytest.mark.parametrize("status", STATUSES)
@pytest.mark.parametrize("attempts", [-1, 4])
def test_attempts_outside_total_execution_limit(
    job_db: Session, upload: UploadPhoto, status: str, attempts: int
) -> None:
    job_db.add(
        ProcessingJob(
            owner_id=upload.owner_id,
            upload_id=upload.id,
            status=status,
            attempts=attempts,
            started_at=None if status == "queued" else START,
            finished_at=FINISH if status in ("ready_for_review", "failed") else None,
        )
    )
    with pytest.raises(IntegrityError) as error:
        job_db.flush()
    assert error.value.orig.diag.constraint_name == "ck_processing_job_attempts_range"


@pytest.mark.parametrize(
    ("status", "attempts"), [("queued", 3)] + [(status, 0) for status in STATUSES[1:]]
)
def test_attempt_count_must_match_status(
    job_db: Session, upload: UploadPhoto, status: str, attempts: int
) -> None:
    job_db.add(
        ProcessingJob(
            owner_id=upload.owner_id,
            upload_id=upload.id,
            status=status,
            attempts=attempts,
            started_at=None if status == "queued" else START,
            finished_at=FINISH if status in ("ready_for_review", "failed") else None,
        )
    )
    with pytest.raises(IntegrityError) as error:
        job_db.flush()
    assert error.value.orig.diag.constraint_name == "ck_processing_job_attempts_status"


@pytest.mark.parametrize("status", STATUSES)
@pytest.mark.parametrize(
    ("has_start", "has_finish"), list(product((False, True), repeat=2))
)
def test_timestamp_nullability_by_status(
    job_db: Session, upload: UploadPhoto, status: str, has_start: bool, has_finish: bool
) -> None:
    job_db.add(
        ProcessingJob(
            owner_id=upload.owner_id,
            upload_id=upload.id,
            status=status,
            attempts=0 if status == "queued" else 1,
            started_at=START if has_start else None,
            finished_at=FINISH if has_finish else None,
        )
    )
    expected = {
        "queued": (False, False),
        "processing": (True, False),
        "ready_for_review": (True, True),
        "failed": (True, True),
    }
    if (has_start, has_finish) == expected[status]:
        job_db.flush()
    else:
        with pytest.raises(IntegrityError) as error:
            job_db.flush()
        assert (
            error.value.orig.diag.constraint_name
            == "ck_processing_job_timestamps_status"
        )


@pytest.mark.parametrize("status", ["ready_for_review", "failed"])
@pytest.mark.parametrize("seconds", [-1, 0, 1])
def test_timestamp_order(
    job_db: Session, upload: UploadPhoto, status: str, seconds: int
) -> None:
    job = ProcessingJob(
        owner_id=upload.owner_id,
        upload_id=upload.id,
        status=status,
        attempts=1,
        started_at=START,
        finished_at=START + timedelta(seconds=seconds),
    )
    job_db.add(job)
    if seconds < 0:
        with pytest.raises(IntegrityError) as error:
            job_db.flush()
        assert (
            error.value.orig.diag.constraint_name == "ck_processing_job_timestamp_order"
        )
    else:
        job_db.commit()
        job_db.refresh(job)
        assert job.started_at == START
        assert job.finished_at == START + timedelta(seconds=seconds)
        assert job.started_at.tzinfo is not None and job.finished_at.tzinfo is not None


@pytest.mark.parametrize("field", ["owner_id", "upload_id"])
def test_nonexistent_references(
    job_db: Session, upload: UploadPhoto, field: str
) -> None:
    values = {"owner_id": upload.owner_id, "upload_id": upload.id}
    values[field] = uuid.uuid4()
    job_db.add(ProcessingJob(**values))
    with pytest.raises(IntegrityError) as error:
        job_db.flush()
    assert error.value.orig.sqlstate == "23503"


def test_cross_user_upload_reference_is_rejected(
    job_db: Session, upload: UploadPhoto
) -> None:
    other_owner = create_random_user(job_db)
    job_db.add(ProcessingJob(owner_id=other_owner.id, upload_id=upload.id))
    with pytest.raises(IntegrityError) as error:
        job_db.flush()
    assert (
        error.value.orig.diag.constraint_name
        == "fk_processing_job_upload_owner_upload_photo"
    )


@pytest.mark.parametrize("change", ["job_owner", "job_upload", "upload_owner"])
def test_cross_user_references_are_protected_on_updates(
    job_db: Session, upload: UploadPhoto, change: str
) -> None:
    other_owner = create_random_user(job_db)
    other_upload = create_upload(job_db, other_owner.id)
    job = ProcessingJob(owner_id=upload.owner_id, upload_id=upload.id)
    job_db.add(job)
    job_db.commit()
    if change == "job_owner":
        job.owner_id = other_owner.id
    elif change == "job_upload":
        job.upload_id = other_upload.id
    else:
        upload.owner_id = other_owner.id
    with pytest.raises(IntegrityError) as error:
        job_db.flush()
    assert (
        error.value.orig.diag.constraint_name
        == "fk_processing_job_upload_owner_upload_photo"
    )


def test_one_job_per_upload(job_db: Session, upload: UploadPhoto) -> None:
    job_db.add(ProcessingJob(owner_id=upload.owner_id, upload_id=upload.id))
    job_db.commit()
    job_db.add(ProcessingJob(owner_id=upload.owner_id, upload_id=upload.id))
    with pytest.raises(IntegrityError) as error:
        job_db.flush()
    assert error.value.orig.diag.constraint_name == "uq_processing_job_upload_id"


@pytest.mark.parametrize("final_status", ["ready_for_review", "failed"])
def test_retries_update_one_job_with_three_total_executions(
    job_db: Session, upload: UploadPhoto, final_status: str
) -> None:
    job = ProcessingJob(owner_id=upload.owner_id, upload_id=upload.id)
    job_id = job.id
    job_db.add(job)
    job_db.commit()
    for attempt in (1, 2, 3):
        job.status, job.attempts = "processing", attempt
        job.started_at = START + timedelta(minutes=attempt * 2)
        job.step, job.error = "classification", None
        job_db.commit()
        job_db.refresh(job)
        assert job.attempts == attempt
        assert job.step == "classification" and job.error is None
        if attempt < 3:
            # One failed execution and one stale execution both reuse this row.
            if attempt == 1:
                job.status, job.error = "failed", "temporary failure"
                job.finished_at = job.started_at + timedelta(minutes=1)
                job_db.commit()
                job_db.refresh(job)
                assert job.error == "temporary failure"
            job.status, job.started_at, job.finished_at = "queued", None, None
            job_db.commit()
        else:
            job.status = final_status
            job.finished_at = job.started_at + timedelta(minutes=1)
            job_db.commit()
        job_db.expunge_all()
        jobs = job_db.exec(select(ProcessingJob)).all()
        assert len(jobs) == 1 and jobs[0].id == job_id
        job = jobs[0]
    assert job.status == final_status and job.attempts == 3
    job.status, job.started_at, job.finished_at = "queued", None, None
    with pytest.raises(IntegrityError) as error:
        job_db.flush()
    assert error.value.orig.diag.constraint_name == "ck_processing_job_attempts_status"


@pytest.mark.parametrize("delete_user", [False, True], ids=["upload", "user"])
def test_cascades_preserve_other_users_data(
    job_db: Session, owner: User, upload: UploadPhoto, delete_user: bool
) -> None:
    other_owner = create_random_user(job_db)
    sibling_upload = create_upload(job_db, owner.id)
    other_upload = create_upload(job_db, other_owner.id)
    jobs = [
        ProcessingJob(owner_id=item.owner_id, upload_id=item.id)
        for item in (upload, sibling_upload, other_upload)
    ]
    owner_id, other_id = owner.id, other_owner.id
    upload_id, sibling_id, other_upload_id = (
        upload.id,
        sibling_upload.id,
        other_upload.id,
    )
    expected_uploads = (
        {other_upload_id} if delete_user else {sibling_id, other_upload_id}
    )
    expected_jobs = {job.id for job in jobs if job.upload_id in expected_uploads}
    job_db.add_all(jobs)
    job_db.commit()
    job_db.delete(owner if delete_user else upload)
    job_db.commit()
    job_db.expunge_all()
    assert job_db.get(UploadPhoto, upload_id) is None
    assert (job_db.get(User, owner_id) is None) == delete_user
    assert job_db.get(User, other_id) is not None
    assert {
        item.id for item in job_db.exec(select(UploadPhoto)).all()
    } == expected_uploads
    assert {job.id for job in job_db.exec(select(ProcessingJob)).all()} == expected_jobs


def test_database_schema_contract(job_db: Session) -> None:
    inspector = inspect(job_db.connection())
    schema = job_db.info["test_schema"]
    columns = {
        c["name"]: c for c in inspector.get_columns("processing_job", schema=schema)
    }
    expected_types = {
        "id": Uuid,
        "owner_id": Uuid,
        "upload_id": Uuid,
        "status": Text,
        "step": Text,
        "attempts": Integer,
        "error": Text,
        "started_at": DateTime,
        "finished_at": DateTime,
    }
    assert set(columns) == set(expected_types)
    for name, column_type in expected_types.items():
        assert isinstance(columns[name]["type"], column_type)
        assert columns[name]["nullable"] == (
            name in {"step", "error", "started_at", "finished_at"}
        )
    assert (
        columns["started_at"]["type"].timezone
        and columns["finished_at"]["type"].timezone
    )
    primary_key = inspector.get_pk_constraint("processing_job", schema=schema)
    assert primary_key["name"] == "pk_processing_job" and primary_key[
        "constrained_columns"
    ] == ["id"]
    unique = inspector.get_unique_constraints("processing_job", schema=schema)
    assert [(c["name"], c["column_names"]) for c in unique] == [
        ("uq_processing_job_upload_id", ["upload_id"])
    ]
    foreign_keys = inspector.get_foreign_keys("processing_job", schema=schema)
    assert {
        (
            fk["name"],
            tuple(fk["constrained_columns"]),
            fk["referred_table"],
            tuple(fk["referred_columns"]),
        )
        for fk in foreign_keys
    } == {
        ("fk_processing_job_owner_id_user", ("owner_id",), "user", ("id",)),
        (
            "fk_processing_job_upload_owner_upload_photo",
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
        for c in inspector.get_check_constraints("processing_job", schema=schema)
    } == {
        "ck_processing_job_status",
        "ck_processing_job_attempts_range",
        "ck_processing_job_attempts_status",
        "ck_processing_job_timestamps_status",
        "ck_processing_job_timestamp_order",
    }
    indexes = {
        i["name"]: i
        for i in inspector.get_indexes("processing_job", schema=schema)
        if not i.get("duplicates_constraint")
    }
    expected_indexes = {
        "ix_processing_job_owner_status": (["owner_id", "status"], None),
        "ix_processing_job_queued_id": (["id"], "(status = 'queued'::text)"),
        "ix_processing_job_processing_started_id": (
            ["started_at", "id"],
            "(status = 'processing'::text)",
        ),
    }
    assert set(indexes) == set(expected_indexes)
    for name, (column_names, predicate) in expected_indexes.items():
        assert (
            indexes[name]["column_names"] == column_names
            and not indexes[name]["unique"]
        )
        assert (
            indexes[name].get("dialect_options", {}).get("postgresql_where")
            == predicate
        )
