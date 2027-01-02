"""The pipeline's steps are saved for the admin panel."""

import base64
import io
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlmodel import Session, col, select

from app import crud, pipeline, worker
from app.core.config import settings
from app.models import PipelineStep, ProcessingJob, UploadPhoto, User
from app.stages import segmentation
from app.storage import media_path
from tests.scripts.test_worker import read_job, upload_photo


@pytest.fixture
def stages(monkeypatch: pytest.MonkeyPatch) -> None:
    """The real stages, with stand-ins for the services they call."""
    monkeypatch.setattr(pipeline.settings, "PIPELINE_ADAPTER", "stages")
    monkeypatch.setattr(settings, "SEGMENTATION_STAGE", "service")
    monkeypatch.setattr(settings, "SEGMENTATION_URL", "http://garments.test")
    monkeypatch.setattr(settings, "CATALOG_STAGE", "openrouter")
    monkeypatch.setattr(settings, "OPENROUTER_API_KEY", "sk-secret")
    monkeypatch.setattr(settings, "ATTRIBUTES_STAGE", "ollama")
    monkeypatch.setattr(settings, "OLLAMA_URL", "http://ollama.test")
    # The garments in these tests are only 6 x 6 pixels.
    monkeypatch.setattr(segmentation, "MIN_SHORT_SIDE", 6)
    monkeypatch.setattr(segmentation, "MIN_LONG_SIDE", 6)


def answer(
    monkeypatch: pytest.MonkeyPatch,
    garments: httpx.Response | Exception,
    catalog: httpx.Response | None = None,
) -> None:
    """What the garment service and OpenRouter answer. Ollama's answer is not JSON."""

    def post(url: str, **_: Any) -> httpx.Response:
        if "ollama.test" in url:
            response = httpx.Response(200, json={"response": "sorry"})
        elif "garments.test" in url:
            if isinstance(garments, Exception):
                raise garments
            response = garments
        else:
            response = catalog or catalog_answer()
        response.request = httpx.Request("POST", url)
        return response

    monkeypatch.setattr(httpx, "post", post)


def picture(color: str, size: tuple[int, int], kind: str = "PNG") -> str:
    output = io.BytesIO()
    Image.new("RGB" if kind == "JPEG" else "RGBA", size, color).save(output, kind)
    return base64.b64encode(output.getvalue()).decode()


def catalog_answer() -> httpx.Response:
    image = picture("green", (30, 40))
    body = {"data": [{"b64_json": image}], "usage": {"cost": 0.036}}
    return httpx.Response(200, json=body)


def garments_answer(*calls: dict[str, Any]) -> httpx.Response:
    """A top and glasses in the photo of 8 x 8 pixels."""
    items = [
        {"category": label, "cutout": picture(color, (6, 6)), "box": [1, 1, 7, 7]}
        for label, color in (("Tops", "red"), ("Accessories", "blue"))
    ]
    body: dict[str, Any] = {"model_version": "seg-1", "items": items}
    # A service on our own GPU does not report its calls.
    return httpx.Response(200, json=body | ({"calls": calls} if calls else {}))


def call(name: str, after: float, **values: Any) -> dict[str, Any]:
    return {
        "name": name,
        "model": "sam-3",
        "prompt": f"{name}?",
        "after": after,
        "seconds": 0.0001,
    } | values


def saved_steps(db: Session, job: ProcessingJob) -> list[PipelineStep]:
    """Garment by garment, because their catalog images are made at the same time."""
    return list(
        db.exec(
            select(PipelineStep)
            .where(PipelineStep.upload_id == job.upload_id)
            .order_by(
                col(PipelineStep.attempt),
                col(PipelineStep.garment).nulls_first(),
                col(PipelineStep.started_at),
            )
        ).all()
    )


