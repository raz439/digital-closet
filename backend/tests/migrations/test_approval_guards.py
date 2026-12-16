import uuid
from collections.abc import Callable, Generator
from concurrent.futures import Future, ThreadPoolExecutor
from contextlib import contextmanager
from queue import Queue
from time import monotonic, sleep
from typing import Any

import pytest
from sqlalchemy import Connection, Engine, text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlmodel import Session, delete, select

from app.models import ClothingItem, DraftGarment, ProcessingJob, UploadPhoto, User
from tests.utils.user import create_random_user

REVIEW = "ck_draft_garment_review_transition"
PROVENANCE = "ck_clothing_item_source_provenance"
APPROVED = "ck_clothing_item_source_approved"
SOURCE_FK = "fk_clothing_item_source_draft_owner_draft_garment"
UNIQUE_SOURCE = "uq_clothing_item_source_draft_id"


def make_draft(
    session: Session, owner_id: uuid.UUID, state: str = "pending"
) -> DraftGarment:
    upload = UploadPhoto(
        owner_id=owner_id,
        original_filename="photo.jpg",
        original_file_path="private/photo.jpg",
    )
    session.add(upload)
    session.flush()
    draft = DraftGarment(
        owner_id=owner_id,
        upload_id=upload.id,
        predicted={"original": True},
        model_version="test",
    )
    session.add(draft)
    session.flush()
    if state != "pending":
        draft.review_state = state
        session.flush()
    return draft


def make_item(owner_id: uuid.UUID, source: uuid.UUID | None = None) -> ClothingItem:
    return ClothingItem(
        owner_id=owner_id,
        source_draft_id=source,
        name="Saved item",
        category="unfinalized",
        image_paths={"unfinalized-role": "private/saved.png"},
    )


@pytest.fixture
def draft(migrated_db: Session) -> DraftGarment:
    owner = create_random_user(migrated_db)
    draft = make_draft(migrated_db, owner.id)
    migrated_db.commit()
    return draft


@pytest.mark.parametrize("state", ["pending", "approved", "rejected", "invalid", None])
def test_new_drafts_must_start_pending(
    migrated_db: Session, draft: DraftGarment, state: str | None
) -> None:
    values = {
        "id": uuid.uuid4(),
        "upload": draft.upload_id,
        "owner": draft.owner_id,
        "state": state,
    }
    statement = text(
        "INSERT INTO draft_garment (id, upload_id, owner_id, predicted, model_version, review_state) VALUES (:id, :upload, :owner, '{}', 'test', :state)"
    )
    if state == "pending":
        migrated_db.execute(statement, values)
    else:
        with pytest.raises(IntegrityError) as error:
            migrated_db.execute(statement, values)
        assert error.value.orig.diag.constraint_name == REVIEW


@pytest.mark.parametrize("old", ["pending", "approved", "rejected"])
@pytest.mark.parametrize("new", ["pending", "approved", "rejected", "invalid", None])
def test_review_transition_matrix(
    migrated_db: Session, draft: DraftGarment, old: str, new: str | None
) -> None:
    draft.review_state = old
    migrated_db.commit()
    values = {"id": draft.id, "state": new}
    statement = text(
        "UPDATE draft_garment SET review_state = :state, edited_values = '{\"override\": true}' WHERE id = :id"
    )
    allowed = new == old or old == "pending" and new in ("approved", "rejected")
    if allowed:
        migrated_db.execute(statement, values)
        migrated_db.refresh(draft)
        assert draft.review_state == new
        assert draft.edited_values == {"override": True}
    else:
        with pytest.raises(IntegrityError) as error:
            migrated_db.execute(statement, values)
        assert error.value.orig.diag.constraint_name == REVIEW


