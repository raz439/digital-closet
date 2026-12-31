import base64
import io
from pathlib import Path
from typing import Any

import httpx
import pytest
from PIL import Image
from pydantic import ValidationError

from app.core.config import settings
from app.stages import run, segmentation
from app.taxonomy import get_taxonomy

SIZE = (300, 400)


def item(category: str, box: tuple[int, int, int, int]) -> dict[str, Any]:
    left, top, right, bottom = box
    output = io.BytesIO()
    Image.new("RGBA", (right - left, bottom - top), (255, 0, 0, 128)).save(
        output, format="PNG"
    )
    return {
        "category": category,
        "colors": ["red"],
        "confidence": 0.9,
        "cutout": base64.b64encode(output.getvalue()).decode(),
        "box": list(box),
    }


SHIRT = item("Tops", (10, 20, 110, 170))
SHOES = item("Shoes", (50, 300, 120, 390))


@pytest.fixture
def photo(tmp_path: Path) -> Path:
    path = tmp_path / "photo.jpg"
    Image.new("RGB", SIZE, "white").save(path, format="JPEG")
    return path


def answer_with(
    monkeypatch: pytest.MonkeyPatch, answer: Any, status: int = 200
) -> list[dict[str, Any]]:
    """Turn the service on, with one that gives this answer."""
    sent: list[dict[str, Any]] = []

    def post(url: str, **options: Any) -> httpx.Response:
        sent.append({"url": url, **options})
        if isinstance(answer, Exception):
            raise answer
        return httpx.Response(status, json=answer, request=httpx.Request("POST", url))

    monkeypatch.setattr(httpx, "post", post)
    monkeypatch.setattr(settings, "SEGMENTATION_STAGE", "service")
    monkeypatch.setattr(settings, "SEGMENTATION_URL", "http://service.test:8002/")
    return sent


def garments_answer(*items: dict[str, Any]) -> dict[str, Any]:
    return {"model_version": "garment-extraction-1", "items": list(items)}


def test_the_service_is_off_by_default(
    monkeypatch: pytest.MonkeyPatch, photo: Path
) -> None:
    sent = answer_with(monkeypatch, garments_answer())
    monkeypatch.setattr(settings, "SEGMENTATION_STAGE", "fake")
    [garment] = segmentation.find_garments(photo)
    assert garment.model_version == "fake-1"
    assert sent == []


def test_one_garment_for_each_item(
    monkeypatch: pytest.MonkeyPatch, photo: Path
) -> None:
    sent = answer_with(monkeypatch, garments_answer(SHIRT, SHOES))
    shirt, shoes = segmentation.find_garments(photo)

    [request] = sent
    assert request["url"] == "http://service.test:8002/api/garment-extraction"
    assert request["files"]["file"][1] == photo.read_bytes()
    assert request["timeout"] == settings.SEGMENTATION_TIMEOUT_SECONDS
    assert (shirt.category, shoes.category) == ("tops", "shoes")
    assert shirt.model_version == "garment-extraction-1"
    assert shirt.box == (10, 20, 110, 170)
    assert shirt.image.size == (100, 150)
    assert shirt.image.mode == "RGBA"
    assert shirt.image.getpixel((0, 0)) == (255, 0, 0, 128)
    assert shirt.original is not None
    assert shirt.original.size == SIZE


def test_every_label_of_the_taxonomy_is_known(
    monkeypatch: pytest.MonkeyPatch, photo: Path
) -> None:
    categories = get_taxonomy().categories
    items = [item(c.label, (0, 0, 80, 80)) for c in categories.values()]
    answer_with(monkeypatch, garments_answer(*items))
    found = segmentation.find_garments(photo)
    assert [garment.category for garment in found] == list(categories)


@pytest.mark.parametrize(
    ("sent", "kept"),
    [
        ({"type": "Tank Top"}, "Tank Top"),
        ({"type": None}, None),
        ({}, None),  # A service from before it sent types.
        ({"type": "Jeans"}, None),  # Not a type of tops.
    ],
)
def test_a_type_that_does_not_fit_never_fails_the_photo(
    monkeypatch: pytest.MonkeyPatch,
    photo: Path,
    sent: dict[str, Any],
    kept: str | None,
) -> None:
    answer_with(monkeypatch, garments_answer({**SHIRT, **sent}))
    [garment] = segmentation.find_garments(photo)
    assert garment.type == kept


def test_the_original_is_upright(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    exif = Image.Exif()
    exif[0x0112] = 6  # Turn it a quarter to show it.
    path = tmp_path / "turned.jpg"
    Image.new("RGB", (400, 300), "white").save(path, format="JPEG", exif=exif)
    answer_with(monkeypatch, garments_answer(SHIRT))
    [garment] = segmentation.find_garments(path)
    assert garment.original is not None
    assert garment.original.size == (300, 400)


def test_a_photo_without_garments(monkeypatch: pytest.MonkeyPatch, photo: Path) -> None:
    answer_with(monkeypatch, garments_answer())
    assert segmentation.find_garments(photo) == []


@pytest.mark.parametrize(
    "size, kept",
    [
        ((12, 28), False),  # An earring on the live site, which became a "watch".
        ((112, 53), True),  # A choker on the live site.
        ((40, 40), False),
        ((250, 20), True),  # A thin belt.
        ((250, 14), False),  # Seedream refuses it.
        ((15, 64), True),
    ],
)
def test_a_garment_that_is_too_small_is_left_out(
    monkeypatch: pytest.MonkeyPatch, photo: Path, size: tuple[int, int], kept: bool
) -> None:
    small = item("Accessories", (0, 0, *size))
    answer_with(monkeypatch, garments_answer(small, SHIRT))
    found = segmentation.find_garments(photo)
    assert [g.category for g in found] == ["accessories"] * kept + ["tops"]


@pytest.mark.parametrize(
    "answer, status, error",
    [
        (httpx.ReadTimeout("late"), 200, httpx.ReadTimeout),
        ({"detail": "SAM 3 did not answer in time"}, 502, httpx.HTTPStatusError),
        ({}, 200, ValidationError),
        (garments_answer({"category": "Tops"}), 200, ValidationError),
        (garments_answer(SHIRT | {"category": "Hats"}), 200, KeyError),
        (garments_answer(SHIRT | {"box": [0, 0, 5, 5]}), 200, ValueError),
    ],
)
def test_a_failure_fails_the_photo(
    monkeypatch: pytest.MonkeyPatch,
    photo: Path,
    answer: Any,
    status: int,
    error: type[Exception],
) -> None:
    """It raises, so the worker tries again, and never looks like an empty photo."""
    answer_with(monkeypatch, answer, status)
    with pytest.raises(error):
        run.staged_process_photo(photo)
