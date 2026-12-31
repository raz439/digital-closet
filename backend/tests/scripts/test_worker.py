import io
import os
import signal
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlmodel import Session, delete, select

from app import pipeline, worker
from app.core.config import settings
from app.models import DraftGarment, ProcessingJob, UploadPhoto, get_datetime_utc
from app.stages import run
from app.stages.contract import DraftResult, Garment
from app.taxonomy import validate_clothing_values
from tests.utils.user import authentication_token_from_email
from tests.utils.utils import random_email


def upload_photo(client: TestClient, db: Session) -> tuple[dict[str, str], uuid.UUID]:
    """Empty the job queue, then upload one photo; returns headers and job id."""
    db.execute(delete(UploadPhoto))
    db.commit()
    headers = authentication_token_from_email(
        client=client, email=random_email(), db=db
    )
    return headers, add_photo(client, headers)


def add_photo(client: TestClient, headers: dict[str, str]) -> uuid.UUID:
    photo = io.BytesIO()
    Image.new("RGB", (8, 8), "white").save(photo, format="PNG")
    r = client.post(
        f"{settings.API_V1_STR}/photo-uploads/",
        headers=headers,
        files={"file": ("shirt.png", photo.getvalue())},
    )
    return uuid.UUID(r.json()["job_id"])


def read_job(db: Session, job_id: uuid.UUID) -> ProcessingJob:
    db.expire_all()
    return db.get_one(ProcessingJob, job_id)


def test_worker_turns_an_upload_into_drafts(client: TestClient, db: Session) -> None:
    headers, job_id = upload_photo(client, db)

    assert worker.run_next_job() is True
    assert worker.run_next_job() is False

    job = client.get(f"{settings.API_V1_STR}/jobs/{job_id}", headers=headers).json()
    assert job["status"] == "ready_for_review"
    assert len(job["draft_ids"]) == 1
    draft = db.get_one(DraftGarment, uuid.UUID(job["draft_ids"][0]))
    assert draft.review_state == "pending"
    assert draft.model_version == "fake-1"
    predicted = {
        k: v for k, v in draft.predicted.items() if k not in ("name", "warnings")
    }
    validate_clothing_values(**predicted)  # The fake draft can be approved as is.
    assert read_job(db, job_id).attempts == 1


