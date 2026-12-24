"""Photo uploads and their processing jobs. Each user sees only their own."""

import uuid
from pathlib import PurePath
from typing import Any

from fastapi import APIRouter, HTTPException, UploadFile, status
from sqlmodel import col, select

from app.api.deps import CurrentUser, SessionDep
from app.core.config import settings
from app.models import (
    DraftGarment,
    ProcessingJob,
    ProcessingJobPublic,
    UploadAccepted,
    UploadPhoto,
    UploadPhotoPublic,
)
from app.storage import UploadTooLargeError, clean_photo, delete_file, save_file

router = APIRouter(tags=["uploads"])


def display_filename(filename: str | None) -> str:
    """The name shown back to the user; never used as a path."""
    name = PurePath((filename or "").replace("\\", "/")).name.strip()
    return name[:255] or "photo"


def may_upload(email: str) -> bool:
    allowed = [e.strip().lower() for e in settings.PHOTO_UPLOAD_EMAILS.split(",")]
    return not any(allowed) or email.lower() in allowed


@router.post(
    "/photo-uploads/",
    response_model=UploadAccepted,
    status_code=status.HTTP_202_ACCEPTED,
)
def upload_photo(
    session: SessionDep, current_user: CurrentUser, file: UploadFile
) -> Any:
    """Save a photo and queue one processing job for it."""
    if not may_upload(current_user.email):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Adding pieces from a photo is not open to all accounts yet",
        )
    # A sync route runs in a worker thread, so image decoding never blocks others.
    data = file.file.read(settings.MAX_UPLOAD_BYTES + 1)
    try:
        cleaned, extension = clean_photo(data)
    except UploadTooLargeError:
        megabytes = settings.MAX_UPLOAD_BYTES // (1024 * 1024)
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"The photo is larger than {megabytes} MB",
        )
    path = save_file("originals", cleaned, extension)
    try:
        upload = UploadPhoto(
            owner_id=current_user.id,
            original_file_path=path,
            original_filename=display_filename(file.filename),
        )
        # One job per upload; a photo with several garments gives several drafts.
        job = ProcessingJob(owner_id=current_user.id, upload_id=upload.id)
        session.add(upload)
        session.flush()
        session.add(job)
        session.commit()
    except Exception:
        session.rollback()
        delete_file(path)
        raise
    return UploadAccepted(upload_id=upload.id, job_id=job.id)


@router.get("/photo-uploads/{upload_id}", response_model=UploadPhotoPublic)
def read_upload(
    session: SessionDep, current_user: CurrentUser, upload_id: uuid.UUID
) -> Any:
    upload = session.exec(
        select(UploadPhoto).where(
            UploadPhoto.id == upload_id, UploadPhoto.owner_id == current_user.id
        )
    ).first()
    if upload is None:
        raise HTTPException(status_code=404, detail="Upload not found")
    job_id = session.exec(
        select(ProcessingJob.id).where(
            ProcessingJob.upload_id == upload.id,
            ProcessingJob.owner_id == current_user.id,
        )
    ).first()
    return UploadPhotoPublic(
        id=upload.id,
        original_filename=upload.original_filename,
        created_at=upload.created_at,
        job_id=job_id,
    )


@router.get("/jobs/{job_id}", response_model=ProcessingJobPublic)
def read_job(session: SessionDep, current_user: CurrentUser, job_id: uuid.UUID) -> Any:
    job = session.exec(
        select(ProcessingJob).where(
            ProcessingJob.id == job_id, ProcessingJob.owner_id == current_user.id
        )
    ).first()
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found")
    draft_ids = session.exec(
        select(DraftGarment.id)
        .where(
            DraftGarment.upload_id == job.upload_id,
            DraftGarment.owner_id == current_user.id,
        )
        .order_by(col(DraftGarment.created_at), col(DraftGarment.id))
    ).all()
    return ProcessingJobPublic(
        id=job.id,
        upload_id=job.upload_id,
        status=job.status,
        step=job.step,
        error=job.error,
        draft_ids=list(draft_ids),
    )
