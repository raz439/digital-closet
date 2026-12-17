"""Calendar routes: the days on which the current user plans their looks."""

import uuid
from datetime import date
from typing import Any

from fastapi import APIRouter, HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlmodel import col, select

from app import crud
from app.api.deps import CurrentUser, SessionDep
from app.models import (
    CalendarEntriesPublic,
    CalendarEntry,
    CalendarEntryCreate,
    CalendarEntryPublic,
    Message,
    Outfit,
)

router = APIRouter(prefix="/calendar", tags=["calendar"])


@router.get("/", response_model=CalendarEntriesPublic)
def read_calendar(
    session: SessionDep,
    current_user: CurrentUser,
    start: date | None = None,
    end: date | None = None,
) -> Any:
    """List the current user's planned looks by day, optionally from start to end
    (both included)."""
    statement = (
        select(CalendarEntry)
        .join(Outfit, col(Outfit.id) == col(CalendarEntry.outfit_id))
        .where(Outfit.owner_id == current_user.id)
    )
    if start is not None:
        statement = statement.where(col(CalendarEntry.day) >= start)
    if end is not None:
        statement = statement.where(col(CalendarEntry.day) <= end)
    entries = session.exec(
        statement.order_by(
            col(CalendarEntry.day),
            col(CalendarEntry.created_at),
            col(CalendarEntry.id),
        )
    ).all()
    return CalendarEntriesPublic(
        data=[CalendarEntryPublic.model_validate(entry) for entry in entries],
        count=len(entries),
    )


@router.post(
    "/", response_model=CalendarEntryPublic, status_code=status.HTTP_201_CREATED
)
def create_calendar_entry(
    *, session: SessionDep, current_user: CurrentUser, entry_in: CalendarEntryCreate
) -> Any:
    """Plan one of the current user's looks for a day."""
    # Locked until the commit, so the look is not deleted meanwhile.
    outfit = crud.get_owned_outfit(
        session=session,
        owner_id=current_user.id,
        outfit_id=entry_in.outfit_id,
        for_update=True,
    )
    if outfit is None:
        raise HTTPException(status_code=404, detail="Look not found")
    entry = CalendarEntry.model_validate(entry_in)
    session.add(entry)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This look is already planned for that day",
        )
    session.refresh(entry)
    return entry


@router.delete("/{entry_id}", response_model=Message)
def delete_calendar_entry(
    session: SessionDep, current_user: CurrentUser, entry_id: uuid.UUID
) -> Any:
    """Take a look off a day; the look itself stays saved."""
    entry = session.exec(
        select(CalendarEntry)
        .join(Outfit, col(Outfit.id) == col(CalendarEntry.outfit_id))
        .where(CalendarEntry.id == entry_id, Outfit.owner_id == current_user.id)
    ).first()
    if entry is None:
        raise HTTPException(status_code=404, detail="Calendar entry not found")
    session.delete(entry)
    session.commit()
    return Message(message="Calendar entry deleted successfully")