def test_the_stages_give_drafts_with_their_own_images(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    headers, job_id = upload_photo(client, db)
    monkeypatch.setattr(pipeline.settings, "PIPELINE_ADAPTER", "stages")
    red, blue = (Image.new("RGBA", (9, 9), color) for color in ("red", "blue"))
    garments = [Garment(red, "tops", "seg-1"), Garment(blue, "shoes", "seg-1")]
    monkeypatch.setattr(run, "find_garments", lambda _path: garments)

    assert worker.run_next_job() is True

    job = client.get(f"{settings.API_V1_STR}/jobs/{job_id}", headers=headers).json()
    assert job["status"] == "ready_for_review"
    pixels = {}
    for draft_id in job["draft_ids"]:
        url = f"{settings.API_V1_STR}/drafts/{draft_id}"
        draft = client.get(url, headers=headers).json()
        image = client.get(draft["image_url"])
        with Image.open(io.BytesIO(image.content)) as saved:
            pixels[draft["values"]["category"]] = saved.convert("RGBA").getpixel((0, 0))
        item = client.post(f"{url}/approve", headers=headers)
        assert item.status_code == 200
        assert set(item.json()["image_urls"]) == {"cutout", "preview"}
    assert pixels == {"tops": (255, 0, 0, 255), "shoes": (0, 0, 255, 255)}


def test_a_failing_job_is_retried_then_marked_failed(
    client: TestClient, db: Session
) -> None:
    _, job_id = upload_photo(client, db)

    with patch("app.worker.process_photo", side_effect=RuntimeError("model crashed")):
        statuses = []
        for _ in range(3):
            assert worker.run_next_job() is True
            statuses.append(read_job(db, job_id).status)
        assert worker.run_next_job() is False

    assert statuses == ["queued", "queued", "failed"]
    job = read_job(db, job_id)
    assert job.error == worker.FAILED_MESSAGE
    assert "crashed" not in job.error
    upload_drafts = select(DraftGarment).where(DraftGarment.upload_id == job.upload_id)
    assert db.exec(upload_drafts).all() == []


def test_startup_requeues_jobs_stuck_for_over_ten_minutes(
    client: TestClient, db: Session
) -> None:
    _, job_id = upload_photo(client, db)
    with Session(db.get_bind()) as session:
        assert worker.claim_next_job(session) is not None

    def stuck_for(minutes: int, attempts: int) -> int:
        job = read_job(db, job_id)
        job.started_at = get_datetime_utc() - timedelta(minutes=minutes)
        job.attempts = attempts
        db.add(job)
        db.commit()
        with Session(db.get_bind()) as session:
            return worker.requeue_stuck_jobs(session)

    assert stuck_for(5, 1) == 0
    assert read_job(db, job_id).status == "processing"
    assert stuck_for(11, 3) == 1
    assert read_job(db, job_id).status == "failed"

    job = read_job(db, job_id)
    job.status, job.attempts, job.finished_at = "processing", 1, None
    job.started_at = get_datetime_utc() - timedelta(minutes=11)
    db.add(job)
    db.commit()
    with Session(db.get_bind()) as session:
        assert worker.requeue_stuck_jobs(session) == 1
    assert read_job(db, job_id).status == "queued"


def test_users_take_turns_so_a_big_batch_holds_up_nobody(
    client: TestClient, db: Session
) -> None:
    first_user, first = upload_photo(client, db)
    batch = [first, *(add_photo(client, first_user) for _ in range(3))]
    other_user = authentication_token_from_email(
        client=client, email=random_email(), db=db
    )
    late = [add_photo(client, other_user) for _ in range(2)]

    order = []
    with Session(db.get_bind()) as session:
        while job := worker.claim_next_job(session):
            order.append(job.id)

    assert order == [batch[0], late[0], batch[1], late[1], batch[2], batch[3]]


def test_two_workers_process_two_photos_at_the_same_time(
    client: TestClient, db: Session
) -> None:
    headers, first = upload_photo(client, db)
    second = add_photo(client, headers)
    both_here = threading.Barrier(2, timeout=10)

    def process(photo: Path) -> list[DraftResult]:
        both_here.wait()  # Fails unless the other photo is in progress too.
        return pipeline.fake_process_photo(photo)

    with (
        patch("app.worker.process_photo", side_effect=process),
        ThreadPoolExecutor() as pool,
    ):
        workers = [pool.submit(worker.run_next_job) for _ in range(2)]
        assert [w.result() for w in workers] == [True, True]

    for job_id in (first, second):
        job = read_job(db, job_id)
        assert (job.status, job.attempts) == ("ready_for_review", 1)


def test_a_slow_photo_is_not_started_again_by_another_worker(
    client: TestClient, db: Session
) -> None:
    """Starting it again would pay for its catalog images twice."""
    _, job_id = upload_photo(client, db)

    def process(_photo: Path) -> list[DraftResult]:
        job = read_job(db, job_id)
        job.started_at = get_datetime_utc() - timedelta(minutes=11)
        db.add(job)
        db.commit()
        with Session(db.get_bind()) as other_worker:
            assert worker.requeue_stuck_jobs(other_worker) == 0
        raise SystemExit  # Now this worker crashes.

    with patch("app.worker.process_photo", side_effect=process):
        with pytest.raises(SystemExit):
            worker.run_next_job()

    assert read_job(db, job_id).status == "processing"
    with Session(db.get_bind()) as other_worker:
        assert worker.requeue_stuck_jobs(other_worker) == 1
    assert read_job(db, job_id).status == "queued"


def test_main_requeues_then_polls_every_two_seconds() -> None:
    with (
        patch("app.worker.requeue_stuck_jobs", return_value=0) as requeue,
        patch("app.worker.run_nightly_cleanup") as cleanup,
        patch("app.worker.run_next_job", side_effect=[True, False]),
        patch("app.worker.time.sleep", side_effect=KeyboardInterrupt) as sleep,
    ):
        with pytest.raises(KeyboardInterrupt):
            worker.main()
    requeue.assert_called_once()
    cleanup.assert_called_once()
    sleep.assert_called_once_with(2)


def test_a_worker_told_to_stop_finishes_its_photo_and_takes_no_new_one() -> None:
    finished = []

    def job() -> bool:
        os.kill(os.getpid(), signal.SIGTERM)
        finished.append(True)
        return True

    before = signal.getsignal(signal.SIGTERM)
    try:
        with (
            patch("app.worker.requeue_stuck_jobs", return_value=0),
            patch("app.worker.run_nightly_cleanup"),
            patch("app.worker.run_next_job", side_effect=job),
        ):
            worker.main()
    finally:
        signal.signal(signal.SIGTERM, before)
    assert finished == [True]


def run_main_with_clock(job_seconds: float, jobs: int) -> tuple[int, int]:
    """Run the worker loop for a number of jobs, each taking job_seconds on a
    fake clock; return how often stuck jobs were requeued and files cleaned."""
    now = [0.0]
    done = [0]

    def job() -> bool:
        if done[0] == jobs:
            raise KeyboardInterrupt
        done[0] += 1
        now[0] += job_seconds
        return True

    with (
        patch("app.worker.time.monotonic", side_effect=lambda: now[0]),
        patch("app.worker.requeue_stuck_jobs", return_value=0) as requeue,
        patch("app.worker.run_nightly_cleanup") as cleanup,
        patch("app.worker.run_next_job", side_effect=job),
    ):
        with pytest.raises(KeyboardInterrupt):
            worker.main()
    return requeue.call_count, cleanup.call_count


def test_main_requeues_every_minute_and_cleans_up_once_a_day() -> None:
    # Jobs of 30 seconds: sweeps at 0, 60 and 120 seconds; one cleanup.
    assert run_main_with_clock(30, 5) == (3, 1)
    # Jobs of 12 hours: the cleanup runs at the start and after a day.
    assert run_main_with_clock(12 * 3600, 3)[1] == 2


def test_a_failing_cleanup_never_stops_the_worker() -> None:
    with patch("app.worker.run_cleanup", side_effect=OSError("disk")):
        worker.run_nightly_cleanup()
