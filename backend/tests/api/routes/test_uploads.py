import io

import pytest
from fastapi.testclient import TestClient
from httpx import Response
from PIL import Image
from sqlmodel import Session, select

from app import storage
from app.core.config import settings
from app.models import UploadPhoto
from tests.utils.user import authentication_token_from_email
from tests.utils.utils import random_email

UPLOADS = f"{settings.API_V1_STR}/photo-uploads/"
JOBS = f"{settings.API_V1_STR}/jobs/"


def new_user_headers(client: TestClient, db: Session) -> dict[str, str]:
    return authentication_token_from_email(client=client, email=random_email(), db=db)


def phone_photo() -> bytes:
    """A 40x20 JPEG that a phone would show rotated, with a GPS location."""
    image = Image.new("RGB", (40, 20), "navy")
    exif = image.getexif()
    exif[0x0112] = 6  # Orientation: rotate 90 degrees clockwise to display.
    exif.get_ifd(0x8825)[2] = (31.0, 15.0, 0.0)  # GPS latitude
    output = io.BytesIO()
    image.save(output, format="JPEG", exif=exif)
    return output.getvalue()


def upload(
    client: TestClient, headers: dict[str, str], data: bytes, name: str
) -> Response:
    return client.post(UPLOADS, headers=headers, files={"file": (name, data)})


def test_upload_saves_a_clean_upright_photo_and_queues_one_job(
    client: TestClient, db: Session
) -> None:
    headers = new_user_headers(client, db)
    r = upload(client, headers, phone_photo(), "C:\\Users\\me\\IMG_0001.jpg")
    assert r.status_code == 202
    ids = r.json()

    stored = db.exec(
        select(UploadPhoto).where(UploadPhoto.id == ids["upload_id"])
    ).one()
    assert stored.original_filename == "IMG_0001.jpg"
    assert stored.original_file_path.startswith("originals/")
    with Image.open(storage.media_path(stored.original_file_path)) as saved:
        assert saved.size == (20, 40)
        assert not saved.getexif()

    r2 = client.get(f"{UPLOADS}{ids['upload_id']}", headers=headers)
    assert r2.json()["job_id"] == ids["job_id"]
    job = client.get(f"{JOBS}{ids['job_id']}", headers=headers).json()
    assert job == {
        "id": ids["job_id"],
        "upload_id": ids["upload_id"],
        "status": "queued",
        "step": None,
        "error": None,
        "draft_ids": [],
    }


def test_invalid_or_too_large_files_are_rejected_without_saving(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    headers = new_user_headers(client, db)
    before = sorted(settings.MEDIA_ROOT.rglob("*"))

    r = upload(client, headers, b"not an image", "photo.jpg")
    assert r.status_code == 422
    assert set(r.json()["error"]["fields"]) == {"file"}

    gif = io.BytesIO()
    Image.new("RGB", (4, 4)).save(gif, format="GIF")
    r = upload(client, headers, gif.getvalue(), "photo.gif")
    assert r.status_code == 422

    monkeypatch.setattr(settings, "MAX_UPLOAD_PIXELS", 100)
    r = upload(client, headers, phone_photo(), "big.jpg")
    assert r.status_code == 422

    monkeypatch.setattr(settings, "MAX_UPLOAD_BYTES", 100)
    r = upload(client, headers, phone_photo(), "heavy.jpg")
    assert r.status_code == 413
    assert r.json()["error"]["code"] == "too_large"

    assert sorted(settings.MEDIA_ROOT.rglob("*")) == before


def test_users_cannot_see_each_others_uploads_or_jobs(
    client: TestClient, db: Session
) -> None:
    alice = new_user_headers(client, db)
    bob = new_user_headers(client, db)
    ids = upload(client, alice, phone_photo(), "a.jpg").json()

    assert client.get(f"{UPLOADS}{ids['upload_id']}", headers=bob).status_code == 404
    assert client.get(f"{JOBS}{ids['job_id']}", headers=bob).status_code == 404
    assert client.get(f"{JOBS}{ids['job_id']}", headers=alice).status_code == 200
    assert client.post(UPLOADS, files={"file": ("a.jpg", b"x")}).status_code == 401


def test_only_listed_emails_may_upload(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    email = random_email()
    listed = authentication_token_from_email(client=client, email=email, db=db)
    monkeypatch.setattr(
        settings, "PHOTO_UPLOAD_EMAILS", f"someone@example.com, {email.upper()}"
    )
    assert upload(client, listed, phone_photo(), "a.jpg").status_code == 202
    refused = upload(client, new_user_headers(client, db), phone_photo(), "a.jpg")
    assert refused.status_code == 403
    assert refused.json()["error"]["code"] == "forbidden"
