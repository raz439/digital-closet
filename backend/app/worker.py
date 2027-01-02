"""Processes photo jobs from the processing_job table. Run several workers
safely: each claims a job with FOR UPDATE SKIP LOCKED."""

import logging
import signal
import time
import uuid
from collections.abc import Generator
from contextlib import contextmanager
from datetime import timedelta

from PIL import Image
from sqlalchemy.orm import aliased
from sqlmodel import Session, col, func, select

from app import trace
from app.cleanup import run_cleanup
from app.core.db import engine
from app.models import (
    DraftGarment,
    PipelineStep,
    ProcessingJob,
    UploadPhoto,
    get_datetime_utc,
)
from app.pipeline import process_photo
from app.stages.contract import DraftResult
from app.storage import media_path, save_cutout, save_step_image

logger = logging.getLogger(__name__)

MAX_ATTEMPTS = 3
STUCK_AFTER = timedelta(minutes=10)
POLL_SECONDS = 2
SWEEP_SECONDS = 60
# The file cleanup runs when the worker starts and then once a day.
CLEANUP_SECONDS = 24 * 3600
FAILED_MESSAGE = "We could not process this photo. Try uploading it again."


def lock_key(job_id: uuid.UUID) -> int:
    return job_id.int % 2**63  # PostgreSQL's lock numbers have 64 bits.


@contextmanager
def held(job_id: uuid.UUID) -> Generator[None]:
    """Hold a database lock on the job while its photo is processed, so the other
    workers can tell a slow photo from a crashed worker: PostgreSQL drops the lock
    when this process ends."""
    key = lock_key(job_id)
    with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as lock:
        lock.execute(select(func.pg_advisory_lock(key)))
        try:
            yield
        finally:
            lock.execute(select(func.pg_advisory_unlock(key)))


def requeue_stuck_jobs(session: Session) -> int:
    """Put back jobs left in processing for over 10 minutes by a worker that crashed.
    A photo that is only slow stays: starting it again would pay for it twice."""
    cutoff = get_datetime_utc() - STUCK_AFTER
    jobs = session.exec(
        select(ProcessingJob)
        .where(
            ProcessingJob.status == "processing",
            col(ProcessingJob.started_at) < cutoff,
        )
        .with_for_update(skip_locked=True)
    ).all()
    stuck = [
        job
        for job in jobs
        if session.scalar(select(func.pg_try_advisory_xact_lock(lock_key(job.id))))
    ]
    for job in stuck:
        retry_or_fail(job)
        session.add(job)
    session.commit()
    return len(stuck)


def retry_or_fail(job: ProcessingJob) -> None:
    if job.attempts < MAX_ATTEMPTS:
        job.status = "queued"
        job.started_at = None
        job.finished_at = None
    else:
        job.status = "failed"
        job.finished_at = get_datetime_utc()
        job.error = FAILED_MESSAGE
    job.step = None


def claim_next_job(session: Session) -> ProcessingJob | None:
    """Take the next queued job and mark it processing. Users take turns: first the one
    whose last photo started longest ago, so many photos of one user never hold up
    another's. Each user's own photos go from oldest to newest."""
    same_owner = aliased(ProcessingJob)
    last_turn = (
        select(func.max(same_owner.started_at))
        .where(same_owner.owner_id == ProcessingJob.owner_id)
        .scalar_subquery()
    )
    job = session.exec(
        select(ProcessingJob)
        .join(UploadPhoto, col(UploadPhoto.id) == col(ProcessingJob.upload_id))
        .where(ProcessingJob.status == "queued")
        .order_by(
            last_turn.asc().nulls_first(),
            col(UploadPhoto.created_at),
            col(ProcessingJob.id),
        )
        .limit(1)
        .with_for_update(skip_locked=True, of=ProcessingJob)
    ).first()
    if job is None:
        return None
    job.status = "processing"
    job.attempts += 1
    job.started_at = get_datetime_utc()
    job.step = "finding garments"
    job.error = None
    session.add(job)
    session.commit()
    return job


