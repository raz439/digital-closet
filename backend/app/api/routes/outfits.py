"""Saved looks routes: each user reads and changes only their own looks."""

import uuid
from typing import Any

from fastapi import APIRouter, HTTPException, Query, status
from sqlmodel import col, delete, func, select

from app import crud
from app.api.deps import CurrentUser, SessionDep
from app.core.errors import FieldValidationError
from app.models import (
    ClothingItem,
    Message,
    Outfit,
    OutfitIn,
    OutfitItem,
    OutfitPublic,
    OutfitsPublic,
    get_datetime_utc,
)
from app.taxonomy import get_taxonomy

router = APIRouter(prefix="/outfits", tags=["outfits"])

OUTFIT_NOT_FOUND = "Look not found"


def get_outfit_or_404(
    session: SessionDep,
    current_user: CurrentUser,
    outfit_id: uuid.UUID,
    for_update: bool = False,
) -> Outfit:
    outfit = crud.get_owned_outfit(
        session=session,
        owner_id=current_user.id,
        outfit_id=outfit_id,
        for_update=for_update,
    )
    # Another user's look answers 404 too, so its existence is not revealed.
    if outfit is None:
        raise HTTPException(status_code=404, detail=OUTFIT_NOT_FOUND)
    return outfit


def check_outfit(
    session: SessionDep, current_user: CurrentUser, outfit_in: OutfitIn
) -> None:
    """Reject an unknown season, a repeated piece, or a piece the user does not own.

    The owned pieces stay locked until the commit, so none is deleted meanwhile.
    """
    errors: dict[str, str] = {}
    if outfit_in.season not in get_taxonomy().seasons:
        errors["season"] = f"Unknown season {outfit_in.season!r}"
    ids = [piece.clothing_item_id for piece in outfit_in.items]
    owned = session.exec(
        select(ClothingItem.id)
        .where(col(ClothingItem.id).in_(ids), ClothingItem.owner_id == current_user.id)
        .with_for_update(read=True)
    ).all()
    if len(set(ids)) != len(ids):
        errors["items"] = "A piece appears more than once"
    elif len(owned) != len(ids):
        errors["items"] = "A piece is not in your closet"
    if errors:
        raise FieldValidationError(errors)


def add_pieces(session: SessionDep, outfit: Outfit, outfit_in: OutfitIn) -> None:
    for position, piece in enumerate(outfit_in.items):
        session.add(
            OutfitItem.model_validate(
                piece, update={"outfit_id": outfit.id, "position": position}
            )
        )


def to_public(session: SessionDep, outfit: Outfit) -> OutfitPublic:
    return crud.outfits_public(session=session, outfits=[outfit])[0]


@router.get("/", response_model=OutfitsPublic)
def read_outfits(
    session: SessionDep,
    current_user: CurrentUser,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=100),
) -> Any:
    """List the current user's looks, newest first."""
    owned = Outfit.owner_id == current_user.id
    count = session.exec(select(func.count()).select_from(Outfit).where(owned)).one()
    outfits = session.exec(
        select(Outfit)
        .where(owned)
        .order_by(col(Outfit.created_at).desc(), col(Outfit.id))
        .offset(skip)
        .limit(limit)
    ).all()
    return OutfitsPublic(
        data=crud.outfits_public(session=session, outfits=outfits), count=count
    )


@router.post("/", response_model=OutfitPublic, status_code=status.HTTP_201_CREATED)
def create_outfit(
    *, session: SessionDep, current_user: CurrentUser, outfit_in: OutfitIn
) -> Any:
    """Save a new look from pieces in the current user's closet."""
    check_outfit(session, current_user, outfit_in)
    outfit = Outfit.model_validate(
        outfit_in.model_dump(exclude={"items"}), update={"owner_id": current_user.id}
    )
    session.add(outfit)
    session.flush()
    add_pieces(session, outfit, outfit_in)
    session.commit()
    session.refresh(outfit)
    return to_public(session, outfit)


@router.get("/{outfit_id}", response_model=OutfitPublic)
def read_outfit(
    session: SessionDep, current_user: CurrentUser, outfit_id: uuid.UUID
) -> Any:
    return to_public(session, get_outfit_or_404(session, current_user, outfit_id))


@router.put("/{outfit_id}", response_model=OutfitPublic)
def update_outfit(
    *,
    session: SessionDep,
    current_user: CurrentUser,
    outfit_id: uuid.UUID,
    outfit_in: OutfitIn,
) -> Any:
    """Replace the look's name, occasion, season and pieces."""
    outfit = get_outfit_or_404(session, current_user, outfit_id, for_update=True)
    check_outfit(session, current_user, outfit_in)
    outfit.sqlmodel_update(outfit_in.model_dump(exclude={"items"}))
    outfit.updated_at = get_datetime_utc()
    session.add(outfit)
    session.exec(delete(OutfitItem).where(col(OutfitItem.outfit_id) == outfit.id))
    add_pieces(session, outfit, outfit_in)
    session.commit()
    session.refresh(outfit)
    return to_public(session, outfit)


@router.delete("/{outfit_id}", response_model=Message)
def delete_outfit(
    session: SessionDep, current_user: CurrentUser, outfit_id: uuid.UUID
) -> Any:
    """Delete the look, its pieces and its calendar days."""
    session.delete(get_outfit_or_404(session, current_user, outfit_id))
    session.commit()
    return Message(message="Look deleted successfully")
