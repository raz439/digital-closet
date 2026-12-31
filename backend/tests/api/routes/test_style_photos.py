import uuid
from datetime import timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app import storage
from app.core.config import settings
from app.models import StylePhoto, get_datetime_utc
from tests.api.routes.test_uploads import new_user_headers, phone_photo

URL = f"{settings.API_V1_STR}/style-photos/"


def add(client: TestClient, headers: dict[str, str], **params: str) -> Any:
    return client.post(
        URL, headers=headers, params=params, files={"file": ("a.jpg", phone_photo())}
    )


def test_outfits_and_loved_looks_are_saved_and_listed_apart(
    client: TestClient, db: Session
) -> None:
    headers = new_user_headers(client, db)
    r = add(client, headers, kind="worn", day="2026-12-30")
    assert r.status_code == 201
    monday = add(client, headers, kind="worn", day="2026-12-28").json()
    first, second = (add(client, headers, kind="loved").json() for _ in range(2))
    assert first["day"] is None and first["sent_to_closet"] is False

    r = client.get(URL, headers=headers, params={"kind": "worn"})
    assert [p["day"] for p in r.json()["data"]] == ["2026-12-30", "2026-12-28"]
    r = client.get(URL, headers=headers, params={"kind": "worn", "start": "2026-12-29"})
    assert r.json()["count"] == 1
    r = client.get(URL, headers=headers, params={"kind": "loved"})
    assert [p["id"] for p in r.json()["data"]] == [second["id"], first["id"]]

    # The links work without a login; the files never show their real path.
    assert client.get(first["image_url"]).status_code == 200
    assert client.get(first["preview_url"]).headers["content-type"] == "image/webp"
    assert "image_path" not in first

    r = add(client, headers, kind="worn", day="2026-12-28")
    assert r.status_code == 409
    client.delete(f"{URL}{monday['id']}", headers=headers)
    assert add(client, headers, kind="worn", day="2026-12-28").status_code == 201


def test_the_note_and_the_closet_mark_change_apart(
    client: TestClient, db: Session
) -> None:
    headers = new_user_headers(client, db)
    photo = add(client, headers, kind="loved").json()
    url = f"{URL}{photo['id']}"
    client.patch(url, headers=headers, json={"note": "The coat"})
    r = client.patch(url, headers=headers, json={"sent_to_closet": True})
    assert (r.json()["note"], r.json()["sent_to_closet"]) == ("The coat", True)
    r = client.patch(url, headers=headers, json={"note": "x" * 501})
    assert "note" in r.json()["error"]["fields"]


@pytest.mark.parametrize(
    "params",
    [
        {"kind": "worn"},
        {"kind": "loved", "day": "2026-12-28"},
        {"kind": "worn", "day": str(get_datetime_utc().date() + timedelta(days=2))},
    ],
)
def test_a_wrong_day_is_refused(
    client: TestClient, db: Session, params: dict[str, str]
) -> None:
    r = add(client, new_user_headers(client, db), **params)
    assert r.status_code == 422
    assert "day" in r.json()["error"]["fields"]


def test_photos_are_private_and_deleted_with_their_files(
    client: TestClient, db: Session
) -> None:
    owner, other = new_user_headers(client, db), new_user_headers(client, db)
    ids = [add(client, owner, kind="loved").json()["id"] for _ in range(2)]
    rows = (
        db.exec(select(StylePhoto).where(StylePhoto.id == uuid.UUID(ids[0]))).all()
        + db.exec(select(StylePhoto).where(StylePhoto.id == uuid.UUID(ids[1]))).all()
    )
    files = [
        [storage.media_path(p) for p in (row.image_path, row.preview_path) if p]
        for row in rows
    ]
    assert all(path.exists() for pair in files for path in pair)

    url = f"{URL}{ids[0]}"
    assert client.get(URL, params={"kind": "loved"}).status_code == 401
    r = client.get(URL, headers=other, params={"kind": "loved"})
    assert r.json() == {"data": [], "count": 0}
    assert client.patch(url, headers=other, json={"note": "a"}).status_code == 404
    assert client.delete(url, headers=other).status_code == 404

    assert client.delete(url, headers=owner).status_code == 200
    assert not any(path.exists() for path in files[0])
    # Deleting the account deletes the rest.
    client.delete(f"{settings.API_V1_STR}/users/me", headers=owner)
    assert not any(path.exists() for path in files[1])
