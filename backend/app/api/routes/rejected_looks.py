"""The suggested looks the current user said no to, for the recommendation system."""

from typing import Any

from fastapi import APIRouter
from sqlalchemy.dialects.postgresql import insert
from sqlmodel import col, func, select

from app.api.deps import CurrentUser, SessionDep
from app.core.errors import FieldValidationError
from app.models import (
    ClothingItem,
    RejectedLook,
    RejectedLookIn,
    RejectedLookPublic,
    RejectedLooksPublic,
    get_datetime_utc,
)

router = APIRouter(prefix="/rejected-looks", tags=["rejected-looks"])


@router.get("/", response_model=RejectedLooksPublic)
def read_rejected_looks(session: SessionDep, current_user: CurrentUser) -> Any:
    """Every look the user said no to, newest first."""
    looks = session.exec(
        select(RejectedLook)
        .where(RejectedLook.owner_id == current_user.id)
        .order_by(col(RejectedLook.rejected_at).desc())
    ).all()
    return RejectedLooksPublic(
        data=[RejectedLookPublic.model_validate(look) for look in looks],
        count=len(looks),
    )


@router.put("/", response_model=RejectedLookPublic)
def reject_look(
    *, session: SessionDep, current_user: CurrentUser, look: RejectedLookIn
) -> Any:
    """Save a look the user said no to; saying no to it again replaces the reason."""
    # Sorted, so the same pieces are always the same look.
    item_ids = sorted(set(look.item_ids))
    owned = session.exec(
        select(func.count())
        .select_from(ClothingItem)
        .where(
            col(ClothingItem.id).in_(item_ids),
            ClothingItem.owner_id == current_user.id,
        )
    ).one()
    if owned != len(item_ids):
        raise FieldValidationError({"item_ids": "A piece is not in your closet"})
    values = {
        "reason": look.reason,
        "request": look.request,
        "rejected_at": get_datetime_utc(),
    }
    # One statement, so two saves at the same time cannot collide.
    session.exec(
        insert(RejectedLook)
        .values(owner_id=current_user.id, item_ids=item_ids, **values)
        .on_conflict_do_update(index_elements=["owner_id", "item_ids"], set_=values)
    )
    session.commit()
    return {"item_ids": item_ids, **values}
