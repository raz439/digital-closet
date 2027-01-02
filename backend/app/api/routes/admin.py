"""The admin panel: what the pipeline did with every user's photos. Admins only."""

import uuid
from collections import defaultdict
from collections.abc import Sequence
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, col, func, or_, select, true

from app.api.deps import SessionDep, get_current_active_superuser
from app.core.media_links import signed_url
from app.models import (
    AdminDay,
    AdminGarment,
    AdminPhoto,
    AdminPhotoDetail,
    AdminPhotos,
    AdminStep,
    AdminStepTotals,
    AdminTotals,
    AdminUser,
    DraftGarment,
    PipelineStep,
    ProcessingJob,
    UploadPhoto,
    User,
)

router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    dependencies=[Depends(get_current_active_superuser)],
)

NEWEST_PHOTOS = 200
# Days in the totals start at midnight where the team is.
TIMEZONE = "Asia/Jerusalem"
# The step with every garment's cut-out. The second name is for a garment service that
# did not report its own model calls.
CUT_OUT_STEPS = ("cut_out_garments", "find_garments")


def user_name(user: User) -> str:
    return user.full_name or user.email


def garment_images(steps: Sequence[PipelineStep]) -> list[list[str]]:
    """The pictures of each garment in the last attempt, oldest first, like the draft's
    own images: its catalog image, or else its cut-out, which is what the user gets then,
    and the other images that the user asked for."""
    cutouts: list[str] = []
    made: dict[int, list[PipelineStep]] = defaultdict(list)
    for step in steps:
        if step.name in CUT_OUT_STEPS:
            cutouts = step.output_images
        elif step.name == "make_catalog_image" and step.garment is not None:
            made[step.garment].append(step)
    return [
        ([] if made[number] and made[number][0].output_images else [cutout])
        + [path for step in made[number] for path in step.output_images]
        for number, cutout in enumerate(cutouts)
    ]


def asked_later(step: PipelineStep, job: ProcessingJob) -> bool:
    """Whether the step made another image for the user, after the photo was done."""
    return job.finished_at is not None and step.started_at > job.finished_at


def in_order(steps: Sequence[PipelineStep], job: ProcessingJob) -> list[PipelineStep]:
    """Each garment's steps together, because the garments of a photo overlap in time.
    The images that the user asked for later come last, in the order they were made."""

    def place(step: PipelineStep) -> tuple[bool, int, int]:
        if asked_later(step, job):
            return True, 0, 0
        return False, step.attempt, -1 if step.garment is None else step.garment

    return sorted(steps, key=place)


def interrupted_tries(job: ProcessingJob, steps: Sequence[PipelineStep]) -> list[int]:
    """The tries that ended early although no step failed. A step is saved when it
    ends, so the one that was cut off is missing."""
    if not steps:
        return []  # Such as a photo older than the recording.
    # Only finding the garments can fail a try, and its last step then has the error.
    # Errors before it, and those of a single garment, are survived.
    last_error = {step.attempt: step.error for step in steps if step.garment is None}
    ended = job.attempts + (job.status in ("queued", "failed"))
    return [number for number in range(1, ended) if last_error.get(number) is None]


def read_photos(
    session: Session, uploads: Sequence[UploadPhoto]
) -> list[tuple[AdminPhoto, list[PipelineStep]]]:
    """Each photo with its steps in order. A few queries for all of them together."""
    ids = [upload.id for upload in uploads]
    owners = {
        user.id: user_name(user)
        for user in session.exec(
            select(User).where(col(User.id).in_({u.owner_id for u in uploads}))
        )
    }
    jobs = {
        job.upload_id: job
        for job in session.exec(
            select(ProcessingJob).where(col(ProcessingJob.upload_id).in_(ids))
        )
    }
    steps: dict[uuid.UUID, list[PipelineStep]] = defaultdict(list)
    for step in session.exec(
        select(PipelineStep)
        .where(col(PipelineStep.upload_id).in_(ids))
        .order_by(col(PipelineStep.started_at))
    ):
        steps[step.upload_id].append(step)
    drafts: dict[uuid.UUID, list[DraftGarment]] = defaultdict(list)
    # The worker makes the drafts in the garments' order.
    for draft in session.exec(
        select(DraftGarment)
        .where(col(DraftGarment.upload_id).in_(ids))
        .order_by(col(DraftGarment.created_at), col(DraftGarment.id))
    ):
        drafts[draft.upload_id].append(draft)
    return [
        (
            photo_summary(
                upload,
                owners[upload.owner_id],
                jobs[upload.id],
                steps[upload.id],
                drafts[upload.id],
            ),
            steps[upload.id],
        )
        for upload in uploads
    ]


