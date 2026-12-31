"""Taste quiz routes: the current user's answers, one set per user."""

from typing import Any

from fastapi import APIRouter
from sqlalchemy.dialects.postgresql import insert

from app.api.deps import CurrentUser, SessionDep
from app.models import (
    TasteQuiz,
    TasteQuizAnswers,
    TasteQuizPublic,
    get_datetime_utc,
)

router = APIRouter(prefix="/taste-quiz", tags=["taste-quiz"])


@router.get("/", response_model=TasteQuizPublic)
def read_taste_quiz(session: SessionDep, current_user: CurrentUser) -> Any:
    """The current user's answers; empty when they have not answered yet."""
    return session.get(TasteQuiz, current_user.id) or TasteQuizPublic()


@router.put("/", response_model=TasteQuizPublic)
def save_taste_quiz(
    *, session: SessionDep, current_user: CurrentUser, answers: TasteQuizAnswers
) -> Any:
    """Save the current user's answers, replacing earlier ones."""
    values = {
        "color_preference": answers.color_preference,
        "liked_looks": list(dict.fromkeys(answers.liked_looks)),
        "answered_at": get_datetime_utc(),
    }
    # One statement, so two saves at the same time cannot collide.
    session.exec(
        insert(TasteQuiz)
        .values(owner_id=current_user.id, **values)
        .on_conflict_do_update(index_elements=["owner_id"], set_=values)
    )
    session.commit()
    return values
