"""HTTP service: POST one photo to /api/garment-extraction, get its garments back.

Run from ml/:  python -m garment_extraction.server
"""

import base64
import io
import json
import logging
import os
import threading
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError
from pillow_heif import register_heif_opener

from .extract import extract_items
from .models import Models
from .qwen import read_photo
from .sam import PromptSegmenter, find_person

MODEL_VERSION = "garment-extraction-1"
TAXONOMY_PATH = Path(__file__).resolve().parents[2] / "taxonomy" / "clothing.json"
LABELS = {c["id"]: c["label"] for c in json.loads(TAXONOMY_PATH.read_text(encoding="utf-8"))["categories"]}

logger = logging.getLogger("garment_extraction")
register_heif_opener()
one_photo_at_a_time = threading.Lock()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Stops here with a clear message when there is no GPU or the weights are missing.
    app.state.models = Models()
    yield


app = FastAPI(title="Garment extraction", lifespan=lifespan)


def open_photo(data: bytes) -> Image.Image:
    try:
        with Image.open(io.BytesIO(data)) as image:
            return ImageOps.exif_transpose(image).convert("RGB")
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as error:
        raise HTTPException(400, "The file is not a readable image") from error


def cutout(photo: Image.Image, mask) -> tuple[str, list[int]]:
    """The garment on a transparent background as a base64 PNG, and the box it was cropped to."""
    alpha = Image.fromarray(mask.astype("uint8") * 255)
    box = alpha.getbbox()
    image = photo.crop(box)
    image.putalpha(alpha.crop(box))
    output = io.BytesIO()
    image.save(output, format="PNG")
    return base64.b64encode(output.getvalue()).decode(), list(box)


def extract_photo(photo: Image.Image, models: Models) -> list[dict]:
    # A small GPU holds one model at a time, so no reference to a model is kept between the steps.
    sam_processor, sam = models.sam()
    worn, person = find_person(PromptSegmenter(sam, sam_processor, photo), photo)
    del sam_processor, sam
    processor, model = models.qwen()
    image_type, inventory, accessories, type_answer = read_photo(photo, worn, processor, model)
    del processor, model
    sam_processor, sam = models.sam()
    segmenter = PromptSegmenter(sam, sam_processor, photo)
    found = extract_items(photo, image_type, inventory, accessories, type_answer, segmenter)
    logger.info("photo type %s, person %s, %s garments", image_type, person, len(found))
    items = []
    for entry in found:
        labels = entry["item"]["taxonomy"]
        if labels.get("category") not in LABELS:
            logger.warning("skipped a garment without a known category: %s", entry["item"]["prompt"])
            continue
        image, box = cutout(photo, entry["mask"])
        items.append(
            {
                "category": LABELS[labels["category"]],
                "colors": labels.get("colors", []),
                "confidence": round(float(entry["score"]), 4),
                "cutout": image,
                "box": box,
            }
        )
    return items


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/api/garment-extraction")
def garment_extraction(file: UploadFile = File()) -> dict:
    photo = open_photo(file.file.read())
    with one_photo_at_a_time:
        items = extract_photo(photo, app.state.models)
    return {"model_version": MODEL_VERSION, "items": items}


if __name__ == "__main__":
    import uvicorn

    logging.basicConfig(level=logging.INFO)
    uvicorn.run(app, host=os.environ.get("GARMENT_HOST", "127.0.0.1"), port=8002)