@pytest.mark.usefixtures("stages")
def test_every_step_is_saved_in_order_with_what_went_in_and_out(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, job_id = upload_photo(client, db)
    answer(monkeypatch, garments_answer())
    assert worker.run_next_job() is True

    job = read_job(db, job_id)
    assert job.status == "ready_for_review"
    steps = saved_steps(db, job)
    # Accessories never send the photo, so nothing is blurred for them.
    assert [(s.name, s.garment) for s in steps] == [
        ("find_garments", None),
        ("blur_photo", 0),
        ("tilt_pictures", 0),
        ("make_catalog_image", 0),
        ("read_details", 0),
        ("tilt_pictures", 1),
        ("make_catalog_image", 1),
        ("read_details", 1),
    ]
    find, blur, tilt, catalog, details = steps[:5]
    assert find.model == "garment-extraction"
    assert '"category": "tops"' in (find.answer or "")
    assert len(find.input_images) == 1 and len(find.output_images) == 2
    # One picture used by several steps is one file, so the panel can link them.
    cutout = find.output_images[0]
    assert blur.model is None and blur.input_images == [cutout]
    assert tilt.input_images == [cutout, *blur.output_images]
    assert len(tilt.output_images) == 2 and catalog.input_images == tilt.output_images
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
def test_the_calls_inside_the_garment_service_are_steps_too(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    marked = picture("blue", (4, 8), "JPEG")
    calls = [
        call("find_person", 0.0001, area=[0, 0, 8, 8], answer='{"found": 0}'),
        call("list_garments", 0.0002, model="muse"),
        call("find_garment", 0.0003, area=[0, 0, 4, 8], pictures=[marked, marked]),
        call("find_garment", 0.0004, area=[0, 0, 4, 8], turns=1, pictures=["broken"]),
    ]
    _, job_id = upload_photo(client, db)
    answer(monkeypatch, garments_answer(*calls))
    assert worker.run_next_job() is True

    job = read_job(db, job_id)
    assert job.status == "ready_for_review"
    steps = saved_steps(db, job)
    person, listed, find, turned, cut, blur = steps[:6]
    assert [(s.name, s.model, s.garment) for s in steps[:6]] == [
        ("find_person", "sam-3", None),
        ("list_garments", "muse", None),
        ("find_garment", "sam-3", None),
        ("find_garment", "sam-3", None),
        ("cut_out_garments", None, None),
        ("blur_photo", None, 0),
    ]
    assert person.prompt == "find_person?" and person.answer == '{"found": 0}'
    # The whole photo is one file; a part of it is another, turned as it was sent.
    assert person.input_images == listed.input_images == cut.input_images
    sizes = []
    for step in (person, find, turned):
        with Image.open(media_path(step.input_images[0])) as image:
            sizes.append(image.size)
    assert sizes == [(8, 8), (4, 8), (8, 4)]
    # A picture that cannot be read never fails the photo.
    assert len(find.output_images) == 2 and turned.output_images == []
    assert blur.input_images == cut.output_images[:1]
    # Cutting out starts when the last call ends, so no second is counted twice.
    waited = (cut.started_at - person.started_at).total_seconds()
    assert waited == pytest.approx(0.0004)


@pytest.mark.usefixtures("stages")
def test_a_failed_call_inside_the_garment_service_is_the_failed_step(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    late = "SAM 3 (Roboflow) did not answer in time"
    calls = [call("find_person", 0), call("list_garments", 1, error=late)]
    _, job_id = upload_photo(client, db)
    answer(monkeypatch, httpx.Response(502, json={"detail": late, "calls": calls}))
    assert worker.run_next_job() is True

    job = read_job(db, job_id)
    assert job.status == "queued"
    assert [(s.name, s.error) for s in saved_steps(db, job)] == [
        ("find_person", None),
        ("list_garments", late),
    ]


@pytest.mark.usefixtures("stages")
def test_a_garment_that_is_too_small_gets_no_draft(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, job_id = upload_photo(client, db)
    answer(monkeypatch, garments_answer())
    monkeypatch.setattr(segmentation, "MIN_LONG_SIDE", 7)
    assert worker.run_next_job() is True

    job = read_job(db, job_id)
    assert job.status == "ready_for_review"
    # Nothing is paid for it, and the admin panel says why it is missing.
    [find] = saved_steps(db, job)
    assert find.output_images == []
    assert (find.answer or "").count("too small to use: 6 x 6 pixels") == 2


@pytest.mark.usefixtures("stages")
def test_the_step_says_what_the_service_left_out(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, job_id = upload_photo(client, db)
    left_out = [{"name": "gold necklace", "reason": "jewelry in a full look"}]
    body = garments_answer().json() | {"left_out": left_out}
    answer(monkeypatch, httpx.Response(200, json=body))
    assert worker.run_next_job() is True

    job = read_job(db, job_id)
    find = saved_steps(db, job)[0]
    assert '"left_out": "jewelry in a full look"' in (find.answer or "")
    assert len(find.output_images) == 2


@pytest.mark.usefixtures("stages")
def test_a_failed_catalog_image_keeps_its_error(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, job_id = upload_photo(client, db)
    answer(monkeypatch, garments_answer(), httpx.Response(402, text="no credit left"))
    assert worker.run_next_job() is True

    steps = saved_steps(db, read_job(db, job_id))
    catalog = next(s for s in steps if s.name == "make_catalog_image")
    assert "402: no credit left" in (catalog.error or "")
    assert catalog.output_images == [] and catalog.cost_usd is None


@pytest.mark.usefixtures("stages")
def test_the_steps_of_failed_attempts_are_kept(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, job_id = upload_photo(client, db)
    answer(monkeypatch, httpx.ReadTimeout("no answer"))
    while worker.run_next_job():
        pass

    job = read_job(db, job_id)
    assert job.status == "failed"
    assert [(s.attempt, s.error) for s in saved_steps(db, job)] == [
        (n, "ReadTimeout: no answer") for n in (1, 2, 3)
    ]


@pytest.mark.usefixtures("stages")
def test_a_photo_works_when_its_steps_cannot_be_saved(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    def full_disk(_image: Image.Image) -> str:
        raise OSError("disk full")

    _, job_id = upload_photo(client, db)
    answer(monkeypatch, garments_answer())
    monkeypatch.setattr(worker, "save_step_image", full_disk)
    assert worker.run_next_job() is True

    job = read_job(db, job_id)
    assert job.status == "ready_for_review"
    assert saved_steps(db, job) == []
    assert db.get_one(UploadPhoto, job.upload_id)
