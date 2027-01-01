"""Draft garments found in uploaded photos. The user edits a draft or asks for another
image of it, then approves it into the closet or rejects it. Each user sees only their
own."""

import logging
import uuid
from collections.abc import Generator
from contextlib import contextmanager
from typing import Any, Literal

from fastapi import APIRouter, HTTPException
from fastapi.exceptions import RequestValidationError
from PIL import Image
from pydantic import ValidationError
from sqlmodel import col, func, select

from app import trace
from app.api.deps import CurrentUser, SessionDep
from app.api.routes.items import check_taxonomy
from app.api.routes.uploads import may_upload
from app.core.db import engine
from app.core.errors import FieldValidationError
from app.core.media_links import signed_url
from app.models import (
    ClothingItem,
    ClothingItemCreate,
    ClothingItemPublic,
    ClothingItemUpdate,
    DraftGarment,
    DraftImageChoice,
    DraftPublic,
    DraftsPublic,
    ProcessingJob,
    UploadPhoto,
)
from app.stages.catalog_image import make_catalog_image
from app.stages.contract import Garment
from app.stages.run import CATALOG_WARNING
from app.storage import (
    delete_file,
    media_path,
    save_cutout,
    save_file,
    save_preview,
)
from app.taxonomy import get_taxonomy
from app.worker import StepRecorder, lock_key

router = APIRouter(prefix="/drafts", tags=["drafts"])

logger = logging.getLogger(__name__)

ITEM_FIELDS = tuple(ClothingItemCreate.model_fields)
# For one garment, with the first one: each image costs money.
MAX_IMAGES = 5


def draft_values(draft: DraftGarment) -> dict[str, Any]:
    predicted = {k: v for k, v in draft.predicted.items() if k in ITEM_FIELDS}
    return predicted | draft.edited_values


def item_id_for(session: SessionDep, draft: DraftGarment) -> uuid.UUID | None:
    if draft.review_state != "approved":
        return None
    return session.exec(
        select(ClothingItem.id).where(
            ClothingItem.source_draft_id == draft.id,
            ClothingItem.owner_id == draft.owner_id,
        )
    ).first()


def image_path_for(session: SessionDep, draft: DraftGarment) -> str | None:
    if draft.cutout_path is not None:
        return draft.cutout_path
    return session.exec(
        select(UploadPhoto.original_file_path).where(
            UploadPhoto.id == draft.upload_id, UploadPhoto.owner_id == draft.owner_id
        )
    ).first()


def to_public(session: SessionDep, draft: DraftGarment) -> DraftPublic:
    return build_public(
        draft, item_id_for(session, draft), image_path_for(session, draft)
    )


def build_public(
    draft: DraftGarment, item_id: uuid.UUID | None, image_path: str | None
) -> DraftPublic:
    warnings = draft.predicted.get("warnings")
    return DraftPublic(
        id=draft.id,
        upload_id=draft.upload_id,
        review_state=draft.review_state,
        values=draft_values(draft),
        predicted=draft.predicted,
        edited_values=draft.edited_values,
        warnings=[str(w) for w in warnings] if isinstance(warnings, list) else [],
        model_version=draft.model_version,
        item_id=item_id,
        image_url=signed_url(image_path) if image_path else None,
        image_urls=[signed_url(path) for path in draft.image_paths],
        image_number=draft.image_number,
        can_make_image=can_make_image(draft),
        created_at=draft.created_at,
    )


def can_make_image(draft: DraftGarment) -> bool:
    return (
        draft.review_state == "pending"
        and draft.garment_path is not None
        and len(draft.image_paths) < MAX_IMAGES
    )


def get_draft_or_404(
    session: SessionDep,
    current_user: CurrentUser,
    draft_id: uuid.UUID,
    *,
    lock: bool = False,
) -> DraftGarment:
    statement = select(DraftGarment).where(
        DraftGarment.id == draft_id, DraftGarment.owner_id == current_user.id
    )
    if lock:
        # Two approvals at once: the second waits, then sees the draft approved.
        statement = statement.with_for_update()
    draft = session.exec(statement).first()
    if draft is None:
        raise HTTPException(status_code=404, detail="Draft not found")
    return draft


def require_pending(draft: DraftGarment) -> None:
    if draft.review_state != "pending":
        raise HTTPException(
            status_code=409, detail=f"This draft is already {draft.review_state}"
        )


