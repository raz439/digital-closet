import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, delete

from app.core.config import settings
from app.models import DraftGarment, PipelineStep, ProcessingJob, UploadPhoto, User
from tests.scripts.test_worker import add_photo, read_job, upload_photo
from tests.utils.user import authentication_token_from_email
from tests.utils.utils import random_email

ADMIN = f"{settings.API_V1_STR}/admin"
# 23:30 on Dec 28 in Israel, so a later step belongs to the next day.
START = datetime(2026, 12, 28, 21, 30, tzinfo=UTC)


def step(job: ProcessingJob, name: str, after: float, **values: object) -> PipelineStep:
    return PipelineStep.model_validate(
        {
            "upload_id": job.upload_id,
            "attempt": 2,
            "name": name,
            "model": name,
            "started_at": START + timedelta(seconds=after),
            "seconds": 10,
        }
        | values
    )


@pytest.fixture
def photo(client: TestClient, db: Session) -> uuid.UUID:
    """A photo with two garments that worked on the second try. The catalog image
    of the second garment failed."""
    db.execute(delete(PipelineStep))
    _, job_id = upload_photo(client, db)
    job = read_job(db, job_id)
    job.status, job.attempts = "ready_for_review", 2
    job.started_at, job.finished_at = START, START + timedelta(seconds=3605)
    catalog = "make_catalog_image"
    db.add_all(
        [
            job,
            step(job, "find_garments", 0, attempt=1, error="TimeoutError: busy"),
            step(job, "find_person", 15, input_images=["steps/photo.webp"], seconds=5),
            step(
                job,
                "cut_out_garments",
                20,
                model=None,
                input_images=["steps/photo.webp"],
                output_images=["steps/cut0.webp", "steps/cut1.webp"],
            ),
            step(job, "blur_photo", 30, garment=0, model=None),
            # The garments overlap in time, and the panel keeps each one's steps together.
            step(job, "blur_photo", 31, garment=1, model=None),
            step(
                job,
                catalog,
                40,
                garment=0,
                prompt="Make it",
                cost_usd=0.036,
                output_images=["steps/catalog0.webp"],
            ),
            step(job, catalog, 3600, garment=1, error="RuntimeError: 402", seconds=5),
        ]
    )
    for name in ("Red tee", "Blue shoes"):
        predicted = {"name": name, "category": "tops", "colors": ["red"]}
        draft = DraftGarment(
            upload_id=job.upload_id,
            owner_id=job.owner_id,
            predicted=predicted,
            model_version="test-1",
        )
        db.add(draft)
        db.flush()
    # The user has rejected the shoes and not decided about the tee.
    draft.review_state = "rejected"
    db.add(draft)
    db.commit()
    return job.upload_id


def test_only_admins_can_open_the_admin_panel(
    client: TestClient, photo: uuid.UUID, normal_user_token_headers: dict[str, str]
) -> None:
    for path in ("users", "photos", f"photos/{photo}", "totals"):
        assert client.get(f"{ADMIN}/{path}").status_code == 401
        r = client.get(f"{ADMIN}/{path}", headers=normal_user_token_headers)
        assert r.status_code == 403


def test_a_photo_shows_its_steps_and_what_the_user_got(
    client: TestClient, photo: uuid.UUID, superuser_token_headers: dict[str, str]
) -> None:
    r = client.get(f"{ADMIN}/photos/{photo}", headers=superuser_token_headers)
    assert r.status_code == 200
    detail = r.json()
    assert [(s["name"], s["attempt"], s["garment"]) for s in detail["steps"]] == [
        ("find_garments", 1, None),
        ("find_person", 2, None),
        ("cut_out_garments", 2, None),
        ("blur_photo", 2, 0),
        ("make_catalog_image", 2, 0),
        ("blur_photo", 2, 1),
        ("make_catalog_image", 2, 1),
    ]
    assert detail["steps"][4]["prompt"] == "Make it"
    assert "steps/catalog0.webp?expires=" in detail["steps"][4]["output_urls"][0]
    assert (detail["ai_calls"], detail["cost_usd"]) == (4, 0.036)
    # From the start of the first step to the end of the last one.
    assert detail["seconds"] == pytest.approx(3605)
    assert detail["failed_steps"] == ["make_catalog_image"]
    # The first try ended with a failed step, so it was not interrupted.
    assert detail["interrupted"] == []
    # A garment without a catalog image shows its cut-out.
    assert [
        (g["name"], g["image_url"].split("?")[0].split("/")[-1])
        for g in detail["garments"]
    ] == [("Red tee", "catalog0.webp"), ("Blue shoes", "cut1.webp")]

    assert [g["review_state"] for g in detail["garments"]] == ["pending", "rejected"]

    r = client.get(f"{ADMIN}/photos", headers=superuser_token_headers)
    del detail["steps"]
    assert r.json() == {"data": [detail], "count": 1}

    r = client.get(f"{ADMIN}/photos/{uuid.uuid4()}", headers=superuser_token_headers)
    assert r.status_code == 404


