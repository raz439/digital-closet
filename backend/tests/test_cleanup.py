import os
import time
from datetime import timedelta

from sqlmodel import Session, select

from app import storage
from app.cleanup import ORPHAN_GRACE_SECONDS, run_cleanup
from app.models import ClothingItem, DraftGarment, UploadPhoto, User, get_datetime_utc
from tests.utils.user import create_random_user


def old_file(folder: str) -> str:
    """A file saved before the grace period, as if from an earlier day."""
    path = storage.save_file(folder, b"image", "png")
    past = time.time() - ORPHAN_GRACE_SECONDS - 60
    os.utime(storage.media_path(path), (past, past))
    return path


def exists(path: str) -> bool:
    return storage.media_path(path).exists()


def test_cleanup_deletes_only_old_files_no_record_points_to(db: Session) -> None:
    user: User = create_random_user(db)
    upload = UploadPhoto(
        owner_id=user.id,
        original_file_path=old_file("originals"),
        original_filename="a.jpg",
    )
    db.add(upload)
    db.flush()
    item_files = {"cutout": old_file("items"), "preview": old_file("previews")}
    db.add(
        ClothingItem(
            owner_id=user.id, name="Tee", category="tops", image_paths=item_files
        )
    )

    def draft(state: str, age_days: int) -> tuple[DraftGarment, str]:
        cutout = old_file("drafts")
        row = DraftGarment(
            upload_id=upload.id,
            owner_id=user.id,
            predicted={"category": "tops"},
            model_version="t1",
            cutout_path=cutout,
            created_at=get_datetime_utc() - timedelta(days=age_days),
        )
        db.add(row)
        db.flush()
        if state != "pending":
            row.review_state = state
            db.add(row)
        return row, cutout

    _, rejected_cutout = draft("rejected", 1)
    _, recent_cutout = draft("pending", 1)
    _, forgotten_cutout = draft("pending", 31)
    db.commit()
    orphan = old_file("items")
    new_orphan = storage.save_file("items", b"just saved", "png")

    dry = run_cleanup(db, dry_run=True)
    assert dry.files_deleted >= 3 and dry.cutouts_released >= 2
    assert all(exists(p) for p in (orphan, rejected_cutout, forgotten_cutout))

    report = run_cleanup(db)
    assert report.files_deleted >= 3
    assert not exists(orphan)
    assert not exists(rejected_cutout)
    assert not exists(forgotten_cutout)
    for kept in (
        new_orphan,
        recent_cutout,
        upload.original_file_path,
        *item_files.values(),
    ):
        assert exists(kept)

    db.expire_all()
    cutouts = db.exec(
        select(DraftGarment.cutout_path).where(DraftGarment.upload_id == upload.id)
    ).all()
    assert sorted(c for c in cutouts if c) == [recent_cutout]
    assert run_cleanup(db).cutouts_released == 0
