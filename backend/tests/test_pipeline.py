import base64
import io
from pathlib import Path
from typing import Any

import httpx
import pytest
from PIL import Image

from app import pipeline
from app.core.config import settings
from app.taxonomy import validate_clothing_values


@pytest.fixture
def photo(tmp_path: Path) -> Path:
    path = tmp_path / "photo.jpg"
    Image.new("RGB", (3000, 1500), "black").save(path, format="JPEG")
    return path


def fake_ml_server(
    monkeypatch: pytest.MonkeyPatch, answers: dict[str, Any]
) -> list[str]:
    """Answer each ML server path from answers; an exception value is raised."""
    calls: list[str] = []

    def post(path: str, image: str) -> dict[str, Any]:
        calls.append(path)
        assert image.startswith("data:image/png;base64,")
        answer = answers[path]
        if isinstance(answer, Exception):
            raise answer
        return dict(answer)

    monkeypatch.setattr(pipeline, "post_to_ml_server", post)
    monkeypatch.setattr(settings, "PIPELINE_ADAPTER", "ml_server")
    return calls


def test_ml_server_answers_become_a_valid_draft(
    monkeypatch: pytest.MonkeyPatch, photo: Path
) -> None:
    calls = fake_ml_server(
        monkeypatch,
        {
            "/api/category-prediction": {
                "category": "Dresses & Jumpsuits",
                "confidence": 0.9,
            },
            "/api/color-prediction": {"colors": ["Black", "Not A Color"]},
        },
    )
    [draft] = pipeline.process_photo(photo)

    assert calls == ["/api/category-prediction", "/api/color-prediction"]
    assert draft.predicted["category"] == "dresses"
    assert draft.predicted["colors"] == ["black"]
    assert draft.model_version == pipeline.ML_SERVER_MODEL_VERSION
    assert len(draft.warnings) == 1
    values = {k: draft.predicted[k] for k in ("category", "type", "colors", "details")}
    validate_clothing_values(**values)


def test_a_color_failure_only_adds_a_warning_but_a_bad_category_fails(
    monkeypatch: pytest.MonkeyPatch, photo: Path
) -> None:
    fake_ml_server(
        monkeypatch,
        {
            "/api/category-prediction": {"category": "Shoes", "confidence": 0.7},
            "/api/color-prediction": httpx.ConnectError("refused"),
        },
    )
    [draft] = pipeline.process_photo(photo)
    assert (draft.predicted["category"], draft.predicted["colors"]) == ("shoes", [])
    assert "The colors could not be detected" in draft.warnings

    fake_ml_server(monkeypatch, {"/api/category-prediction": {"category": "Hats"}})
    with pytest.raises(ValueError):
        pipeline.process_photo(photo)


def test_photos_are_sent_small_enough_for_the_ml_server(photo: Path) -> None:
    data_url = pipeline.photo_data_url(photo)
    png = base64.b64decode(data_url.split(",", 1)[1])
    with Image.open(io.BytesIO(png)) as image:
        assert image.size == (1024, 512)
