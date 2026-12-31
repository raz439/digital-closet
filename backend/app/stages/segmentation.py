"""Stage 1: find the garments in the user's photo and cut each one out.

SEGMENTATION_STAGE picks how: fake, or service, the garment extraction service in
ml/garment_extraction, which runs the models.
"""

import base64
import io
import json
import logging
from collections.abc import Sequence
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
from PIL import Image, ImageOps
from pydantic import BaseModel, ValidationError

from app import trace
from app.core.config import settings
from app.models import get_datetime_utc
from app.stages.contract import Garment
from app.storage import STEP_IMAGE_SIDE
from app.taxonomy import get_taxonomy

logger = logging.getLogger(__name__)

FAKE_MAX_SIDE = 1024
# Seedream refuses an image with a side under 15 pixels.
MIN_SHORT_SIDE = 15
# With less than this, the models can only guess what the garment is. Only the longer
# side is held to it, because a real belt is long and thin.
MIN_LONG_SIDE = 64


class ServiceItem(BaseModel):
    """category is a label, such as "Tops", and cutout a base64 PNG. type is only
    there for clothes that others mostly cover."""

    category: str
    type: str | None = None
    cutout: str
    box: tuple[int, int, int, int]


class ServiceLeftOut(BaseModel):
    """An item that the service saw and left out on purpose, such as jewelry in a photo
    of a full look."""

    name: str
    reason: str


class ServiceAnswer(BaseModel):
    model_version: str
    items: list[ServiceItem]
    left_out: list[ServiceLeftOut] = []


class ServiceCall(BaseModel):
    """One model call inside the service. after is how many seconds after the photo
    arrived it started, and pictures are base64 JPEGs of what the model marked, one for
    each name it found."""

    name: str
    model: str
    prompt: str
    # The part of the photo that was sent (the whole photo when null), after this many
    # quarter turns to the left.
    area: tuple[int, int, int, int] | None = None
    turns: int = 0
    answer: str | None = None
    pictures: list[str] = []
    error: str | None = None
    after: float
    seconds: float


class ServiceReport(BaseModel):
    """The calls, in an answer or an error. A service on our own GPU sends none."""

    calls: list[ServiceCall] = []


def find_garments(photo_path: Path) -> list[Garment]:
    """Every garment in the photo that is large enough to use; an empty list when there
    is none."""
    if settings.SEGMENTATION_STAGE == "service":
        return service_garments(photo_path)
    return fake_garments(photo_path)


def fake_garments(photo_path: Path) -> list[Garment]:
    """The whole photo, smaller but not cut out, as one top."""
    with Image.open(photo_path) as photo:
        image = photo.convert("RGB")
    image.thumbnail((FAKE_MAX_SIDE, FAKE_MAX_SIDE))
    garment = Garment(
        image=image,
        category="tops",
        model_version="fake-1",
        original=image,
        box=(0, 0, *image.size),
    )
    with trace.step("find_garments", model="fake-1", inputs=[image]) as step:
        describe(step, [garment])
    return [garment]


