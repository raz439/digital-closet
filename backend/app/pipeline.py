"""The photo pipeline behind one function, process_photo. A setting picks the
adapter; the backend never imports ML libraries itself."""

import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from app.core.config import settings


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


def process_photo(photo_path: Path) -> list[DraftResult]:
    # Only the fake adapter exists until BE-7 adds ml_server.
    if settings.PIPELINE_ADAPTER == "fake":
        return fake_process_photo(photo_path)
    raise ValueError(f"Unknown pipeline adapter: {settings.PIPELINE_ADAPTER}")
