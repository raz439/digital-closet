"""Stage 1: find the garments in the user's photo and cut each one out."""

from pathlib import Path

from PIL import Image

from app.stages.contract import Garment

FAKE_MAX_SIDE = 1024


def find_garments(photo_path: Path) -> list[Garment]:
    """Every garment in the photo; an empty list when there is none.

    Fake for now: the whole photo, smaller but not cut out, as one top.
    """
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
