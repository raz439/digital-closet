"""The photo pipeline behind one function, process_photo. A setting picks the
adapter; the backend never imports ML libraries itself."""

import base64
import io
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import httpx
from PIL import Image

from app.core.config import settings
from app.taxonomy import get_taxonomy

ML_MAX_SIDE = 1024
ML_SERVER_MODEL_VERSION = "ml-server-category-color-1"


@dataclass(frozen=True)
class DraftResult:
    """One garment found in a photo. predicted uses the clothing item fields:
    name, category, type, colors, styles, seasons and details."""

    predicted: dict[str, Any]
    model_version: str
    warnings: list[str] = field(default_factory=list)


def fake_process_photo(photo_path: Path) -> list[DraftResult]:
    """Made-up drafts after a short wait, for laptops and tests."""
    if not photo_path.is_file():
        raise FileNotFoundError(photo_path)
    time.sleep(settings.FAKE_PIPELINE_SECONDS)
    return [
        DraftResult(
            predicted={
                "name": "T-shirt",
                "category": "tops",
                "type": "T-Shirt",
                "colors": ["white"],
                "styles": ["casual"],
                "seasons": ["summer"],
                "details": {"pattern": "solid", "fit": "regular"},
            },
            model_version="fake-1",
            warnings=["Made-up draft from the fake pipeline"],
        )
    ]


def photo_data_url(photo_path: Path) -> str:
    """The photo as a PNG data URL, at most ML_MAX_SIDE pixels on its longest
    side, which keeps requests well under the ML server's 10 MB limit."""
    with Image.open(photo_path) as image:
        image.thumbnail((ML_MAX_SIDE, ML_MAX_SIDE))
        output = io.BytesIO()
        image.save(output, format="PNG")
    return "data:image/png;base64," + base64.b64encode(output.getvalue()).decode()


def post_to_ml_server(path: str, image: str) -> dict[str, Any]:
    response = httpx.post(
        settings.ML_SERVER_URL.rstrip("/") + path,
        json={"image": image},
        timeout=settings.ML_SERVER_TIMEOUT_SECONDS,
    )
    response.raise_for_status()
    body = response.json()
    if not isinstance(body, dict):
        raise ValueError(f"Unexpected answer from {path}")
    return body


def ml_server_process_photo(photo_path: Path) -> list[DraftResult]:
    """One draft from our ML server's category and color models. A category
    failure fails the attempt (the worker retries); a color failure only adds
    a warning. Background removal is not done yet."""
    image = photo_data_url(photo_path)
    taxonomy = get_taxonomy()
    answer = post_to_ml_server("/api/category-prediction", image)
    by_label = {c.label.lower(): c for c in taxonomy.categories.values()}
    category = by_label.get(str(answer.get("category", "")).lower())
    if category is None:
        raise ValueError(f"The ML server returned an unknown category: {answer}")

    warnings = ["Check the details: the model suggests only category and colors"]
    colors: list[str] = []
    try:
        predicted = post_to_ml_server("/api/color-prediction", image).get("colors")
        if isinstance(predicted, list):
            colors = [c.lower() for c in predicted if str(c).lower() in taxonomy.colors]
    except httpx.HTTPError, ValueError:
        pass  # The user picks the colors by hand.
    if not colors:
        warnings.append("The colors could not be detected")

    confidence = answer.get("confidence")
    return [
        DraftResult(
            predicted={
                "name": category.label,
                "category": category.id,
                "type": None,
                "colors": colors[:20],
                "styles": [],
                "seasons": [],
                "details": {},
                "confidence": confidence if isinstance(confidence, float) else None,
            },
            model_version=ML_SERVER_MODEL_VERSION,
            warnings=warnings,
        )
    ]


def process_photo(photo_path: Path) -> list[DraftResult]:
    if settings.PIPELINE_ADAPTER == "ml_server":
        return ml_server_process_photo(photo_path)
    return fake_process_photo(photo_path)