@pytest.mark.parametrize("state", ["pending", "approved", "rejected"])
def test_only_approved_sources_can_enter_closet(
    migrated_db: Session, draft: DraftGarment, state: str
) -> None:
    draft.review_state = state
    migrated_db.flush()
    item = make_item(draft.owner_id, draft.id)
    migrated_db.add(item)
    if state == "approved":
        migrated_db.commit()
        migrated_db.refresh(item)
        assert item.source_draft_id == draft.id
    else:
        with pytest.raises(IntegrityError) as error:
            migrated_db.flush()
        assert error.value.orig.diag.constraint_name == APPROVED


def test_manual_items_and_unchanged_provenance_updates(
    migrated_db: Session, draft: DraftGarment
) -> None:
    draft.review_state = "approved"
    migrated_db.flush()
    items = [
        make_item(draft.owner_id),
        make_item(draft.owner_id),
        make_item(draft.owner_id, draft.id),
    ]
    migrated_db.add_all(items)
    migrated_db.commit()
    for item in items:
        item.favorite = True
        item.source_draft_id = item.source_draft_id
    migrated_db.commit()
    assert len(migrated_db.exec(select(ClothingItem)).all()) == 3
    assert all(item.favorite for item in items)


@pytest.mark.parametrize(
    "change", ["attach_manual", "replace", "clear", "reattach_after_deletion"]
)
def test_provenance_cannot_be_reassigned(
    migrated_db: Session, draft: DraftGarment, change: str
) -> None:
    draft.review_state = "approved"
    second = make_draft(migrated_db, draft.owner_id, "approved")
    item = make_item(draft.owner_id, None if change == "attach_manual" else draft.id)
    migrated_db.add(item)
    migrated_db.commit()
    if change == "reattach_after_deletion":
        migrated_db.delete(draft)
        migrated_db.commit()
        migrated_db.refresh(item)
        assert item.source_draft_id is None
    item.source_draft_id = None if change == "clear" else second.id
    with pytest.raises(IntegrityError) as error:
        migrated_db.flush()
    assert error.value.orig.diag.constraint_name == PROVENANCE


@pytest.mark.parametrize("operation", ["insert", "update_owner", "update_draft_owner"])
def test_cross_user_sources_are_rejected(
    migrated_db: Session, draft: DraftGarment, operation: str
) -> None:
    draft.review_state = "approved"
    other = create_random_user(migrated_db)
    other_draft = make_draft(migrated_db, other.id, "approved")
    item = make_item(draft.owner_id, draft.id)
    if operation == "insert":
        item.owner_id = other.id
    else:
        migrated_db.add(item)
        migrated_db.commit()
        if operation == "update_owner":
            item.owner_id = other.id
        else:
            draft.owner_id, draft.upload_id = other.id, other_draft.upload_id
    migrated_db.add(item)
    with pytest.raises(IntegrityError) as error:
        migrated_db.flush()
    assert error.value.orig.diag.constraint_name == SOURCE_FK


def test_duplicate_source_rejected(migrated_db: Session, draft: DraftGarment) -> None:
    draft.review_state = "approved"
    migrated_db.flush()
    migrated_db.add(make_item(draft.owner_id, draft.id))
    migrated_db.commit()
    migrated_db.add(make_item(draft.owner_id, draft.id))
    with pytest.raises(IntegrityError) as error:
        migrated_db.flush()
    assert error.value.orig.diag.constraint_name == UNIQUE_SOURCE


