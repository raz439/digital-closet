"""Another catalog image of a draft, and the choice between its images."""

import io
import json
import uuid
from datetime import timedelta
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlmodel import Session, col, select

from app import crud, worker
from app.api.routes import drafts
from app.cleanup import run_cleanup
from app.core.config import settings
from app.models import DraftGarment, PipelineStep, User
from app.stages.contract import Garment
from app.stages.run import CATALOG_WARNING
from app.storage import media_path
from tests.scripts.test_step_recording import answer, garments_answer, picture
from tests.scripts.test_step_recording import stages as stages
from tests.scripts.test_worker import read_job, upload_photo
from tests.utils.user import authentication_token_from_email
from tests.utils.utils import random_email

API = settings.API_V1_STR
pytestmark = pytest.mark.usefixtures("stages")
NO_CREDIT = httpx.Response(402, text="no credit left")


def catalog(color: str) -> httpx.Response:
    body = {"data": [{"b64_json": picture(color, (30, 40))}], "usage": {"cost": 0.04}}
    return httpx.Response(200, json=body)


class Closet:
    """One user with a photo of a top and glasses, and the image model's answers."""

    def __init__(
        self,
        client: TestClient,
        db: Session,
        monkeypatch: pytest.MonkeyPatch,
        first: httpx.Response,
    ) -> None:
        self.client, self.db, self.monkeypatch = client, db, monkeypatch
        self.headers, job_id = upload_photo(client, db)
        answer(monkeypatch, garments_answer(), first)
        assert worker.run_next_job() is True
        self.job = read_job(db, job_id)
        self.top, self.glasses = self.get(f"/jobs/{job_id}")["draft_ids"]

    def get(self, path: str) -> Any:
        return self.client.get(f"{API}{path}", headers=self.headers).json()

    def make(self, draft_id: str, image: httpx.Response) -> httpx.Response:
        answer(self.monkeypatch, garments_answer(), image)
        return self.client.post(f"{API}/drafts/{draft_id}/images", headers=self.headers)

    def choose(self, number: int) -> httpx.Response:
        return self.client.put(
            f"{API}/drafts/{self.top}/image",
            headers=self.headers,
            json={"number": number},
        )

    def color(self, url: str) -> tuple[int, ...]:
        with Image.open(io.BytesIO(self.client.get(url).content)) as image:
            pixel = image.convert("RGB").getpixel((3, 3))
        assert isinstance(pixel, tuple)
        return pixel

    def row(self, draft_id: str) -> DraftGarment:
        self.db.expire_all()
        return self.db.get_one(DraftGarment, uuid.UUID(draft_id))


RED, GREEN, BLUE = (255, 0, 0), (0, 128, 0), (0, 0, 255)


@pytest.fixture
def closet(client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch) -> Closet:
    return Closet(client, db, monkeypatch, catalog("green"))


def test_another_image_is_chosen_and_the_earlier_ones_stay(closet: Closet) -> None:
    before = closet.get(f"/drafts/{closet.top}")
    assert (before["image_number"], before["can_make_image"]) == (0, True)
    edits = {"name": "My top", "colors": ["black"]}
    url = f"{API}/drafts/{closet.top}"
    closet.client.patch(url, headers=closet.headers, json=edits)

    r = closet.make(closet.top, catalog("blue"))
    assert r.status_code == 200
    draft = r.json()
    assert [closet.color(url) for url in draft["image_urls"]] == [GREEN, BLUE]
    assert draft["image_number"] == 1
    assert draft["image_url"] == draft["image_urls"][1]
    # The details and the user's edits stay as they were.
    assert draft["values"] == before["values"] | edits
    # The other garment of the photo is untouched.
    assert len(closet.get(f"/drafts/{closet.glasses}")["image_urls"]) == 1

    # The first one was better after all, and it is what the closet gets.
    draft = closet.choose(0).json()
    assert (draft["image_number"], draft["image_url"]) == (0, draft["image_urls"][0])
    assert closet.choose(2).status_code == 422
    url = f"{API}/drafts/{closet.top}/approve"
    item = closet.client.post(url, headers=closet.headers).json()
    assert closet.color(item["image_urls"]["cutout"]) == GREEN
    # A reviewed draft cannot change any more.
    assert closet.make(closet.top, catalog("blue")).status_code == 409
    assert closet.choose(1).status_code == 409