@router.get("/", response_model=DraftsPublic)
def read_drafts(
    session: SessionDep,
    current_user: CurrentUser,
    upload_id: uuid.UUID | None = None,
    review_state: Literal["pending", "approved", "rejected"] | None = None,
) -> Any:
    """List the current user's drafts, oldest first."""
    conditions = [col(DraftGarment.owner_id) == current_user.id]
    if upload_id is not None:
        conditions.append(col(DraftGarment.upload_id) == upload_id)
    if review_state is not None:
        conditions.append(col(DraftGarment.review_state) == review_state)
    count = session.exec(
        select(func.count()).select_from(DraftGarment).where(*conditions)
    ).one()
    drafts = session.exec(
        select(DraftGarment)
        .where(*conditions)
        .order_by(col(DraftGarment.created_at), col(DraftGarment.id))
    ).all()
    # Two queries for the whole page instead of two for each draft.
    item_ids = dict(
        session.exec(
            select(ClothingItem.source_draft_id, ClothingItem.id).where(
                ClothingItem.owner_id == current_user.id,
                col(ClothingItem.source_draft_id).in_([d.id for d in drafts]),
            )
        ).all()
    )
    photo_paths = dict(
        session.exec(
            select(UploadPhoto.id, UploadPhoto.original_file_path).where(
                UploadPhoto.owner_id == current_user.id,
                col(UploadPhoto.id).in_({d.upload_id for d in drafts}),
            )
        ).all()
    )
    data = [
        build_public(
            d,
            item_ids.get(d.id) if d.review_state == "approved" else None,
            d.cutout_path or photo_paths.get(d.upload_id),
        )
        for d in drafts
    ]
    return DraftsPublic(data=data, count=count)


@router.get("/{draft_id}", response_model=DraftPublic)
def read_draft(
    session: SessionDep, current_user: CurrentUser, draft_id: uuid.UUID
) -> Any:
    return to_public(session, get_draft_or_404(session, current_user, draft_id))


@router.patch("/{draft_id}", response_model=DraftPublic)
def update_draft(
    session: SessionDep,
    current_user: CurrentUser,
    draft_id: uuid.UUID,
    changes: ClothingItemUpdate,
) -> Any:
    """Save the user's edits. Values are checked against the taxonomy on approve,
    so a half-edited draft can be saved."""
    draft = get_draft_or_404(session, current_user, draft_id, lock=True)
    require_pending(draft)
    draft.edited_values = draft.edited_values | changes.model_dump(exclude_unset=True)
    session.add(draft)
    session.commit()
    session.refresh(draft)
    return to_public(session, draft)


@router.post("/{draft_id}/approve", response_model=ClothingItemPublic)
def approve_draft(
    session: SessionDep, current_user: CurrentUser, draft_id: uuid.UUID
) -> Any:
    """Add the draft to the closet. Approving again returns the same item."""
    draft = get_draft_or_404(session, current_user, draft_id, lock=True)
    if draft.review_state == "approved":
        item = session.exec(
            select(ClothingItem).where(
                ClothingItem.source_draft_id == draft.id,
                ClothingItem.owner_id == current_user.id,
            )
        ).first()
        if item is not None:
            return item
        # The item was deleted from the closet; approving cannot bring it back.
        raise HTTPException(status_code=409, detail="This draft is already approved")
    require_pending(draft)
    try:
        values = ClothingItemCreate.model_validate(draft_values(draft))
    except ValidationError as error:
        raise RequestValidationError(error.errors())
    check_taxonomy(values.model_dump())

    # The item gets its own copy of the image, so deleting the upload or the
    # item never removes a file the other still uses.
    source = image_path_for(session, draft)
    kind = "cutout" if draft.cutout_path else "photo"
    image_paths: dict[str, str] = {}
    if source is not None and media_path(source).is_file():
        image_paths[kind] = save_file(
            "items", media_path(source).read_bytes(), source.rsplit(".")[-1]
        )
        preview = save_preview(image_paths[kind])
        if preview:
            image_paths["preview"] = preview

    item = ClothingItem.model_validate(
        values,
        update={
            "owner_id": current_user.id,
            "source_draft_id": draft.id,
            "image_paths": image_paths,
        },
    )
    try:
        # The database accepts the item only once its source draft is approved.
        draft.review_state = "approved"
        session.add(draft)
        session.flush()
        session.add(item)
        session.commit()
    except Exception:
        session.rollback()
        for path in image_paths.values():
            delete_file(path)
        raise
    session.refresh(item)
    return item


@router.post("/{draft_id}/reject", response_model=DraftPublic)
def reject_draft(
    session: SessionDep, current_user: CurrentUser, draft_id: uuid.UUID
) -> Any:
    """Reject the draft; it never becomes an item. Rejecting again is fine."""
    draft = get_draft_or_404(session, current_user, draft_id, lock=True)
    if draft.review_state != "rejected":
        require_pending(draft)
        draft.review_state = "rejected"
        session.add(draft)
        session.commit()
        session.refresh(draft)
    return to_public(session, draft)


@contextmanager
def one_image_at_a_time(draft_id: uuid.UUID) -> Generator[None]:
    """Refuse a second image of the same draft while one is being made, so that a double
    press or a second tab never pays twice. PostgreSQL drops the lock if we crash."""
    key = lock_key(draft_id)
    with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as lock:
        if not lock.scalar(select(func.pg_try_advisory_lock(key))):
            raise HTTPException(
                status_code=409, detail="Another image of this piece is being made"
            )
        try:
            yield
        finally:
            lock.execute(select(func.pg_advisory_unlock(key)))


