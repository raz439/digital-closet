"""Draft garments found in uploaded photos. The user edits a draft, then
approves it into the closet or rejects it. Each user sees only their own."""

import uuid
from typing import Any, Literal

from fastapi import APIRouter, HTTPException
from fastapi.exceptions import RequestValidationError
from pydantic import ValidationError
from sqlmodel import col, func, select

from app.api.deps import CurrentUser, SessionDep
from app.api.routes.items import check_taxonomy
from app.core.media_links import signed_url
from app.models import (
    ClothingItem,
    ClothingItemCreate,
    ClothingItemPublic,
    ClothingItemUpdate,
    DraftGarment,
    DraftPublic,
    DraftsPublic,
    UploadPhoto,
)
from app.storage import delete_file, media_path, save_file, save_preview

router = APIRouter(prefix="/drafts", tags=["drafts"])

ITEM_FIELDS = tuple(ClothingItemCreate.model_fields)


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
        created_at=draft.created_at,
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