@pytest.mark.parametrize("operation", ["insert_pending", "clear_existing"])
def test_nested_triggers_do_not_bypass_guards(
    migrated_db: Session, draft: DraftGarment, operation: str
) -> None:
    owner_id, draft_id = draft.owner_id, draft.id
    if operation == "clear_existing":
        draft.review_state = "approved"
        migrated_db.flush()
        item = make_item(owner_id, draft_id)
        migrated_db.add(item)
        migrated_db.flush()
        statement = (
            "UPDATE public.clothing_item SET source_draft_id = NULL WHERE id = NEW.id;"
        )
        row_id, constraint = item.id, PROVENANCE
    else:
        statement = "INSERT INTO public.clothing_item (id, owner_id, source_draft_id, name, category) VALUES (NEW.id, NEW.owner_id, NEW.source, 'Saved', 'test');"
        row_id, constraint = uuid.uuid4(), APPROVED
    migrated_db.execute(
        text("CREATE TEMP TABLE guard_probe (id uuid, owner_id uuid, source uuid)")
    )
    migrated_db.execute(
        text(
            f"CREATE FUNCTION pg_temp.guard_probe_action() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN {statement} RETURN NEW; END; $$"
        )
    )
    migrated_db.execute(
        text(
            "CREATE TRIGGER guard_probe_trigger BEFORE INSERT ON guard_probe FOR EACH ROW EXECUTE FUNCTION pg_temp.guard_probe_action()"
        )
    )
    with pytest.raises(IntegrityError) as error:
        migrated_db.execute(
            text("INSERT INTO guard_probe VALUES (:id, :owner, :source)"),
            {"id": row_id, "owner": owner_id, "source": draft_id},
        )
    assert error.value.orig.diag.constraint_name == constraint


@pytest.mark.parametrize("target", ["item", "draft", "upload", "owner"])
def test_deletion_graph_and_other_user_preservation(
    migrated_db: Session, target: str
) -> None:
    users = [create_random_user(migrated_db), create_random_user(migrated_db)]
    first_draft = None
    first_item = None
    for owner in users:
        for state in ("approved", "pending", "rejected"):
            draft = make_draft(migrated_db, owner.id, state)
            migrated_db.add(ProcessingJob(owner_id=owner.id, upload_id=draft.upload_id))
            if state == "approved":
                item = make_item(owner.id, draft.id)
                migrated_db.add(item)
                if first_draft is None:
                    first_draft, first_item = draft, item
                # Exercise multiple draft cascades from one upload, too.
                sibling = DraftGarment(
                    owner_id=owner.id,
                    upload_id=draft.upload_id,
                    predicted={},
                    model_version="test",
                )
                migrated_db.add(sibling)
                migrated_db.flush()
                sibling.review_state = "approved"
                migrated_db.flush()
                migrated_db.add(make_item(owner.id, sibling.id))
        migrated_db.add(make_item(owner.id))
    migrated_db.commit()
    assert first_draft is not None and first_item is not None
    owner_id, other_id = users[0].id, users[1].id
    source_id, upload_id, item_id = first_draft.id, first_draft.upload_id, first_item.id
    models = (UploadPhoto, ProcessingJob, DraftGarment, ClothingItem)
    other_records = {
        model: {
            row.id: row.model_dump()
            for row in migrated_db.exec(select(model)).all()
            if row.owner_id == other_id
        }
        for model in models
    }
    item_records = {
        row.id: row.model_dump() for row in migrated_db.exec(select(ClothingItem)).all()
    }
    removed_drafts = (
        {
            row.id
            for row in migrated_db.exec(select(DraftGarment)).all()
            if row.upload_id == upload_id
        }
        if target == "upload"
        else {source_id}
    )
    objects = {
        "item": first_item,
        "draft": first_draft,
        "upload": migrated_db.get(UploadPhoto, upload_id),
        "owner": users[0],
    }
    migrated_db.delete(objects[target])
    migrated_db.commit()
    migrated_db.expunge_all()
    for model in models:
        rows = migrated_db.exec(select(model)).all()
        assert {
            row.id: row.model_dump() for row in rows if row.owner_id == other_id
        } == other_records[model]
        if target == "owner":
            assert all(row.owner_id == other_id for row in rows)
    assert migrated_db.get(User, other_id) is not None
    if target == "owner":
        assert migrated_db.get(User, owner_id) is None
    elif target == "item":
        assert migrated_db.get(ClothingItem, item_id) is None
        assert migrated_db.get(DraftGarment, source_id) is not None
    else:
        for values in item_records.values():
            if values["source_draft_id"] in removed_drafts:
                values["source_draft_id"] = None
        assert {
            row.id: row.model_dump()
            for row in migrated_db.exec(select(ClothingItem)).all()
        } == item_records
        assert migrated_db.get(DraftGarment, source_id) is None