def saved_garment(session: SessionDep, draft: DraftGarment) -> Garment:
    """The garment as the pipeline found it, with the user's correction of its category
    and type. The draft must have a garment_path."""
    upload = session.exec(
        select(UploadPhoto).where(
            UploadPhoto.id == draft.upload_id, UploadPhoto.owner_id == draft.owner_id
        )
    ).one()
    with Image.open(media_path(draft.garment_path or "")) as image:
        image.load()
    with Image.open(media_path(upload.original_file_path)) as original:
        original.load()
    # Edits are checked only on approve, so these may not fit the taxonomy.
    categories = get_taxonomy().categories
    category = str(draft_values(draft).get("category"))
    if category not in categories:
        category = draft.predicted["category"]
    box = None
    if draft.garment_box is not None:
        left, top, right, bottom = draft.garment_box
        box = (left, top, right, bottom)
    garment_type = None
    if draft.garment_type is not None:
        types = categories[category].types
        wanted = (draft.edited_values.get("type"), draft.garment_type)
        garment_type = next((t for t in wanted if t in types), None)
    return Garment(
        image=image,
        category=category,
        model_version=draft.model_version,
        original=original,
        box=box,
        type=garment_type,
    )


def step_recorder(session: SessionDep, draft: DraftGarment) -> tuple[StepRecorder, int]:
    """Saves the steps for the admin panel, next to the photo's other steps, and the
    garment's number in the photo: the worker makes the drafts in the garments' order."""
    attempts = session.exec(
        select(ProcessingJob.attempts).where(ProcessingJob.upload_id == draft.upload_id)
    ).one()
    ids = session.exec(
        select(DraftGarment.id)
        .where(DraftGarment.upload_id == draft.upload_id)
        .order_by(col(DraftGarment.created_at), col(DraftGarment.id))
    ).all()
    return StepRecorder(draft.upload_id, attempts), ids.index(draft.id)


@router.post("/{draft_id}/images", response_model=DraftPublic)
def make_another_image(
    session: SessionDep, current_user: CurrentUser, draft_id: uuid.UUID
) -> Any:
    """Make another catalog image of the garment and choose it. The model draws a
    different one each time. The earlier images stay, because the new one can be worse,
    and so do the details. The user waits about half a minute for the answer."""
    if not may_upload(current_user.email):
        raise HTTPException(
            status_code=403, detail="Making images is not open to all accounts yet"
        )
    get_draft_or_404(session, current_user, draft_id)
    with one_image_at_a_time(draft_id):
        # Read inside the lock: another request may have just added an image.
        session.expire_all()
        draft = get_draft_or_404(session, current_user, draft_id)
        require_pending(draft)
        if not can_make_image(draft):
            raise HTTPException(
                status_code=409, detail="No more images can be made of this piece"
            )
        garment = saved_garment(session, draft)
        recorder, number = step_recorder(session, draft)
        session.commit()  # No open transaction while the model works.
        try:
            with trace.recording(recorder), trace.garment(number):
                catalog = make_catalog_image(garment)
        except Exception:
            logger.exception("another image of draft %s could not be made", draft_id)
            raise HTTPException(
                status_code=503, detail="The image could not be made. Try again"
            )
        path = save_cutout(catalog.image)
        try:
            draft = get_draft_or_404(session, current_user, draft_id, lock=True)
            require_pending(draft)  # Approved meanwhile, such as in another tab.
            draft.image_paths = [*draft.image_paths, path]
            draft.image_number = len(draft.image_paths) - 1
            draft.cutout_path = path
            warnings = draft.predicted.get("warnings") or []
            draft.predicted = draft.predicted | {
                "warnings": [w for w in warnings if w != CATALOG_WARNING]
            }
            session.add(draft)
            session.commit()
        except Exception:
            session.rollback()
            delete_file(path)
            raise
    session.refresh(draft)
    return to_public(session, draft)


@router.put("/{draft_id}/image", response_model=DraftPublic)
def choose_image(
    session: SessionDep,
    current_user: CurrentUser,
    draft_id: uuid.UUID,
    choice: DraftImageChoice,
) -> Any:
    """Choose which of the images made for the garment goes into the closet."""
    draft = get_draft_or_404(session, current_user, draft_id, lock=True)
    require_pending(draft)
    if choice.number >= len(draft.image_paths):
        raise FieldValidationError({"number": "There is no image with this number"})
    draft.image_number = choice.number
    draft.cutout_path = draft.image_paths[choice.number]
    session.add(draft)
    session.commit()
    session.refresh(draft)
    return to_public(session, draft)
