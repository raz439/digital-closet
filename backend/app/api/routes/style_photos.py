"""The My Style tab: a photo of each day's outfit, and pictures of looks the user
loves. Each user sees only their own."""

import uuid
from datetime import date, timedelta
from typing import Any

from fastapi import APIRouter, HTTPException, UploadFile, status
from sqlalchemy.exc import IntegrityError
from sqlmodel import col, select

from app.api.deps import CurrentUser, SessionDep
from app.core.config import settings
from app.core.errors import FieldValidationError
from app.models import (
    Message,
    StylePhoto,
    StylePhotoKind,
    StylePhotoPublic,
    StylePhotosPublic,
    StylePhotoUpdate,
    get_datetime_utc,
)
from app.storage import (
    UploadTooLargeError,
    clean_photo,
    delete_file,
    save_file,
    save_preview,
)

router = APIRouter(prefix="/style-photos", tags=["style-photos"])


def get_photo_or_404(
    session: SessionDep, current_user: CurrentUser, photo_id: uuid.UUID
) -> StylePhoto:
    photo = session.exec(
        select(StylePhoto).where(
            StylePhoto.id == photo_id, StylePhoto.owner_id == current_user.id
        )
    ).first()
    if photo is None:
        raise HTTPException(status_code=404, detail="Photo not found")
    return photo


@router.get("/", response_model=StylePhotosPublic)
def read_style_photos(
    session: SessionDep,
    current_user: CurrentUser,
    kind: StylePhotoKind,
    start: date | None = None,
) -> Any:
    """The user's photos of one kind, newest first. `start` leaves out the outfits
    of earlier days."""
    statement = select(StylePhoto).where(
        StylePhoto.owner_id == current_user.id, StylePhoto.kind == kind
    )
    if start is not None:
        statement = statement.where(col(StylePhoto.day) >= start)
    photos = session.exec(
        statement.order_by(
            col(StylePhoto.day).desc(),
            col(StylePhoto.created_at).desc(),
            col(StylePhoto.id),
        )
    ).all()
    return StylePhotosPublic(
        data=[StylePhotoPublic.model_validate(photo) for photo in photos],
        count=len(photos),
    )


@router.post("/", response_model=StylePhotoPublic, status_code=status.HTTP_201_CREATED)
def create_style_photo(
    *,
    session: SessionDep,
    current_user: CurrentUser,
    kind: StylePhotoKind,
    day: date | None = None,
    file: UploadFile,
) -> Any:
    """Save a daily outfit, with its `day`, or a look the user loves, without one."""
    if (kind == "worn") != (day is not None):
        raise FieldValidationError(
            {"day": "Only a daily outfit has a day, and needs one"}
        )
    # The user's day can be one ahead of the server's.
    if day and day > get_datetime_utc().date() + timedelta(days=1):
        raise FieldValidationError({"day": "This day has not come yet"})
    data = file.file.read(settings.MAX_UPLOAD_BYTES + 1)
    try:
        cleaned, extension = clean_photo(data)
    except UploadTooLargeError:
        megabytes = settings.MAX_UPLOAD_BYTES // (1024 * 1024)
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"The photo is larger than {megabytes} MB",
        )
    image_path = save_file("style", cleaned, extension)
    preview_path = save_preview(image_path)
    photo = StylePhoto(
        owner_id=current_user.id,
        kind=kind,
        day=day,
        image_path=image_path,
        preview_path=preview_path,
    )
    session.add(photo)
    try:
        session.commit()
    except Exception as error:
        session.rollback()
        for path in (image_path, preview_path):
            if path:
                delete_file(path)
        if isinstance(error, IntegrityError):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This day already has a photo",
            )
        raise
    session.refresh(photo)
    return photo


@router.patch("/{photo_id}", response_model=StylePhotoPublic)
def update_style_photo(
    *,
    session: SessionDep,
    current_user: CurrentUser,
    photo_id: uuid.UUID,
    photo_in: StylePhotoUpdate,
) -> Any:
    """Change the note, or remember that the outfit was sent to the photo pipeline."""
    photo = get_photo_or_404(session, current_user, photo_id)
    photo.sqlmodel_update(photo_in.model_dump(exclude_unset=True))
    session.add(photo)
    session.commit()
    session.refresh(photo)
    return photo


@router.delete("/{photo_id}", response_model=Message)
def delete_style_photo(
    session: SessionDep, current_user: CurrentUser, photo_id: uuid.UUID
) -> Any:
    """Delete a photo and its files."""
    photo = get_photo_or_404(session, current_user, photo_id)
    paths = (photo.image_path, photo.preview_path)
    session.delete(photo)
    session.commit()
    for path in paths:
        if path:
            delete_file(path)
    return Message(message="Photo deleted successfully")