@pytest.mark.parametrize("failure", ["invalid_item", "duplicate", "wrong_owner"])
def test_failed_approval_transaction_rolls_back(
    migrated_db: Session, draft: DraftGarment, failure: str
) -> None:
    other = create_random_user(migrated_db)
    draft_id, owner_id, other_id = draft.id, draft.owner_id, other.id
    with pytest.raises(IntegrityError):
        with migrated_db.begin_nested():
            draft.review_state = "approved"
            migrated_db.flush()
            item = make_item(
                other_id if failure == "wrong_owner" else owner_id, draft_id
            )
            if failure == "invalid_item":
                item.name = " "
            migrated_db.add(item)
            migrated_db.flush()
            if failure == "duplicate":
                migrated_db.add(make_item(owner_id, draft_id))
                migrated_db.flush()
    migrated_db.expire_all()
    assert migrated_db.get(DraftGarment, draft_id).review_state == "pending"
    assert migrated_db.exec(select(ClothingItem)).all() == []


@pytest.fixture
def committed_draft(migrated_engine: Engine) -> Generator[dict[str, Any]]:
    # Concurrent connections need committed setup; clean up only this owner.
    with Session(migrated_engine) as session:
        owner = create_random_user(session)
        owner_id = owner.id
        try:
            draft = make_draft(session, owner_id)
            session.commit()
            yield {
                "draft": draft.id,
                "upload": draft.upload_id,
                "owner": owner_id,
                "item": uuid.uuid4(),
            }
        finally:
            session.rollback()
            session.exec(delete(User).where(User.id == owner_id))
            session.commit()


def insert_item(connection: Connection, values: dict[str, Any]) -> None:
    connection.execute(
        text(
            "INSERT INTO clothing_item (id, owner_id, source_draft_id, name, category) VALUES (:item, :owner, :draft, 'Saved', 'test')"
        ),
        values,
    )


@contextmanager
def blocked_operation(
    engine: Engine, blocker: Connection, operation: Callable[[Connection], None]
) -> Generator[Future[tuple[str, str | None] | None]]:
    """Observe a real lock wait, with bounded SQL/future timeouts, not a timed guess."""
    pids: Queue[int] = Queue()
    blocker_pid = blocker.execute(text("SELECT pg_backend_pid()")).scalar_one()

    def run() -> tuple[str, str | None] | None:
        try:
            with engine.begin() as connection:
                connection.execute(text("SET LOCAL statement_timeout = '8s'"))
                pids.put(
                    connection.execute(text("SELECT pg_backend_pid()")).scalar_one()
                )
                operation(connection)
        except SQLAlchemyError as error:
            return error.orig.sqlstate, error.orig.diag.constraint_name
        return None

    with ThreadPoolExecutor(max_workers=1) as executor:
        future = executor.submit(run)
        try:
            worker_pid = pids.get(timeout=5)
            deadline = monotonic() + 5
            while monotonic() < deadline:
                if blocker.execute(
                    text("SELECT :blocker = ANY(pg_blocking_pids(:worker))"),
                    {"blocker": blocker_pid, "worker": worker_pid},
                ).scalar_one():
                    break
                assert not future.done(), (
                    "Competing write did not wait for the draft lock"
                )
                sleep(0.01)
            else:
                pytest.fail("Competing write did not reach the expected lock wait")
            yield future
        finally:
            blocker.rollback()
            future.result(timeout=10)


@pytest.mark.parametrize("outcome", ["approve", "reject", "rollback"])
def test_concurrent_insert_waits_for_review_outcome(
    migrated_engine: Engine, committed_draft: dict[str, Any], outcome: str
) -> None:
    with migrated_engine.connect() as first:
        state = "rejected" if outcome == "reject" else "approved"
        first.execute(
            text("UPDATE draft_garment SET review_state = :state WHERE id = :draft"),
            {**committed_draft, "state": state},
        )
        with blocked_operation(
            migrated_engine,
            first,
            lambda connection: insert_item(connection, committed_draft),
        ) as future:
            first.rollback() if outcome == "rollback" else first.commit()
            assert future.result(timeout=10) == (
                None if outcome == "approve" else ("23514", APPROVED)
            )


