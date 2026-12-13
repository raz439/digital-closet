import logging
import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session

from app.core.config import settings
from app.core.security import verify_password
from app.models import User
from tests.utils.user import create_random_user


@pytest.mark.parametrize(
    ("method", "path", "body", "field"),
    [
        (
            "POST",
            "/users/signup",
            {"email": "test@example.com", "password": "short!"},
            "password",
        ),
        (
            "POST",
            "/users/",
            {"email": "test@example.com", "password": "short!"},
            "password",
        ),
        (
            "PATCH",
            "/users/me/password",
            {"current_password": "short!", "new_password": "long!" * 30},
            "current_password",
        ),
        ("PATCH", "/users/{id}", {"password": "long!" * 30}, "password"),
        ("PATCH", "/users/me", {"email": {"token": "private-token"}}, "email"),
        (
            "POST",
            "/users/signup",
            {
                "password": "private-password",
                "token": "private-token",
                "secret": "private-secret",
            },
            "email",
        ),
        (
            "POST",
            "/users/signup",
            [{"password": "private-password", "token": "private-token"}],
            None,
        ),
        (
            "POST",
            "/users/signup",
            {"email": "private-token", "password": "private-password"},
            "email",
        ),
    ],
)
def test_validation_does_not_echo_inputs(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    caplog: pytest.LogCaptureFixture,
    method: str,
    path: str,
    body: Any,
    field: str | None,
) -> None:
    caplog.set_level(logging.WARNING)
    user = client.get(
        f"{settings.API_V1_STR}/users/me", headers=superuser_token_headers
    ).json()
    response = client.request(
        method,
        f"{settings.API_V1_STR}{path.format(id=user['id'])}",
        headers=superuser_token_headers,
        json=body,
    )
    assert response.status_code == 422
    errors = response.json()["detail"]
    assert all(set(error) == {"type", "loc", "msg"} for error in errors)
    assert all(error["msg"] for error in errors)
    if field:
        assert any(error["loc"] == ["body", field] for error in errors)
    if field == "password":
        assert "characters" in errors[0]["msg"]
    for sensitive in (
        "short!",
        "long!",
        "private-password",
        "private-token",
        "private-secret",
    ):
        assert sensitive not in response.text
        assert sensitive not in caplog.text


def test_login_validation_does_not_echo_form_secrets(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    response = client.post(
        f"{settings.API_V1_STR}/login/access-token",
        data={
            "grant_type": "private-token",
            "password": "private-password",
            "client_secret": "private-secret",
        },
    )
    assert response.status_code == 422
    assert {tuple(error["loc"]) for error in response.json()["detail"]} == {
        ("body", "grant_type"),
        ("body", "username"),
    }
    for value in ("private-token", "private-password", "private-secret"):
        assert value not in response.text
        assert value not in caplog.text


def test_parser_errors_do_not_echo_context(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    response = client.get(
        f"{settings.API_V1_STR}/users/private-token",
        headers=superuser_token_headers,
    )
    assert response.status_code == 422
    assert response.json()["detail"] == [
        {
            "type": "uuid_parsing",
            "loc": ["path", "user_id"],
            "msg": "Input should be a valid UUID, invalid input",
        }
    ]
    response = client.post(
        f"{settings.API_V1_STR}/users/signup",
        content='{"password":"private-password", "secret":private-secret}',
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 422
    assert response.json()["detail"][0]["type"] == "json_invalid"
    assert "private-" not in response.text


@pytest.mark.parametrize(
    ("self_service", "field"),
    [
        (True, "email"),
        (False, "email"),
        (False, "password"),
        (False, "is_active"),
        (False, "is_superuser"),
    ],
)
def test_updates_reject_null_without_changing_user(
    client: TestClient,
    db: Session,
    superuser_token_headers: dict[str, str],
    normal_user_token_headers: dict[str, str],
    self_service: bool,
    field: str,
) -> None:
    headers = normal_user_token_headers if self_service else superuser_token_headers
    if self_service:
        current = client.get(f"{settings.API_V1_STR}/users/me", headers=headers).json()
        user = db.get(User, uuid.UUID(current["id"]))
        assert user is not None
    else:
        user = create_random_user(db)
    before = user.model_dump()
    path = "me" if self_service else str(user.id)
    response = client.patch(
        f"{settings.API_V1_STR}/users/{path}",
        headers=headers,
        json={field: None},
    )
    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", field]
    db.refresh(user)
    assert user.model_dump() == before


@pytest.mark.parametrize("self_service", [True, False])
def test_partial_updates_allow_omission_and_nullable_fields(
    client: TestClient,
    db: Session,
    superuser_token_headers: dict[str, str],
    normal_user_token_headers: dict[str, str],
    self_service: bool,
) -> None:
    headers = normal_user_token_headers if self_service else superuser_token_headers
    user = create_random_user(db)
    path = "me" if self_service else str(user.id)
    url = f"{settings.API_V1_STR}/users/{path}"
    before = client.get(url, headers=headers).json()
    stored = db.get(User, uuid.UUID(before["id"]))
    assert stored is not None
    unchanged = stored.model_dump(exclude={"full_name"})
    for body in ({}, {"full_name": "Updated Name"}, {"full_name": None}):
        response = client.patch(url, headers=headers, json=body)
        assert response.status_code == 200
        expected = before | body
        assert response.json() == expected
        db.refresh(stored)
        assert stored.model_dump(exclude={"full_name"}) == unchanged
        before = expected


def test_admin_update_accepts_valid_non_nullable_values(
    client: TestClient, db: Session, superuser_token_headers: dict[str, str]
) -> None:
    user = create_random_user(db)
    response = client.patch(
        f"{settings.API_V1_STR}/users/{user.id}",
        headers=superuser_token_headers,
        json={
            "email": "updated@example.com",
            "password": "new-valid-password",
            "is_active": False,
            "is_superuser": False,
        },
    )
    assert response.status_code == 200
    db.refresh(user)
    assert user.email == "updated@example.com"
    assert user.is_active is False
    assert user.is_superuser is False
    assert verify_password("new-valid-password", user.hashed_password)[0]
