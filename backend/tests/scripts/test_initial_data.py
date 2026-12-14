import pytest
from sqlmodel import Session, select

from app import initial_data
from app.core.config import settings
from app.core.security import verify_password
from app.models import User
from tests.utils.utils import random_email, random_lower_string


def test_initial_data_creates_superuser_once(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    email = random_email()
    password = random_lower_string()
    monkeypatch.setattr(settings, "FIRST_SUPERUSER", email)
    monkeypatch.setattr(settings, "FIRST_SUPERUSER_PASSWORD", password)

    initial_data.init()
    user = db.exec(select(User).where(User.email == email)).one()
    assert user.is_superuser
    assert user.is_active
    assert user.hashed_password != password
    assert verify_password(password, user.hashed_password)[0]
    original_id, original_hash = user.id, user.hashed_password

    monkeypatch.setattr(settings, "FIRST_SUPERUSER_PASSWORD", random_lower_string())
    initial_data.init()
    db.expire_all()
    user = db.exec(select(User).where(User.email == email)).one()
    assert (user.id, user.hashed_password) == (original_id, original_hash)