class StepRecorder:
    """Saves the pipeline's steps for the admin panel. Each one gets its own
    transaction, so the steps of a failed attempt are kept, and so the threads that make
    the catalog images can save theirs at the same time."""

    def __init__(self, upload_id: uuid.UUID, attempt: int) -> None:
        self.upload_id = upload_id
        self.attempt = attempt
        # Keeps the images, so that a picture used by several steps is saved once.
        self.saved: list[tuple[Image.Image, str]] = []

    def __call__(self, step: trace.Step) -> None:
        row = PipelineStep(
            upload_id=self.upload_id,
            attempt=self.attempt,
            garment=step.garment,
            name=step.name,
            model=step.model,
            prompt=step.prompt,
            answer=step.answer,
            input_images=[self.image_path(image) for image in step.inputs],
            output_images=[self.image_path(image) for image in step.outputs],
            error=step.error,
            started_at=step.started_at,
            seconds=step.seconds,
            cost_usd=step.cost_usd,
        )
        with Session(engine) as session:
            session.add(row)
            session.commit()

    def image_path(self, image: Image.Image) -> str:
        for saved, path in self.saved:
            if saved is image:
                return path
        path = save_step_image(image)
        self.saved.append((image, path))
        return path


def save_images(result: DraftResult) -> tuple[str | None, str | None]:
    """Save the draft's image and the cut-out it was made from. They are one file when
    the catalog image failed."""
    image_path = save_cutout(result.image) if result.image else None
    if result.garment is None:
        return image_path, None
    if result.garment.image is result.image:
        return image_path, image_path
    return image_path, save_cutout(result.garment.image)


def run_job(session: Session, job: ProcessingJob) -> None:
    """Run the pipeline outside any transaction, then save all drafts and the
    job's new status together."""
    job_id = job.id
    upload = session.exec(
        select(UploadPhoto).where(
            UploadPhoto.id == job.upload_id, UploadPhoto.owner_id == job.owner_id
        )
    ).one()
    photo = media_path(upload.original_file_path)
    recorder = StepRecorder(upload.id, job.attempts)
    session.commit()
    try:
        with trace.recording(recorder):
            results = process_photo(photo)
        # If the job fails after this, the nightly cleanup deletes the files.
        files = [save_images(result) for result in results]
    except Exception:
        logger.exception("job %s failed on attempt %s", job_id, job.attempts)
        session.rollback()
        job = session.get_one(ProcessingJob, job_id)
        retry_or_fail(job)
        session.add(job)
        session.commit()
        return
    for result, (image_path, garment_path) in zip(results, files, strict=True):
        garment = result.garment
        session.add(
            DraftGarment(
                upload_id=job.upload_id,
                owner_id=job.owner_id,
                predicted=result.predicted | {"warnings": result.warnings},
                model_version=result.model_version,
                cutout_path=image_path,
                image_paths=[image_path] if image_path else [],
                garment_path=garment_path,
                garment_box=list(garment.box) if garment and garment.box else None,
                garment_type=garment.type if garment else None,
            )
        )
    job.status = "ready_for_review"
    job.step = None
    job.finished_at = get_datetime_utc()
    session.add(job)
    session.commit()
    logger.info("job %s ready with %s drafts", job_id, len(results))


def run_next_job() -> bool:
    """Process one queued job; False when there was none."""
    with Session(engine) as session:
        job = claim_next_job(session)
        if job is None:
            return False
        with held(job.id):
            run_job(session, job)
        return True


def run_nightly_cleanup() -> None:
    """Delete unused image files; a failure is logged and never stops the worker."""
    try:
        with Session(engine) as session:
            report = run_cleanup(session)
        logger.info(
            "cleanup deleted %s unused files; %s draft cutouts released",
            report.files_deleted,
            report.cutouts_released,
        )
    except Exception:
        logger.exception("file cleanup failed")


def main() -> None:
    """Requeue stuck jobs on startup and every minute, so a job left behind by a
    crashed worker that restarted quickly is still picked up again. Clean up
    unused files on startup and once a day. When told to stop, as on every deploy,
    finish the current photo first: a cut-off photo starts again from the beginning,
    and its catalog images are paid for twice."""
    logging.basicConfig(level=logging.INFO)
    stopping = False

    def stop(*_: object) -> None:
        nonlocal stopping
        stopping = True

    signal.signal(signal.SIGTERM, stop)
    logger.info("worker started")
    next_sweep = next_cleanup = time.monotonic()
    while not stopping:
        if time.monotonic() >= next_cleanup:
            run_nightly_cleanup()
            next_cleanup = time.monotonic() + CLEANUP_SECONDS
        if time.monotonic() >= next_sweep:
            with Session(engine) as session:
                requeued = requeue_stuck_jobs(session)
            if requeued:
                logger.info("requeued %s stuck jobs", requeued)
            next_sweep = time.monotonic() + SWEEP_SECONDS
        if not run_next_job():
            time.sleep(POLL_SECONDS)
    logger.info("worker stopped")


if __name__ == "__main__":
    main()
