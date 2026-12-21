import io
import time
import uuid

from fastapi.testclient import TestClient
from httpx import Response
from PIL import Image
from sqlmodel import Session, select

from app import storage
from app.core.config import settings
from app.core.media_links import HOUR, signed_url
from app.models import ClothingItem, DraftGarment, UploadPhoto
from tests.api.routes.test_drafts import PREDICTED
from tests.utils.user import authentication_token_from_email
from tests.utils.utils import random_email

API = settings.API_V1_STR


def png(color: str) -> bytes:
    output = io.BytesIO()
    Image.new("RGB", (6, 6), color).save(output, format="PNG")
    return output.getvalue()


def uploaded_draft(client: TestClient, db: Session) -> tuple[dict[str, str], str]:
    """Upload a photo and add a pending draft for it, as the worker would."""
    headers = authentication_token_from_email(
        client=client, email=random_email(), db=db
    )
    r = client.post(
        f"{API}/photo-uploads/", headers=headers, files={"file": ("a.png", png("red"))}
    )
    upload = db.get_one(UploadPhoto, uuid.UUID(r.json()["upload_id"]))
    draft = DraftGarment(
        upload_id=upload.id,
        owner_id=upload.owner_id,
        predicted=PREDICTED,
        model_version="t1",
    )
    db.add(draft)
    db.commit()
    return headers, str(draft.id)


def test_signed_links_serve_images_without_a_token_until_they_expire(
    client: TestClient, db: Session
) -> None:
    headers, draft_id = uploaded_draft(client, db)
    url = client.get(f"{API}/drafts/{draft_id}", headers=headers).json()["image_url"]

    r = client.get(url)
    assert r.status_code == 200
    assert r.headers["cache-control"].startswith("private, max-age=")
    with Image.open(io.BytesIO(r.content)) as image:
        assert image.getpixel((0, 0)) == (255, 0, 0)

    assert client.get(url.replace("sig=", "sig=x")).status_code == 403
    path = url.split("/media/")[1].split("?")[0]
    other = signed_url("originals/other.png").split("?")[1]
    assert client.get(f"{API}/media/{path}?{other}").status_code == 403
    expired = signed_url(path, now=time.time() - 3 * HOUR)
    assert client.get(expired).status_code == 403

    hour_start = (int(time.time()) // HOUR) * HOUR
    assert signed_url(path, now=hour_start) == signed_url(path, now=hour_start + 3599)


def test_approved_item_keeps_its_own_image_copy(
    client: TestClient, db: Session
) -> None:
    headers, draft_id = uploaded_draft(client, db)
    item = client.post(f"{API}/drafts/{draft_id}/approve", headers=headers).json()
    assert client.get(item["image_urls"]["photo"]).status_code == 200
    assert "image_paths" not in item

    stored = db.exec(select(ClothingItem).where(ClothingItem.id == item["id"])).one()
    copy = storage.media_path(stored.image_paths["photo"])
    draft = db.get_one(DraftGarment, uuid.UUID(draft_id))
    original = storage.media_path(
        db.get_one(UploadPhoto, draft.upload_id).original_file_path
    )
    assert copy != original

    client.delete(f"{API}/items/{item['id']}", headers=headers)
    assert not copy.exists()
    assert original.exists()


def test_item_image_upload_replaces_the_old_file(
    client: TestClient, db: Session
) -> None:
    headers = authentication_token_from_email(
        client=client, email=random_email(), db=db
    )
    bob = authentication_token_from_email(client=client, email=random_email(), db=db)
    item_id = client.post(
        f"{API}/items/", headers=headers, json={"name": "Tee", "category": "tops"}
    ).json()["id"]
    image = f"{API}/items/{item_id}/image"

    def upload(data: bytes, who: dict[str, str] = headers) -> Response:
        return client.post(
            image,
            headers=who,
            params={"kind": "cutout"},
            files={"file": ("c.png", data)},
        )

    first = upload(png("blue")).json()
    first_path = db.exec(select(ClothingItem).where(ClothingItem.id == item_id)).one()
    old_file = storage.media_path(first_path.image_paths["cutout"])
    assert old_file.exists()
    assert set(first["image_urls"]) == {"cutout", "preview"}

    second = upload(png("green")).json()
    with Image.open(
        io.BytesIO(client.get(second["image_urls"]["cutout"]).content)
    ) as im:
        assert im.getpixel((0, 0)) == (0, 128, 0)
    assert not old_file.exists()

    assert upload(b"not an image").status_code == 422
    assert upload(png("red"), bob).status_code == 404


def test_deleting_an_account_deletes_its_files(client: TestClient, db: Session) -> None:
    headers, draft_id = uploaded_draft(client, db)
    item = client.post(f"{API}/drafts/{draft_id}/approve", headers=headers).json()
    stored = db.exec(select(ClothingItem).where(ClothingItem.id == item["id"])).one()
    draft = db.get_one(DraftGarment, uuid.UUID(draft_id))
    files = [
        storage.media_path(stored.image_paths["photo"]),
        storage.media_path(db.get_one(UploadPhoto, draft.upload_id).original_file_path),
    ]
    assert all(path.exists() for path in files)

    assert client.delete(f"{API}/users/me", headers=headers).status_code == 200
    assert not any(path.exists() for path in files)
