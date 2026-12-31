import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session

from app.core.config import settings
from tests.api.routes.test_outfits import new_user_headers

URL = f"{settings.API_V1_STR}/taste-quiz/"
ANSWERS = {
    "color_preference": "mostly_neutral",
    "liked_looks": ["womens-old-money-winter", "mens-goth-summer"],
}


def test_answers_are_saved_replaced_and_private(
    client: TestClient, db: Session
) -> None:
    headers, other = new_user_headers(client, db), new_user_headers(client, db)
    empty = {"color_preference": None, "liked_looks": [], "answered_at": None}
    assert client.get(URL, headers=headers).json() == empty

    r = client.put(URL, headers=headers, json=ANSWERS)
    assert r.status_code == 200
    first = r.json()
    assert first["answered_at"] and first == {**first, **ANSWERS}
    assert client.get(URL, headers=headers).json() == first

    look = "mens-surfer-midseason"
    changed = {"color_preference": "both", "liked_looks": [look, look]}
    client.put(URL, headers=headers, json=changed)
    second = client.get(URL, headers=headers).json()
    assert second["color_preference"] == "both"
    assert second["liked_looks"] == [look]
    assert second["answered_at"] > first["answered_at"]

    assert client.get(URL, headers=other).json() == empty


@pytest.mark.parametrize(
    ("change", "field"),
    [
        ({"color_preference": "blue"}, "color_preference"),
        ({"liked_looks": []}, "liked_looks"),
        ({"liked_looks": ["goth"]}, "liked_looks.0"),
    ],
)
def test_wrong_answers_are_refused(
    client: TestClient, db: Session, change: dict[str, object], field: str
) -> None:
    headers = new_user_headers(client, db)
    r = client.put(URL, headers=headers, json={**ANSWERS, **change})
    assert r.status_code == 422
    assert field in r.json()["error"]["fields"]


def test_the_quiz_needs_a_login_and_goes_with_the_user(
    client: TestClient, db: Session
) -> None:
    assert client.get(URL).status_code == 401
    headers = new_user_headers(client, db)
    client.put(URL, headers=headers, json=ANSWERS)
    r = client.delete(f"{settings.API_V1_STR}/users/me", headers=headers)
    assert r.status_code == 200