def photo_summary(
    upload: UploadPhoto,
    owner: str,
    job: ProcessingJob,
    steps: Sequence[PipelineStep],
    drafts: Sequence[DraftGarment],
) -> AdminPhoto:
    last = [step for step in steps if step.attempt == job.attempts]
    choices = garment_images(last)
    if len(choices) == len(drafts):
        images: list[str | None] = [
            paths[min(draft.image_number, len(paths) - 1)]
            for paths, draft in zip(choices, drafts, strict=True)
        ]
    else:
        images = [draft.cutout_path for draft in drafts]
    # The first step always gets the whole photo, and keeps a small copy of it.
    first = steps[0].input_images if steps else []
    photo = first[0] if first else upload.original_file_path
    seconds = None
    # Another image does not change how long the photo took or how it ended.
    processing = [step for step in steps if not asked_later(step, job)]
    if processing:
        end = max(s.started_at.timestamp() + s.seconds for s in processing)
        seconds = end - steps[0].started_at.timestamp()
    return AdminPhoto(
        id=upload.id,
        owner=owner,
        created_at=upload.created_at,
        status=job.status,
        attempts=job.attempts,
        error=job.error,
        photo_url=signed_url(photo),
        garments=[
            AdminGarment(
                name=draft.predicted.get("name") or "",
                category=draft.predicted.get("category"),
                type=draft.predicted.get("type"),
                colors=draft.predicted.get("colors") or [],
                warnings=draft.predicted.get("warnings") or [],
                image_url=signed_url(image) if image else None,
                review_state=draft.review_state,
            )
            for draft, image in zip(drafts, images, strict=True)
        ],
        failed_steps=[
            step.name for step in last if step.error and not asked_later(step, job)
        ],
        interrupted=interrupted_tries(job, steps),
        ai_calls=sum(s.model is not None for s in steps) if steps else None,
        seconds=seconds,
        cost_usd=sum(s.cost_usd or 0 for s in steps) if steps else None,
    )


@router.get("/users", response_model=list[AdminUser])
def read_photo_users(session: SessionDep) -> Any:
    """The users who have uploaded a photo, by name."""
    users = session.exec(
        select(User).where(col(User.id).in_(select(UploadPhoto.owner_id)))
    ).all()
    return sorted(
        (AdminUser(id=u.id, name=user_name(u), email=u.email) for u in users),
        key=lambda user: (user.name.casefold(), user.email),
    )


@router.get("/photos", response_model=AdminPhotos)
def read_all_photos(session: SessionDep, owner_id: uuid.UUID | None = None) -> Any:
    """The newest photos of all users, or of one; count is how many there are."""
    chosen = col(UploadPhoto.owner_id) == owner_id if owner_id else true()
    uploads = session.exec(
        select(UploadPhoto)
        .where(chosen)
        .order_by(col(UploadPhoto.created_at).desc())
        .limit(NEWEST_PHOTOS)
    ).all()
    count = session.exec(
        select(func.count()).select_from(UploadPhoto).where(chosen)
    ).one()
    return AdminPhotos(
        data=[photo for photo, _ in read_photos(session, uploads)], count=count
    )


@router.get("/photos/{upload_id}", response_model=AdminPhotoDetail)
def read_photo(session: SessionDep, upload_id: uuid.UUID) -> Any:
    """One photo with every step, garment by garment."""
    upload = session.get(UploadPhoto, upload_id)
    if upload is None:
        raise HTTPException(status_code=404, detail="Photo not found")
    [(photo, steps)] = read_photos(session, [upload])
    job = session.exec(
        select(ProcessingJob).where(ProcessingJob.upload_id == upload_id)
    ).one()
    return AdminPhotoDetail(
        **photo.model_dump(),
        steps=[
            AdminStep.model_validate(
                step,
                update={
                    "another_image": asked_later(step, job),
                    "input_urls": [signed_url(path) for path in step.input_images],
                    "output_urls": [signed_url(path) for path in step.output_images],
                },
            )
            for step in in_order(steps, job)
        ],
    )


@router.get("/totals", response_model=AdminTotals)
def read_totals(session: SessionDep, owner_id: uuid.UUID | None = None) -> Any:
    """Time, cost and failures of all recorded steps, or of one user's. Deleting an
    account deletes its photos and steps, so they are not in the totals."""
    photos = select(UploadPhoto.id).where(UploadPhoto.owner_id == owner_id)
    chosen = col(PipelineStep.upload_id).in_(photos) if owner_id else true()
    seconds = col(PipelineStep.seconds)
    cost = func.coalesce(func.sum(PipelineStep.cost_usd), 0)
    name, model = col(PipelineStep.name), col(PipelineStep.model)
    # Session.exec has no types for more than four columns.
    steps = (
        session.connection()
        .execute(
            select(name, model, func.count(), func.count(col(PipelineStep.error)))
            .add_columns(func.sum(seconds), func.max(seconds), cost)
            .where(chosen)
            .group_by(name, model)
            .order_by(func.sum(seconds).desc())
        )
        .all()
    )
    start = func.extract("epoch", col(PipelineStep.started_at))
    photo_seconds = session.exec(
        select(func.max(start + seconds) - func.min(start))
        .join(
            ProcessingJob, col(ProcessingJob.upload_id) == col(PipelineStep.upload_id)
        )
        .where(
            chosen,
            # Without the images that users asked for later.
            or_(
                col(ProcessingJob.finished_at).is_(None),
                col(PipelineStep.started_at) <= col(ProcessingJob.finished_at),
            ),
        )
        .group_by(col(PipelineStep.upload_id))
    ).all()
    day = func.date(func.timezone(TIMEZONE, PipelineStep.started_at))
    days = session.exec(
        select(day, cost).where(chosen).group_by(day).order_by(day)
    ).all()
    return AdminTotals(
        photos=len(photo_seconds),
        average_seconds=float(sum(photo_seconds)) / max(1, len(photo_seconds)),
        steps=[
            AdminStepTotals(
                name=step,
                model=used,
                runs=runs,
                failed=failed,
                seconds=total,
                slowest=slowest,
                cost_usd=spent,
            )
            for step, used, runs, failed, total, slowest, spent in steps
        ],
        days=[AdminDay(day=when, cost_usd=spent) for when, spent in days],
    )