def service_garments(photo_path: Path) -> list[Garment]:
    """Ask the extraction service. Any failure raises, and the worker then tries the
    photo again: an empty answer must only mean that the photo has no usable garment."""
    data = photo_path.read_bytes()
    with Image.open(io.BytesIO(data)) as photo:
        # The service measures its boxes on the upright photo.
        original = ImageOps.exif_transpose(photo).convert("RGB")
    calls: list[ServiceCall] = []
    sent_at = get_datetime_utc()
    try:
        with trace.step(
            "find_garments", model="garment-extraction", inputs=[original]
        ) as step:
            response = httpx.post(
                settings.SEGMENTATION_URL.rstrip("/") + "/api/garment-extraction",
                files={"file": (photo_path.name, data)},
                timeout=settings.SEGMENTATION_TIMEOUT_SECONDS,
            )
            calls = reported_calls(response)
            if calls:
                # Each call is a step of its own, so only the work after the last one is
                # left for this step: our code chooses the masks and cuts them out.
                step.name, step.model = "cut_out_garments", None
                step.started_at = sent_at + timedelta(
                    seconds=calls[-1].after + calls[-1].seconds
                )
                step.keep = calls[-1].error is None
            response.raise_for_status()
            answer = ServiceAnswer.model_validate_json(response.content)
            ids = {c.label: c.id for c in get_taxonomy().categories.values()}
            found = [
                Garment(
                    image=read_cutout(item.cutout),
                    category=ids[item.category],
                    model_version=answer.model_version,
                    original=original,
                    box=item.box,
                    type=known_type(ids[item.category], item.type),
                )
                for item in answer.items
            ]
            garments = [g for g in found if large_enough(g.image)]
            too_small = [g for g in found if not large_enough(g.image)]
            describe(step, garments, too_small, answer.left_out)
    finally:
        # Saving the pictures takes a moment, which must not count as the step's time.
        record_calls(calls, original, sent_at)
    return garments


def known_type(category: str, name: str | None) -> str | None:
    """The type only helps the catalog image, so a photo must not fail because of it."""
    if name is None or name in get_taxonomy().categories[category].types:
        return name
    logger.warning("dropped an unknown type of %s: %s", category, name)
    return None


def large_enough(image: Image.Image) -> bool:
    return min(image.size) >= MIN_SHORT_SIDE and max(image.size) >= MIN_LONG_SIDE


def describe(
    step: trace.Step,
    garments: list[Garment],
    too_small: Sequence[Garment] = (),
    left_out: Sequence[ServiceLeftOut] = (),
) -> None:
    """Only the garments that go on have a picture, because the admin panel numbers the
    pictures by garment."""
    step.outputs = [g.image for g in garments]
    answer: list[dict[str, Any]] = [
        {
            "category": g.category,
            "type": g.type,
            "box": g.box,
            "version": g.model_version,
        }
        for g in garments
    ]
    for g in too_small:
        width, height = g.image.size
        reason = f"too small to use: {width} x {height} pixels"
        logger.info("left out a garment (%s), %s", g.category, reason)
        answer.append({"category": g.category, "box": g.box, "left_out": reason})
    answer += [{"name": item.name, "left_out": item.reason} for item in left_out]
    step.answer = json.dumps(answer)


def reported_calls(response: httpx.Response) -> list[ServiceCall]:
    try:
        return ServiceReport.model_validate_json(response.content).calls
    except ValidationError:
        # The report is only for the admin panel. An error page has none.
        return []


def record_calls(
    calls: list[ServiceCall], original: Image.Image, sent_at: datetime
) -> None:
    """Save each model call of the service as a step. A photo must never fail because
    of a picture that is only for the admin panel."""
    whole = (0, 0, *original.size)
    # Calls with the same part of the photo share one picture.
    sent = {(whole, 0): original}
    for call in calls:
        area, turns = call.area or whole, call.turns % 4
        if (area, turns) not in sent:
            part = original.crop(area)
            part.thumbnail((STEP_IMAGE_SIDE, STEP_IMAGE_SIDE))
            sent[area, turns] = part.rotate(90 * turns, expand=True)
        trace.record(
            trace.Step(
                name=call.name,
                model=call.model,
                prompt=call.prompt,
                inputs=[sent[area, turns]],
                outputs=read_pictures(call.pictures),
                answer=call.answer,
                error=call.error,
                started_at=sent_at + timedelta(seconds=call.after),
                seconds=call.seconds,
            )
        )


def read_pictures(pictures: list[str]) -> list[Image.Image]:
    images = []
    for data in pictures:
        try:
            with Image.open(io.BytesIO(base64.b64decode(data))) as image:
                images.append(image.convert("RGB"))
        except OSError, ValueError:
            logger.exception("a picture of the garment service could not be read")
    return images


def read_cutout(data: str) -> Image.Image:
    with Image.open(io.BytesIO(base64.b64decode(data))) as image:
        return image.convert("RGBA")
