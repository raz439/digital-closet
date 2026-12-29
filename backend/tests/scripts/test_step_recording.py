"""The pipeline's steps are saved for the admin panel."""

import base64
import io
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlmodel import Session, col, select

from app import crud, pipeline, worker
from app.core.config import settings
from app.models import PipelineStep, ProcessingJob, UploadPhoto, User
from app.stages import run
from app.stages.contract import Garment
from app.storage import media_path
from tests.scripts.test_worker import read_job, upload_photo


@pytest.fixture
def stages(monkeypatch: pytest.MonkeyPatch) -> None:
    """The real stages, with a top and glasses found in the photo."""
    monkeypatch.setattr(pipeline.settings, "PIPELINE_ADAPTER", "stages")
    monkeypatch.setattr(settings, "CATALOG_STAGE", "openrouter")
    monkeypatch.setattr(settings, "OPENROUTER_API_KEY", "sk-secret")
    monkeypatch.setattr(settings, "ATTRIBUTES_STAGE", "ollama")
    monkeypatch.setattr(settings, "OLLAMA_URL", "http://ollama.test")
    photo = Image.new("RGB", (60, 80), "gray")

    def garment(color: str, category: str) -> Garment:
        cutout = Image.new("RGBA", (20, 20), color)
        return Garment(cutout, category, "seg-1", original=photo, box=(5, 5, 25, 25))

    garments = [garment("red", "tops"), garment("blue", "accessories")]
    monkeypatch.setattr(run, "find_garments", lambda _path: garments)


def answer(monkeypatch: pytest.MonkeyPatch, catalog: httpx.Response) -> None:
    """OpenRouter gives this answer, and Ollama one that is not JSON."""

    def post(url: str, **_: Any) -> httpx.Response:
        response = catalog
        if "ollama.test" in url:
            response = httpx.Response(200, json={"response": "sorry"})
        response.request = httpx.Request("POST", url)
        return response

    monkeypatch.setattr(httpx, "post", post)


def catalog_answer() -> httpx.Response:
    output = io.BytesIO()
    Image.new("RGBA", (30, 40), "green").save(output, format="PNG")
    image = base64.b64encode(output.getvalue()).decode()
    body = {"data": [{"b64_json": image}], "usage": {"cost": 0.036}}
    return httpx.Response(200, json=body)


def saved_steps(db: Session, job: ProcessingJob) -> list[PipelineStep]:
    return list(
        db.exec(
            select(PipelineStep)
            .where(PipelineStep.upload_id == job.upload_id)
            .order_by(col(PipelineStep.started_at))
        ).all()
    )


@pytest.mark.usefixtures("stages")
def test_every_step_is_saved_in_order_with_what_went_in_and_out(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, job_id = upload_photo(client, db)
    answer(monkeypatch, catalog_answer())
    assert worker.run_next_job() is True

    job = read_job(db, job_id)
    assert job.status == "ready_for_review"
    steps = saved_steps(db, job)
    # Accessories never send the photo, so nothing is blurred for them.
    assert [(s.name, s.garment) for s in steps] == [
        ("find_garments", None),
        ("blur_photo", 0),
        ("make_catalog_image", 0),
        ("read_details", 0),
        ("make_catalog_image", 1),
        ("read_details", 1),
    ]
    find, blur, catalog, details = steps[:4]
    assert find.model == "seg-1" and '"category": "tops"' in (find.answer or "")
    assert len(find.output_images) == 2
    # One picture used by several steps is one file, so the panel can link them.
    cutout = find.output_images[0]
    assert blur.model is None and blur.input_images == [cutout]
    assert catalog.input_images == [cutout, *blur.output_images]
    assert details.input_images == catalog.output_images
    assert catalog.model == settings.OPENROUTER_MODEL and catalog.cost_usd == 0.036
    assert catalog.prompt and catalog.error is None
    # An answer that cannot be used is kept next to the error.
    assert details.prompt and details.answer == "sorry"
    assert (details.error or "").startswith("ValidationError")
    assert all(s.seconds >= 0 and s.attempt == 1 for s in steps)
    for path in (*find.output_images, *blur.output_images, *catalog.output_images):
        with Image.open(media_path(path)) as image:
            assert image.format == "WEBP"
    assert "sk-secret" not in "".join(s.model_dump_json() for s in steps)

    # Deleting the account deletes the pictures too.
    files = {media_path(p) for s in steps for p in s.input_images + s.output_images}
    assert all(file.exists() for file in files)
    crud.delete_user(session=db, user=db.get_one(User, job.owner_id))
    assert not any(file.exists() for file in files)


@pytest.mark.usefixtures("stages")
def test_a_failed_catalog_image_keeps_its_error(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, job_id = upload_photo(client, db)
    answer(monkeypatch, httpx.Response(402, text="no credit left"))
    assert worker.run_next_job() is True

    steps = saved_steps(db, read_job(db, job_id))
    catalog = next(s for s in steps if s.name == "make_catalog_image")
    assert "402: no credit left" in (catalog.error or "")
    assert catalog.output_images == [] and catalog.cost_usd is None


@pytest.mark.usefixtures("stages")
def test_the_steps_of_failed_attempts_are_kept(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    def fail(_path: Path) -> list[Garment]:
        raise TimeoutError("no answer")

    _, job_id = upload_photo(client, db)
    monkeypatch.setattr(run, "find_garments", fail)
    while worker.run_next_job():
        pass

    job = read_job(db, job_id)
    assert job.status == "failed"
    assert [(s.attempt, s.error) for s in saved_steps(db, job)] == [
        (n, "TimeoutError: no answer") for n in (1, 2, 3)
    ]


@pytest.mark.usefixtures("stages")
def test_a_photo_works_when_its_steps_cannot_be_saved(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    def full_disk(_image: Image.Image) -> str:
        raise OSError("disk full")

    _, job_id = upload_photo(client, db)
    answer(monkeypatch, catalog_answer())
    monkeypatch.setattr(worker, "save_step_image", full_disk)
    assert worker.run_next_job() is True

    job = read_job(db, job_id)
    assert job.status == "ready_for_review"
    assert saved_steps(db, job) == []
    assert db.get_one(UploadPhoto, job.upload_id)