def test_a_try_that_ended_without_a_failed_step_was_interrupted(
    client: TestClient, db: Session, superuser_token_headers: dict[str, str]
) -> None:
    _, job_id = upload_photo(client, db)
    job = read_job(db, job_id)
    # The first try survived an error, and was then cut off. The second one was cut off
    # before its first step ended.
    db.add_all(
        [
            step(job, "find_garments", 0, attempt=1),
            step(job, "read_details", 10, attempt=1, error="TimeoutError: busy"),
            step(job, "blur_photo", 20, attempt=1),
            # A garment that failed does not end the try.
            step(job, "make_catalog_image", 30, attempt=1, garment=0, error="busy"),
        ]
    )

    def interrupted(status: str, attempts: int) -> list[int]:
        job.status, job.attempts = status, attempts
        job.started_at = None if status == "queued" else START
        job.finished_at = None if status in ("queued", "processing") else START
        db.add(job)
        db.commit()
        r = client.get(f"{ADMIN}/photos", headers=superuser_token_headers)
        [photo] = r.json()["data"]
        result: list[int] = photo["interrupted"]
        return result

    assert interrupted("processing", 1) == []
    assert interrupted("queued", 1) == [1]
    assert interrupted("ready_for_review", 3) == [1, 2]
    assert interrupted("failed", 3) == [1, 2, 3]


def test_a_photo_without_recorded_steps_is_listed(
    client: TestClient, db: Session, superuser_token_headers: dict[str, str]
) -> None:
    upload_photo(client, db)
    [photo] = client.get(f"{ADMIN}/photos", headers=superuser_token_headers).json()[
        "data"
    ]
    assert photo["status"] == "queued" and "originals/" in photo["photo_url"]
    assert photo["ai_calls"] is photo["seconds"] is photo["cost_usd"] is None


@pytest.mark.usefixtures("photo")
def test_totals_add_up_all_photos(
    client: TestClient, db: Session, superuser_token_headers: dict[str, str]
) -> None:
    totals = client.get(f"{ADMIN}/totals", headers=superuser_token_headers).json()
    assert totals["photos"] == 1
    assert totals["average_seconds"] == pytest.approx(3605)
    assert {s["name"]: s for s in totals["steps"]}["make_catalog_image"] == {
        "name": "make_catalog_image",
        "model": "make_catalog_image",
        "runs": 2,
        "failed": 1,
        "seconds": 15,
        "slowest": 10,
        "cost_usd": 0.036,
    }
    assert totals["days"] == [
        {"day": "2026-12-28", "cost_usd": 0.036},
        {"day": "2026-12-29", "cost_usd": 0},
    ]

    db.execute(delete(UploadPhoto))
    db.commit()
    totals = client.get(f"{ADMIN}/totals", headers=superuser_token_headers).json()
    assert totals == {"photos": 0, "average_seconds": 0, "steps": [], "days": []}


def test_the_photos_and_totals_of_one_user(
    client: TestClient,
    db: Session,
    photo: uuid.UUID,
    superuser_token_headers: dict[str, str],
) -> None:
    owner = db.get_one(UploadPhoto, photo).owner_id
    headers = authentication_token_from_email(
        client=client, email=random_email(), db=db
    )
    other = read_job(db, add_photo(client, headers))
    db.add(step(other, "find_person", 0))
    named = db.get_one(User, other.owner_id)
    named.full_name = "Aaron"
    db.add(named)
    db.commit()

    def read(path: str, **params: object) -> Any:
        r = client.get(
            f"{ADMIN}/{path}", headers=superuser_token_headers, params=params
        )
        assert r.status_code == 200
        return r.json()

    # Only users with photos are listed. One without a name shows the email address.
    email = db.get_one(User, owner).email
    users = [
        {"id": str(named.id), "name": "Aaron", "email": named.email},
        {"id": str(owner), "name": email, "email": email},
    ]
    assert read("users") == users

    assert read("photos")["count"] == 2
    photos = read("photos", owner_id=owner)
    assert [p["id"] for p in photos["data"]] == [str(photo)]
    assert photos["count"] == 1
    assert read("photos", owner_id=uuid.uuid4()) == {"data": [], "count": 0}

    assert read("totals")["photos"] == 2
    totals = read("totals", owner_id=named.id)
    assert (totals["photos"], totals["average_seconds"]) == (1, 10)
    assert [s["name"] for s in totals["steps"]] == ["find_person"]
    assert totals["days"] == [{"day": "2026-12-28", "cost_usd": 0}]
