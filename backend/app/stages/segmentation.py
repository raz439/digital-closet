"""Stage 1: find the garments in the user's photo and cut each one out.

SEGMENTATION_STAGE picks how: fake, or service, the garment extraction service in
ml/garment_extraction, which runs the models.
"""

import base64
import io
from pathlib import Path

import httpx
from PIL import Image, ImageOps
from pydantic import BaseModel

from app.core.config import settings
from app.stages.contract import Garment
from app.taxonomy import get_taxonomy

FAKE_MAX_SIDE = 1024


class ServiceItem(BaseModel):
    """category is a label, such as "Tops", and cutout a base64 PNG."""

    category: str
    cutout: str
    box: tuple[int, int, int, int]


class ServiceAnswer(BaseModel):
    model_version: str
    items: list[ServiceItem]


def find_garments(photo_path: Path) -> list[Garment]:
    """Every garment in the photo; an empty list when there is none."""
    if settings.SEGMENTATION_STAGE == "service":
        return service_garments(photo_path)
    return fake_garments(photo_path)


def fake_garments(photo_path: Path) -> list[Garment]:
    """The whole photo, smaller but not cut out, as one top."""
    with Image.open(photo_path) as photo:
        image = photo.convert("RGB")
    image.thumbnail((FAKE_MAX_SIDE, FAKE_MAX_SIDE))
    return [
        Garment(
            image=image,
            category="tops",
            model_version="fake-1",
            original=image,
            box=(0, 0, *image.size),
        )
    ]


def service_garments(photo_path: Path) -> list[Garment]:
    """Ask the extraction service. Any failure raises, and the worker then tries the
    photo again: an empty answer must only mean that the photo has no garment."""
    data = photo_path.read_bytes()
    with Image.open(io.BytesIO(data)) as photo:
        # The service measures its boxes on the upright photo.
        original = ImageOps.exif_transpose(photo).convert("RGB")
    response = httpx.post(
        settings.SEGMENTATION_URL.rstrip("/") + "/api/garment-extraction",
        files={"file": (photo_path.name, data)},
        timeout=settings.SEGMENTATION_TIMEOUT_SECONDS,
    )
    response.raise_for_status()
    answer = ServiceAnswer.model_validate_json(response.content)
    ids = {c.label: c.id for c in get_taxonomy().categories.values()}
    return [
        Garment(
            image=read_cutout(item.cutout),
            category=ids[item.category],
            model_version=answer.model_version,
            original=original,
            box=item.box,
        )
        for item in answer.items
    ]


def read_cutout(data: str) -> Image.Image:
    with Image.open(io.BytesIO(base64.b64decode(data))) as image:
        return image.convert("RGBA")
