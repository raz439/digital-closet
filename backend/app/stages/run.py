"""Runs the three stages on one photo and turns each garment into a draft."""

import logging
from collections.abc import Iterable, Sequence
from concurrent.futures import ThreadPoolExecutor
from contextvars import copy_context
from pathlib import Path
from typing import Any

from app import trace
from app.stages.attributes import read_attributes
from app.stages.catalog_image import make_catalog_image
from app.stages.contract import Attributes, CatalogImage, DraftResult, Garment
from app.stages.segmentation import find_garments
from app.taxonomy import get_taxonomy

logger = logging.getLogger(__name__)

# How many catalog images of one photo are made at the same time. They cost the same.
IMAGES_AT_ONCE = 5
MAX_NAME = 255  # The longest name a clothing item accepts.
CATALOG_WARNING = "The catalog image could not be made"
ATTRIBUTES_WARNING = "The details could not be detected"
CATEGORY_WARNING = "Check the category: the models did not agree on it"
DROPPED_WARNING = "Some details were not recognized and were left empty"


def staged_process_photo(photo_path: Path) -> list[DraftResult]:
    """One draft for each garment. A segmentation failure fails the attempt (the
    worker retries); a failure in a later stage only adds a warning, so one
    garment or a busy model server never loses the whole photo.

    The catalog images are made at the same time. The details are read one after the
    other, because the vision model's server is no faster with several questions."""
    garments = find_garments(photo_path)
    drafts = []
    with ThreadPoolExecutor(IMAGES_AT_ONCE) as pool:
        # A thread starts without our context, and its steps would not be recorded.
        catalogs = [
            pool.submit(copy_context().run, catalog_image, number, garment)
            for number, garment in enumerate(garments)
        ]
        for number, garment in enumerate(garments):
            catalog = catalogs[number].result()
            with trace.garment(number):
                drafts.append(garment_draft(garment, catalog))
    return drafts


def catalog_image(number: int, garment: Garment) -> CatalogImage | None:
    """None when it could not be made."""
    with trace.garment(number):
        try:
            return make_catalog_image(garment)
        except Exception:
            logger.exception("the catalog image stage failed")
            return None


def garment_draft(garment: Garment, catalog: CatalogImage | None) -> DraftResult:
    warnings: list[str] = []
    if catalog is None:
        catalog = CatalogImage(image=garment.image, model_version="failed")
        warnings.append(CATALOG_WARNING)
    try:
        attributes = read_attributes(catalog.image, garment.category)
    except Exception:
        logger.exception("the attributes stage failed")
        attributes = Attributes(model_version="failed")
        warnings.append(ATTRIBUTES_WARNING)

    category = attributes.category or garment.category
    if category != garment.category:
        warnings.append(CATEGORY_WARNING)
    values, dropped = known_values(category, attributes)
    if dropped:
        logger.warning("dropped values outside the taxonomy: %s", dropped)
        warnings.append(DROPPED_WARNING)
    name = (attributes.name or "").strip()[:MAX_NAME]
    return DraftResult(
        predicted={"name": name or get_taxonomy().categories[category].label} | values,
        model_version=(
            f"segmentation={garment.model_version} "
            f"catalog={catalog.model_version} "
            f"attributes={attributes.model_version}"
        ),
        warnings=warnings,
        image=catalog.image,
        garment=garment,
    )


def known_values(
    category: str, attributes: Attributes
) -> tuple[dict[str, Any], list[str]]:
    """The values the taxonomy accepts, so the user can approve the draft as it
    is, and the ones that were dropped. Details only count with a known type."""
    taxonomy = get_taxonomy()
    dropped: list[str] = []

    def keep(field: str, values: Iterable[str], allowed: Sequence[str]) -> list[str]:
        unique = list(dict.fromkeys(values))
        dropped.extend(f"{field}={v!r}" for v in unique if v not in allowed)
        return [v for v in unique if v in allowed]

    types = taxonomy.categories[category].types
    chosen = types.get(attributes.type) if attributes.type else None
    if attributes.type and chosen is None:
        dropped.append(f"type={attributes.type!r}")
    allowed_details = chosen.attributes if chosen else {}
    details = {
        key: value
        for key, value in attributes.details.items()
        if keep(key, [value], allowed_details.get(key, ()))
    }
    values = {
        "category": category,
        "type": chosen.name if chosen else None,
        "colors": keep("colors", attributes.colors, taxonomy.colors),
        "styles": keep("styles", attributes.styles, taxonomy.styles),
        "seasons": keep("seasons", attributes.seasons, taxonomy.seasons),
        "details": details,
    }
    return values, dropped