@pytest.mark.parametrize("commit", [True, False])
def test_concurrent_terminal_transitions(
    migrated_engine: Engine, committed_draft: dict[str, Any], commit: bool
) -> None:
    with migrated_engine.connect() as first:
        first.execute(
            text(
                "UPDATE draft_garment SET review_state = 'approved' WHERE id = :draft"
            ),
            committed_draft,
        )

        def reject(connection: Connection) -> None:
            connection.execute(
                text(
                    "UPDATE draft_garment SET review_state = 'rejected' WHERE id = :draft"
                ),
                committed_draft,
            )

        with blocked_operation(migrated_engine, first, reject) as future:
            first.commit() if commit else first.rollback()
            assert future.result(timeout=10) == (("23514", REVIEW) if commit else None)


@pytest.mark.parametrize("target", ["draft_garment", "upload_photo", "review_edit"])
def test_saving_locks_source_until_commit(
    migrated_engine: Engine, committed_draft: dict[str, Any], target: str
) -> None:
    with migrated_engine.begin() as connection:
        connection.execute(
            text(
                "UPDATE draft_garment SET review_state = 'approved' WHERE id = :draft"
            ),
            committed_draft,
        )
    with migrated_engine.connect() as first:
        insert_item(first, committed_draft)

        def change_source(connection: Connection) -> None:
            if target == "review_edit":
                connection.execute(
                    text(
                        "UPDATE draft_garment SET edited_values = '{\"edit\": true}' WHERE id = :draft"
                    ),
                    committed_draft,
                )
            else:
                key = "draft" if target == "draft_garment" else "upload"
                connection.execute(
                    text(f"DELETE FROM {target} WHERE id = :{key}"), committed_draft
                )

        with blocked_operation(migrated_engine, first, change_source) as future:
            first.commit()
            assert future.result(timeout=10) is None
    with migrated_engine.connect() as connection:
        row = connection.execute(
            text(
                "SELECT owner_id, source_draft_id FROM clothing_item WHERE id = :item"
            ),
            committed_draft,
        ).one()
        assert row == (
            committed_draft["owner"],
            committed_draft["draft"] if target == "review_edit" else None,
        )


@pytest.mark.parametrize("commit", [True, False])
def test_concurrent_source_deletion_before_insert(
    migrated_engine: Engine, committed_draft: dict[str, Any], commit: bool
) -> None:
    with migrated_engine.begin() as connection:
        connection.execute(
            text(
                "UPDATE draft_garment SET review_state = 'approved' WHERE id = :draft"
            ),
            committed_draft,
        )
    with migrated_engine.connect() as first:
        first.execute(
            text("DELETE FROM draft_garment WHERE id = :draft"), committed_draft
        )
        with blocked_operation(
            migrated_engine,
            first,
            lambda connection: insert_item(connection, committed_draft),
        ) as future:
            first.commit() if commit else first.rollback()
            assert future.result(timeout=10) == (
                ("23503", SOURCE_FK) if commit else None
            )


@pytest.mark.parametrize("commit", [True, False])
def test_concurrent_duplicate_source(
    migrated_engine: Engine, committed_draft: dict[str, Any], commit: bool
) -> None:
    with migrated_engine.begin() as connection:
        connection.execute(
            text(
                "UPDATE draft_garment SET review_state = 'approved' WHERE id = :draft"
            ),
            committed_draft,
        )
    with migrated_engine.connect() as first:
        insert_item(first, committed_draft)
        second = {**committed_draft, "item": uuid.uuid4()}
        with blocked_operation(
            migrated_engine, first, lambda connection: insert_item(connection, second)
        ) as future:
            first.commit() if commit else first.rollback()
            assert future.result(timeout=10) == (
                ("23505", UNIQUE_SOURCE) if commit else None
            )
