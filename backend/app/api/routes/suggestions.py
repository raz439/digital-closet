"""AI suggestions for one catalog photo, before the user saves the item. Nothing
is stored: the user reviews the answer and saves it through /items."""

import io
import logging
from typing import Any

import httpx
from fastapi import APIRouter, HTTPException, UploadFile, status
from PIL import Image

from app.api.deps import CurrentUser
from app.core.config import settings
from app.models import ItemSuggestions
from app.stages.attributes import ollama_attributes, ollama_category
from app.stages.run import known_values
from app.storage import UploadTooLargeError, clean_photo

router = APIRouter(tags=["suggestions"])
logger = logging.getLogger(__name__)

# The user waits for this answer; a smaller image is read about three times faster.
SUGGESTION_MAX_SIDE = 512


@router.post("/item-suggestions/", response_model=ItemSuggestions)
def suggest_item(_current_user: CurrentUser, file: UploadFile) -> Any:
    """Ask the vision model for the category, then for that category's fields."""
    if settings.ATTRIBUTES_STAGE != "ollama":
        # Never present the fake stage's made-up answer as a suggestion.
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI suggestions are not turned on",
        )
    data = file.file.read(settings.MAX_UPLOAD_BYTES + 1)
    try:
        cleaned, _ = clean_photo(data)
    except UploadTooLargeError:
        megabytes = settings.MAX_UPLOAD_BYTES // (1024 * 1024)
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"The photo is larger than {megabytes} MB",
        )
    try:
        with Image.open(io.BytesIO(cleaned)) as image:
            image.thumbnail((SUGGESTION_MAX_SIDE, SUGGESTION_MAX_SIDE))
            category = ollama_category(image)
            attributes = ollama_attributes(image, category)
    except httpx.HTTPError, ValueError, KeyError:
        logger.exception("the vision model could not suggest details")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The AI model is not answering right now",
        )
    values, dropped = known_values(category, attributes)
    if dropped:
        logger.warning("dropped values outside the taxonomy: %s", dropped)
    return ItemSuggestions(
        name=(attributes.name or "").strip(),
        source=attributes.model_version,
        **values,
    )
