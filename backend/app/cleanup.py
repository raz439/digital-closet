"""Nightly file cleanup. The worker runs it once a day; to see what it would
delete without deleting anything:

    docker compose exec backend python -m app.cleanup --dry-run

1. A draft keeps its images and its cut-out until it is approved or rejected, or for
   30 days.
2. The pipeline's steps keep their pictures, prompts and answers for 30 days; the
   times, costs and errors stay.
3. Files under MEDIA_ROOT that no record points to are deleted, once they are
   over an hour old: routes save a new file before the database points to it,
   so a younger file may still be on its way in.
"""

import argparse
import logging
import time
from dataclasses import dataclass
from datetime import timedelta

from sqlmodel import Session, col, func, or_, select

from app.core.config import settings
from app.core.db import engine
from app.crud import draft_files
from app.models import (
    ClothingItem,
    DraftGarment,
    PipelineStep,
    StylePhoto,
    UploadPhoto,
    get_datetime_utc,
)

logger = logging.getLogger(__name__)

DRAFT_CUTOUT_DAYS = 30
STEP_CONTENT_DAYS = 30
ORPHAN_GRACE_SECONDS = 3600


@dataclass
class CleanupReport:
    cutouts_released: int = 0
    files_deleted: int = 0
    bytes_freed: int = 0


def release_draft_cutouts(session: Session, *, dry_run: bool) -> list[str]:
    """Forget the images of reviewed drafts and of drafts pending over 30 days;
    their files are then deleted with the other unused files."""
    cutoff = get_datetime_utc() - timedelta(days=DRAFT_CUTOUT_DAYS)
    drafts = session.exec(
        select(DraftGarment).where(
            or_(
                col(DraftGarment.cutout_path).is_not(None),
                col(DraftGarment.garment_path).is_not(None),
            ),
            or_(
                DraftGarment.review_state != "pending",
                col(DraftGarment.created_at) < cutoff,
            ),
        )
    ).all()
    released = [path for draft in drafts for path in draft_files(draft)]
    if not dry_run:
        for draft in drafts:
            draft.cutout_path = draft.garment_path = None
            draft.image_paths = []
            session.add(draft)
        session.commit()
    return released


def release_step_content(session: Session, *, dry_run: bool) -> set[str]:
    """Forget the pictures, prompts and answers of steps over 30 days old."""
    cutoff = get_datetime_utc() - timedelta(days=STEP_CONTENT_DAYS)
    steps = session.exec(
        select(PipelineStep).where(
            col(PipelineStep.started_at) < cutoff,
            or_(
                col(PipelineStep.prompt).is_not(None),
                col(PipelineStep.answer).is_not(None),
                func.cardinality(PipelineStep.input_images) > 0,
                func.cardinality(PipelineStep.output_images) > 0,
            ),
        )
    ).all()
    released = {p for s in steps for p in s.input_images + s.output_images}
    if not dry_run:
        for step in steps:
            step.prompt = step.answer = None
            step.input_images = []
            step.output_images = []
            session.add(step)
        session.commit()
    return released


def referenced_paths(session: Session) -> set[str]:
    paths = set(session.exec(select(UploadPhoto.original_file_path)).all())
    for images in session.exec(
        select(PipelineStep.input_images, PipelineStep.output_images)
    ).all():
        paths.update(*images)
    for draft in session.exec(select(DraftGarment)).all():
        paths.update(draft_files(draft))
    for image_paths in session.exec(select(ClothingItem.image_paths)).all():
        paths.update(p for p in image_paths.values() if isinstance(p, str))
    for files in session.exec(
        select(StylePhoto.image_path, StylePhoto.preview_path)
    ).all():
        paths.update(p for p in files if p is not None)
    return paths


def run_cleanup(session: Session, *, dry_run: bool = False) -> CleanupReport:
    report = CleanupReport()
    released = release_draft_cutouts(session, dry_run=dry_run)
    report.cutouts_released = len(released)
    old_step_images = release_step_content(session, dry_run=dry_run)
    # Read the records before listing files: a file saved after this read is
    # younger than the grace period, so it is never deleted by mistake.
    keep = referenced_paths(session) - set(released) - old_step_images
    too_new = time.time() - ORPHAN_GRACE_SECONDS
    root = settings.MEDIA_ROOT
    for path in root.rglob("*"):
        if not path.is_file() or path.relative_to(root).as_posix() in keep:
            continue
        try:
            stat = path.stat()
        except FileNotFoundError:
            continue  # Another worker's cleanup was faster.
        if stat.st_mtime > too_new:
            continue
        report.files_deleted += 1
        report.bytes_freed += stat.st_size
        if not dry_run:
            path.unlink(missing_ok=True)
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dry-run", action="store_true", help="delete nothing")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO)
    with Session(engine) as session:
        report = run_cleanup(session, dry_run=args.dry_run)
    verb = "would delete" if args.dry_run else "deleted"
    logger.info(
        "%s %s unused files (%.1f MB); %s draft cutouts released",
        verb,
        report.files_deleted,
        report.bytes_freed / 1_000_000,
        report.cutouts_released,
    )


if __name__ == "__main__":
    main()
