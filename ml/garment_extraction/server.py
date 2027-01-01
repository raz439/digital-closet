"""HTTP service: POST one photo to /api/garment-extraction, get its garments back.

Run from ml/:  python -m garment_extraction.server
"""

import base64
import io
import json
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import JSONResponse
from PIL import Image, ImageOps, UnidentifiedImageError
from pillow_heif import register_heif_opener

from .errors import ModelError
from .extract import extract_items
from .qwen import read_photo
from .report import Report, current
from .rules import CLOTHING, split_accessories, split_barely_visible, split_details
from .sam import find_person
from .settings import min_visible_share, mostly_hidden_share

TAXONOMY_PATH = Path(__file__).resolve().parents[2] / "taxonomy" / "clothing.json"
LABELS = {c["id"]: c["label"] for c in json.loads(TAXONOMY_PATH.read_text(encoding="utf-8"))["categories"]}

logger = logging.getLogger("garment_extraction")
register_heif_opener()


def load_models():
    """GARMENT_MODELS picks where the models run: local (our GPU) or hosted (Roboflow and Ollama, no GPU)."""
    mode = os.environ.get("GARMENT_MODELS", "local")
    if mode == "hosted":
        from .hosted import HostedModels, read_settings

        return HostedModels(read_settings())
    if mode != "local":
        raise ValueError(f"GARMENT_MODELS must be local or hosted, not {mode!r}")
    from .models import Models  # Needs torch, which the hosted mode does not install.

    return Models()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Stops here with a clear message when a GPU, the weights or a hosted setting is missing.
    app.state.models = load_models()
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


def hidden_type(labels: dict, share: float) -> str | None:
    """The type of clothes that other clothes of a full look probably cover, for the catalog image to complete
    them. share is the visible area compared with the person's. "Other" says nothing about the garment."""
    if share > mostly_hidden_share or labels["category"] not in CLOTHING or labels["sub_category"] == "Other":
        return None
    return labels["sub_category"]


def extract_photo(photo: Image.Image, models) -> tuple[list[dict], list[dict]]:
    """The garments, and what was left out on purpose."""
    segmenter = models.segmenter(photo)
    worn, person = find_person(segmenter, photo)
    del segmenter  # Lets a small GPU free SAM before Qwen is loaded.
    image_type, inventory, accessories, type_answer = read_photo(photo, worn, models.reader())
    inventory["items"], details = split_details(inventory["items"], image_type)
    inventory["items"], accessories_out = split_accessories(inventory["items"], image_type)
    segmenter = models.segmenter(photo)
    found = extract_items(photo, image_type, inventory, accessories, type_answer, segmenter)
    logger.info("photo type %s, person %s, %s garments", image_type, person, len(found))
    person_pixels = person["area"] * photo.width * photo.height if person else 0
    found, hidden = split_barely_visible(found, image_type, person_pixels, min_visible_share)
    items = []
    for entry in found:
        labels = entry["item"]["taxonomy"]
        if labels.get("category") not in LABELS:
            logger.warning("skipped a garment without a known category: %s", entry["item"]["prompt"])
            continue
        image, box = cutout(photo, entry["mask"])
        # 1 when nobody wears it, so nothing covers it.
        share = entry["mask"].sum() / person_pixels if image_type == "outfit" and person_pixels else 1
        items.append(
            {
                "category": LABELS[labels["category"]],
                "type": hidden_type(labels, share),
                "colors": labels.get("colors", []),
                "confidence": round(float(entry["score"]), 4),
                "cutout": image,
                "box": box,
            }
        )
    left_out = [{"name": entry["prompt"], "reason": "only a small piece of it shows in the photo"} for entry in details]
    reason = "belts, jewelry, other small accessories and partly hidden bags are left out of a full look"
    left_out += [{"name": entry["prompt"], "reason": reason} for entry in accessories_out]
    for entry, share in hidden:
        reason = f"barely visible: what shows is only {share:.1%} of the person's size"
        left_out.append({"name": entry["item"]["prompt"], "reason": reason})
    return items, left_out


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/api/garment-extraction", response_model=None)
def garment_extraction(file: UploadFile = File()) -> dict | JSONResponse:
    report = Report()
    current.set(report)  # Only for this request: each one runs in a context of its own.
    photo = open_photo(file.file.read())
    models = app.state.models
    with models.turn:
        try:
            items, left_out = extract_photo(photo, models)
        except ModelError as error:
            # Never an empty list: that means there is no garment in the photo.
            logger.error("the photo failed: %s", error)
            return JSONResponse({"detail": str(error), "calls": report.calls}, 502)
        finally:
            models.finish(photo)
    return {"model_version": models.version, "items": items, "left_out": left_out, "calls": report.calls}


if __name__ == "__main__":
    import uvicorn

    logging.basicConfig(level=logging.INFO)
    uvicorn.run(app, host=os.environ.get("GARMENT_HOST", "127.0.0.1"), port=8002)
