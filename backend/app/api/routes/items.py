"""Closet routes: each user reads and changes only their own clothing items."""

import uuid
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Query, UploadFile, status
from sqlalchemy import ColumnElement, or_
from sqlmodel import col, func, select

from app import crud
from app.api.deps import CurrentUser, SessionDep
from app.core.config import settings
from app.core.errors import FieldValidationError
from app.models import (
    ClothingItem,
    ClothingItemCreate,
    ClothingItemPublic,
    ClothingItemsPublic,
    ClothingItemUpdate,
    Message,
)
from app.storage import (
    UploadTooLargeError,
    clean_photo,
    delete_file,
    preview_source,
    save_file,
    save_preview,
)
from app.taxonomy import TaxonomyValidationError, validate_clothing_values

router = APIRouter(prefix="/items", tags=["items"])

ITEM_NOT_FOUND = "Item not found"


def check_taxonomy(values: dict[str, Any]) -> None:
    """Reject values outside taxonomy/clothing.json with a 422 naming each field."""
    try:
        validate_clothing_values(
            category=values["category"],
            type=values["type"],
            colors=values["colors"],
            styles=values["styles"],
            seasons=values["seasons"],
            details=values["details"],
        )
    except TaxonomyValidationError as error:
        raise FieldValidationError(error.fields)


def get_item_or_404(
    session: SessionDep, current_user: CurrentUser, item_id: uuid.UUID
) -> ClothingItem:
    item = crud.get_owned_clothing_item(
        session=session, owner_id=current_user.id, item_id=item_id
    )
    # Another user's item answers 404 too, so its existence is not revealed.
    if item is None:
        raise HTTPException(status_code=404, detail=ITEM_NOT_FOUND)
    return item


@router.get("/", response_model=ClothingItemsPublic)
def read_items(
    session: SessionDep,
    current_user: CurrentUser,
    category: str | None = None,
    type: str | None = None,
    color: str | None = None,
    style: str | None = None,
    season: str | None = None,
    favorite: bool | None = None,
    archived: bool | None = None,
    q: str | None = Query(default=None, max_length=100),
    sort: Literal["newest", "oldest", "name"] = "newest",
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=100),
) -> Any:
    """List the current user's items. All given filters must match."""
    conditions: list[ColumnElement[bool]] = [
        col(ClothingItem.owner_id) == current_user.id
    ]
    if category is not None:
        conditions.append(col(ClothingItem.category) == category)
    if type is not None:
        conditions.append(col(ClothingItem.type) == type)
    for column, value in (
        (ClothingItem.colors, color),
        (ClothingItem.styles, style),
        (ClothingItem.seasons, season),
    ):
        if value is not None:
            conditions.append(col(column).contains([value]))
    if favorite is not None:
        conditions.append(col(ClothingItem.favorite) == favorite)
    if archived is not None:
        conditions.append(col(ClothingItem.archived) == archived)
    if q:
        conditions.append(
            or_(
                *(
                    col(field).icontains(q, autoescape=True)
                    for field in (
                        ClothingItem.name,
                        ClothingItem.brand,
                        ClothingItem.notes,
                    )
                )
            )
        )

    order = {
        "newest": (col(ClothingItem.created_at).desc(), col(ClothingItem.id)),
        "oldest": (col(ClothingItem.created_at), col(ClothingItem.id)),
        "name": (func.lower(ClothingItem.name), col(ClothingItem.id)),
    }[sort]
    count = session.exec(
        select(func.count()).select_from(ClothingItem).where(*conditions)
    ).one()
    items = session.exec(
        select(ClothingItem)
        .where(*conditions)
        .order_by(*order)
        .offset(skip)
        .limit(limit)
    ).all()
    return ClothingItemsPublic(
        data=[ClothingItemPublic.model_validate(item) for item in items], count=count
    )


@router.post(
    "/", response_model=ClothingItemPublic, status_code=status.HTTP_201_CREATED
)
def create_item(
    *, session: SessionDep, current_user: CurrentUser, item_in: ClothingItemCreate
) -> Any:
    """Add an item by hand to the current user's closet."""
    check_taxonomy(item_in.model_dump())
    item = ClothingItem.model_validate(item_in, update={"owner_id": current_user.id})
    session.add(item)
    session.commit()
    session.refresh(item)
    return item


@router.get("/{item_id}", response_model=ClothingItemPublic)
def read_item(
    session: SessionDep, current_user: CurrentUser, item_id: uuid.UUID
) -> Any:
    return get_item_or_404(session, current_user, item_id)


@router.patch("/{item_id}", response_model=ClothingItemPublic)
def update_item(
    *,
    session: SessionDep,
    current_user: CurrentUser,
    item_id: uuid.UUID,
    item_in: ClothingItemUpdate,
) -> Any:
    """Change some fields. The result as a whole must fit the taxonomy."""
    item = get_item_or_404(session, current_user, item_id)
    changes = item_in.model_dump(exclude_unset=True)
    check_taxonomy(item.model_dump() | changes)
    item.sqlmodel_update(changes)
    session.add(item)
    session.commit()
    session.refresh(item)
    return item


@router.delete("/{item_id}", response_model=Message)
def delete_item(
    session: SessionDep, current_user: CurrentUser, item_id: uuid.UUID
) -> Any:
    item = get_item_or_404(session, current_user, item_id)
    files = [path for path in item.image_paths.values() if isinstance(path, str)]
    session.delete(item)
    session.commit()
    for path in files:
        delete_file(path)
    return Message(message="Item deleted successfully")


@router.post("/{item_id}/image", response_model=ClothingItemPublic)
def upload_item_image(
    session: SessionDep,
    current_user: CurrentUser,
    item_id: uuid.UUID,
    file: UploadFile,
    kind: Literal["photo", "cutout"] = "photo",
) -> Any:
    """Add or replace one of the item's images, checked like a photo upload."""
    item = get_item_or_404(session, current_user, item_id)
    data = file.file.read(settings.MAX_UPLOAD_BYTES + 1)
    try:
        cleaned, extension = clean_photo(data)
    except UploadTooLargeError:
        megabytes = settings.MAX_UPLOAD_BYTES // (1024 * 1024)
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"The photo is larger than {megabytes} MB",
        )
    # Save the new files first, point the item at them, then delete the old ones.
    new_paths = item.image_paths | {kind: save_file("items", cleaned, extension)}
    if preview_source(new_paths) == new_paths[kind]:
        preview = save_preview(new_paths[kind])
        new_paths = {k: v for k, v in new_paths.items() if k != "preview"}
        if preview:
            new_paths["preview"] = preview
    created = [p for k, p in new_paths.items() if p != item.image_paths.get(k)]
    replaced = [p for k, p in item.image_paths.items() if new_paths.get(k) != p]
    item.image_paths = new_paths
    session.add(item)
    try:
        session.commit()
    except Exception:
        session.rollback()
        for path in created:
            delete_file(path)
        raise
    for path in replaced:
        if isinstance(path, str):
            delete_file(path)
    session.refresh(item)
    return item
