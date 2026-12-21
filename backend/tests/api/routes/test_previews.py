import io

from fastapi.testclient import TestClient
from PIL import Image
from sqlmodel import Session, select

from app import storage
from app.backfill_previews import backfill_previews
from app.core.config import settings
from app.models import ClothingItem
from tests.api.routes.test_media import uploaded_draft
from tests.utils.user import authentication_token_from_email
from tests.utils.utils import random_email

API = settings.API_V1_STR


def png(size: tuple[int, int], mode: str = "RGBA") -> bytes:
    output = io.BytesIO()
    Image.new(mode, size, (0, 0, 255, 128) if mode == "RGBA" else "blue").save(
        output, format="PNG"
    )
    return output.getvalue()


def stored_paths(db: Session, item_id: str) -> dict[str, str]:
    db.expire_all()
    item = db.exec(select(ClothingItem).where(ClothingItem.id == item_id)).one()
    return dict(item.image_paths)


def test_the_shown_image_gets_a_small_preview_that_follows_it(
    client: TestClient, db: Session
) -> None:
    headers = authentication_token_from_email(
        client=client, email=random_email(), db=db
    )
    item_id = client.post(
        f"{API}/items/", headers=headers, json={"name": "Tee", "category": "tops"}
    ).json()["id"]

    def upload(kind: str, data: bytes) -> dict[str, str]:
        r = client.post(
            f"{API}/items/{item_id}/image",
            headers=headers,
            params={"kind": kind},
            files={"file": ("a.png", data)},
        )
        assert r.status_code == 200
        return dict(r.json()["image_urls"])

    urls = upload("cutout", png((1000, 500)))
    assert set(urls) == {"cutout", "preview"}
    with Image.open(io.BytesIO(client.get(urls["preview"]).content)) as preview:
        assert (preview.format, preview.size, preview.mode) == (
            "WEBP",
            (400, 200),
            "RGBA",
        )
    first = stored_paths(db, item_id)

    # A photo does not replace the preview of the cutout the closet shows.
    upload("photo", png((300, 300), "RGB"))
    assert stored_paths(db, item_id)["preview"] == first["preview"]

    # A new cutout gets a new preview, and the old files are deleted.
    upload("cutout", png((200, 100)))
    second = stored_paths(db, item_id)
    assert second["preview"] != first["preview"]
    assert not storage.media_path(first["preview"]).exists()
    with Image.open(storage.media_path(second["preview"])) as preview:
        assert preview.size == (200, 100)  # Small images are not enlarged.

    client.delete(f"{API}/items/{item_id}", headers=headers)
    assert not storage.media_path(second["preview"]).exists()


def test_approved_drafts_get_a_preview_and_old_items_are_backfilled(
    client: TestClient, db: Session
) -> None:
    headers, draft_id = uploaded_draft(client, db)
    item = client.post(f"{API}/drafts/{draft_id}/approve", headers=headers).json()
    assert set(item["image_urls"]) == {"photo", "preview"}

    old = ClothingItem(
        owner_id=db.exec(
            select(ClothingItem.owner_id).where(ClothingItem.id == item["id"])
        ).one(),
        name="Saved before previews",
        category="tops",
        image_paths={"cutout": storage.save_file("items", png((800, 800)), "png")},
    )
    db.add(old)
    db.commit()
    old_id = old.id

    assert backfill_previews(db) >= 1
    assert "preview" in stored_paths(db, str(old_id))
    assert backfill_previews(db) == 0