def test_the_image_is_made_from_the_saved_garment(
    closet: Closet, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    made_from: list[Garment] = []

    def make(garment: Garment) -> Any:
        made_from.append(garment)
        raise RuntimeError

    monkeypatch.setattr(drafts, "make_catalog_image", make)
    row = closet.row(closet.top)
    row.garment_type = "Tank Top"
    db.add(row)
    db.commit()

    def garment(**edits: str) -> Garment:
        url = f"{API}/drafts/{closet.top}"
        r = closet.client.patch(url, headers=closet.headers, json=edits)
        assert r.status_code == 200
        assert closet.make(closet.top, catalog("blue")).status_code == 503
        return made_from[-1]

    first = garment()
    assert first.image.getpixel((0, 0)) == (255, 0, 0, 255)
    assert first.original is not None and first.original.size == (8, 8)
    assert first.box == (1, 1, 7, 7)
    assert (first.category, first.type) == ("tops", "Tank Top")
    # The user's corrections count, unless they do not fit the taxonomy.
    assert garment(type="T-Shirt").type == "T-Shirt"
    assert garment(type="Jeans").type == "Tank Top"
    other = garment(category="bottoms")
    assert (other.category, other.type) == ("bottoms", "Jeans")
    assert garment(category="spaceships").category == "tops"


def test_a_failed_catalog_image_can_be_made_again(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    closet = Closet(client, db, monkeypatch, NO_CREDIT)
    draft = closet.get(f"/drafts/{closet.top}")
    assert CATALOG_WARNING in draft["warnings"]
    assert closet.color(draft["image_url"]) == RED  # The cut-out.

    # Another failure changes nothing, and the user can press again.
    assert closet.make(closet.top, NO_CREDIT).status_code == 503
    assert closet.get(f"/drafts/{closet.top}")["image_urls"] == draft["image_urls"]

    after = closet.make(closet.top, catalog("blue")).json()
    assert [closet.color(url) for url in after["image_urls"]] == [RED, BLUE]
    assert after["warnings"] == [w for w in draft["warnings"] if w != CATALOG_WARNING]


def test_no_more_images_than_the_limit_or_without_the_cut_out(
    closet: Closet, db: Session
) -> None:
    for number in range(2, drafts.MAX_IMAGES + 1):
        draft = closet.make(closet.top, catalog("blue")).json()
        assert draft["can_make_image"] is (number < drafts.MAX_IMAGES)
    r = closet.make(closet.top, catalog("blue"))
    assert r.status_code == 409
    assert r.json()["error"]["message"] == "No more images can be made of this piece"

    # Drafts from before this feature have no saved cut-out.
    row = closet.row(closet.glasses)
    row.garment_path, row.image_paths = None, []
    db.add(row)
    db.commit()
    old = closet.get(f"/drafts/{closet.glasses}")
    assert (old["can_make_image"], old["image_urls"]) == (False, [])
    assert old["image_url"]
    assert closet.make(closet.glasses, catalog("blue")).status_code == 409


def test_a_second_press_or_an_approval_meanwhile_is_handled(
    closet: Closet, monkeypatch: pytest.MonkeyPatch
) -> None:
    pressed: list[httpx.Response] = []
    url = f"{API}/drafts/{closet.top}"
    real = drafts.make_catalog_image

    def make(garment: Garment) -> Any:
        pressed.append(closet.client.post(f"{url}/images", headers=closet.headers))
        closet.client.post(f"{url}/approve", headers=closet.headers)
        return real(garment)

    monkeypatch.setattr(drafts, "make_catalog_image", make)
    files = set(media_path("cutouts").iterdir())
    r = closet.make(closet.top, catalog("blue"))
    # The second press pays for nothing, and the approved draft keeps its image.
    assert [p.status_code for p in pressed] == [409]
    assert r.status_code == 409
    assert len(closet.row(closet.top).image_paths) == 1
    assert set(media_path("cutouts").iterdir()) == files


def test_only_the_owner_makes_and_chooses_images(
    closet: Closet, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    owner = closet.headers
    closet.headers = authentication_token_from_email(
        client=closet.client, email=random_email(), db=db
    )
    assert closet.make(closet.top, catalog("blue")).status_code == 404
    assert closet.choose(0).status_code == 404
    closet.headers = {}
    assert closet.make(closet.top, catalog("blue")).status_code == 401

    # An account that may not upload photos may not spend money here either.
    closet.headers = owner
    monkeypatch.setattr(settings, "PHOTO_UPLOAD_EMAILS", "someone@example.com")
    assert closet.make(closet.top, catalog("blue")).status_code == 403


def test_the_files_are_deleted_with_the_review_or_the_account(
    closet: Closet, db: Session
) -> None:
    closet.make(closet.top, catalog("blue"))
    closet.make(closet.glasses, catalog("blue"))
    rows = [closet.row(closet.top), closet.row(closet.glasses)]
    top, glasses = ([media_path(p) for p in crud.draft_files(row)] for row in rows)
    assert len(top) == len(glasses) == 3

    url = f"{API}/drafts/{closet.top}/reject"
    closet.client.post(url, headers=closet.headers)
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr("app.cleanup.ORPHAN_GRACE_SECONDS", -60)
        run_cleanup(db)
    assert not any(file.exists() for file in top)
    assert all(file.exists() for file in glasses)
    row = closet.row(closet.top)
    assert (row.cutout_path, row.garment_path, row.image_paths) == (None, None, [])

    crud.delete_user(session=db, user=db.get_one(User, closet.job.owner_id))
    assert not any(file.exists() for file in glasses)


def test_the_admin_panel_shows_the_other_images(
    closet: Closet, db: Session, superuser_token_headers: dict[str, str]
) -> None:
    def admin(path: str) -> Any:
        r = closet.client.get(f"{API}/admin/{path}", headers=superuser_token_headers)
        assert r.status_code == 200
        return r.json()

    path = f"photos/{closet.job.upload_id}"
    before, seconds = admin(path), admin("totals")["average_seconds"]
    assert not any(step["another_image"] for step in before["steps"])
    closet.make(closet.top, NO_CREDIT)
    closet.make(closet.top, catalog("blue"))
    # As if the user asked an hour later.
    for step in db.exec(
        select(PipelineStep).where(
            col(PipelineStep.started_at) > closet.job.finished_at
        )
    ):
        step.started_at += timedelta(hours=1)
        db.add(step)
    db.commit()

    after = admin(path)
    later = [step for step in after["steps"] if step["another_image"]]
    names = ["blur_photo", "tilt_pictures", "make_catalog_image"]
    assert [(s["name"], s["garment"]) for s in later] == [(n, 0) for n in names * 2]
    assert "402" in later[2]["error"]
    # It costs money, but it changes neither the photo's time nor its result.
    assert after["cost_usd"] == pytest.approx(before["cost_usd"] + 0.04)
    assert after["seconds"] == before["seconds"]
    assert after["failed_steps"] == before["failed_steps"]
    assert admin("totals")["average_seconds"] == seconds

    def shown() -> tuple[int, ...]:
        return closet.color(admin(path)["garments"][0]["image_url"])

    assert shown() == pytest.approx(BLUE, abs=3)
    closet.choose(0)
    assert shown() == pytest.approx(GREEN, abs=3)
    assert "sk-secret" not in json.dumps(after)
