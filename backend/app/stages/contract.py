"""What each pipeline stage receives and returns. Change it only together, in
its own pull request: the three stages are written by different people.

    photo file -> find_garments      -> one Garment for each item in the photo
    Garment    -> make_catalog_image -> CatalogImage
    CatalogImage.image + category -> read_attributes -> Attributes

A stage that cannot answer raises; app/stages/run.py decides what happens next.
Images are upright Pillow images, RGB, or RGBA when the background was removed.
"""

from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Any

from PIL import Image

from app.taxonomy import get_taxonomy


def check_category(category: str) -> None:
    if category not in get_taxonomy().categories:
        raise ValueError(f"Unknown category {category!r}")


@dataclass(frozen=True)
class Garment:
    """One item cut out of the user's photo. category is an ID from
    taxonomy/clothing.json, such as "tops". original is the whole photo, and box is
    where image was cut from it: left, top, right, bottom in original's pixels, so
    image must not be resized after cutting. type is one of the category's types, such as
    "Tank Top", for clothes that others mostly cover, chosen by a model that saw the
    whole photo. A stage must work without these three."""

    image: Image.Image
    category: str
    model_version: str
    original: Image.Image | None = None
    box: tuple[int, int, int, int] | None = None
    type: str | None = None

    def __post_init__(self) -> None:
        check_category(self.category)
        types = get_taxonomy().categories[self.category].types
        if self.type is not None and self.type not in types:
            raise ValueError(f"Unknown type {self.type!r} in {self.category}")
        if self.box is not None:
            left, top, right, bottom = self.box
            if (right - left, bottom - top) != self.image.size:
                raise ValueError(f"Box {self.box} does not fit {self.image.size}")


@dataclass(frozen=True)
class CatalogImage:
    """The garment as a clean catalog photo, with hidden parts filled in."""

    image: Image.Image
    model_version: str


@dataclass(frozen=True)
class Attributes:
    """What the catalog image shows, in taxonomy/clothing.json values. Leave out
    whatever the model does not know. Set category only to correct the one from
    segmentation; type and details must then fit the new category."""

    model_version: str
    name: str | None = None
    category: str | None = None
    type: str | None = None
    colors: list[str] = field(default_factory=list)
    styles: list[str] = field(default_factory=list)
    seasons: list[str] = field(default_factory=list)
    details: Mapping[str, str] = field(default_factory=dict)

    def __post_init__(self) -> None:
        if self.category is not None:
            check_category(self.category)


@dataclass(frozen=True)
class DraftResult:
    """One garment for the user to review. predicted uses the clothing item
    fields: name, category, type, colors, styles, seasons and details. image is the
    one to show, and the worker saves it, when there is one, as the draft's cutout.
    cutout is the garment as cut from the photo, to go back to when the catalog
    image is wrong; the worker does not save it yet (it needs a new column)."""

    predicted: dict[str, Any]
    model_version: str
    warnings: list[str] = field(default_factory=list)
    image: Image.Image | None = None
    cutout: Image.Image | None = None
