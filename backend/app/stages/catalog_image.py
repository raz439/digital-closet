"""Stage 2: turn a cut-out garment into a catalog photo.

CATALOG_STAGE picks how: fake, or openrouter, an image model behind OpenRouter's API.
The model and the prompt's rules were chosen by comparing images of real photos (ML-3).
"""

import base64
import io
from pathlib import Path

import httpx
from PIL import Image, ImageChops, ImageFilter

from app import trace
from app.core.config import settings
from app.stages.contract import CatalogImage, Garment
from app.taxonomy import get_taxonomy

API_URL = "https://openrouter.ai/api/v1/images"
# Raise it when a file in catalog_prompt/ or the pictures we send change: drafts store
# it with the model.
PROMPT_VERSION = 8
PROMPTS = Path(__file__).with_name("catalog_prompt")
LONG_SLEEVES = {"tops", "knitwear", "jackets-coats"}
MAX_SIDE = 1536
# The model often returns a neat, front-facing item almost unchanged, whatever the prompt
# says. A tilted one it has to draw again.
TILT_DEGREES = 15

# The blurred photo. Sizes are shares of the photo's longer side.
MASK_SIDE = 384
MARGIN_SIDES = 0.015
MARGIN_BELOW = 0.06
BLURRED_SIDE = 48


def make_catalog_image(garment: Garment) -> CatalogImage:
    if settings.CATALOG_STAGE == "openrouter":
        return openrouter_catalog_image(garment)
    return CatalogImage(image=garment.image, model_version="fake-1")


def openrouter_catalog_image(garment: Garment) -> CatalogImage:
    """Ask the image model. Any failure raises, and the draft then shows the cut-out.
    There is no retry: every generated image costs money."""
    images = [on_white(garment.image)]
    photo = blurred_photo(garment)
    if photo is not None:
        images.append(photo)
    with trace.step(
        "tilt_pictures",
        inputs=[garment.image] if photo is None else [garment.image, photo],
    ) as step:
        images = [tilted(image) for image in images]
        step.outputs = images
    prompt = build_prompt(
        garment.category, with_photo=photo is not None, garment_type=garment.type
    )
    with trace.step(
        "make_catalog_image",
        model=settings.OPENROUTER_MODEL,
        prompt=prompt,
        inputs=images,
    ) as step:
        response = httpx.post(
            API_URL,
            headers={"Authorization": f"Bearer {settings.OPENROUTER_API_KEY}"},
            json={
                "model": settings.OPENROUTER_MODEL,
                "prompt": prompt,
                "input_references": [
                    {"type": "image_url", "image_url": {"url": jpeg_data_url(image)}}
                    for image in images
                ],
                "resolution": "1K",
                "aspect_ratio": "3:4",  # Like the closet cards.
                "output_format": "png",  # JPEG cannot be transparent.
                "background": "transparent",  # So clothes can overlap in a look.
                "n": 1,
            },
            timeout=settings.OPENROUTER_TIMEOUT_SECONDS,
        )
        if response.is_error:
            # The body says why, such as no credit left or a refused image.
            raise RuntimeError(
                f"OpenRouter answered {response.status_code}: {response.text[:300]}"
            )
        answer = response.json()
        # Before reading the image: a broken image costs money too.
        step.cost_usd = (answer.get("usage") or {}).get("cost")
        data = base64.b64decode(answer["data"][0]["b64_json"])
        with Image.open(io.BytesIO(data)) as image:
            catalog = image.convert("RGBA")
        step.outputs = [catalog]
    return CatalogImage(
        image=catalog,
        model_version=f"{settings.OPENROUTER_MODEL}/prompt-{PROMPT_VERSION}",
    )


def build_prompt(
    category: str, *, with_photo: bool, garment_type: str | None = None
) -> str:
    """The shared rules, then only the ones for this category, then the garment's type
    and the stain check."""
    names = ["core"]
    if category in LONG_SLEEVES:
        names.append("long_sleeves")
    names.append(category)
    if with_photo:
        names.append("two_images")
    if garment_type is not None:
        # Without it the model invented sleeves for a top that a jacket mostly hid.
        names.append("garment_type")
    names.append("stains")  # Last, because the model often ignored it higher up.
    label = get_taxonomy().categories[category].label
    text = "\n".join((PROMPTS / f"{n}.md").read_text(encoding="utf-8") for n in names)
    return text.replace("{category}", label).replace("{type}", garment_type or "")


def blurred_photo(garment: Garment) -> Image.Image | None:
    """The user's photo with everything except the garment blurred. It shows the model
    how the hidden parts continue, without sending the user's face. None when the
    garment's place is unknown, and for accessories: a hat, glasses or earrings are so
    close to the face that part of it would stay sharp."""
    cutout, original, box = garment.image, garment.original, garment.box
    if garment.category == "accessories" or original is None or box is None:
        return None
    if "A" not in cutout.getbands():
        return None  # Nothing was cut out, so nothing would be blurred.
    with trace.step("blur_photo", inputs=[cutout]) as step:
        mask = Image.new("L", original.size)
        mask.paste(cutout.getchannel("A"), box)
        photo = original.convert("RGB")
        photo.thumbnail((MAX_SIDE, MAX_SIDE))
        # Shrinking to a fixed size blurs a face equally in small and large photos.
        small = photo.copy()
        small.thumbnail((BLURRED_SIDE, BLURRED_SIDE))
        blurred = small.filter(ImageFilter.GaussianBlur(1)).resize(
            photo.size, Image.Resampling.BICUBIC
        )
        result = Image.composite(photo, blurred, sharp_area(mask).resize(photo.size))
        step.outputs = [result]
    return result


def sharp_area(mask: Image.Image) -> Image.Image:
    """The garment with a margin on its sides and a larger one below it. Nothing above
    it is added, because a collar can touch the chin."""
    area = mask.copy()
    area.thumbnail((MASK_SIDE, MASK_SIDE))
    area = area.point(lambda alpha: 255 if alpha > 127 else 0)
    for steps, moves in (
        (round(MARGIN_SIDES * MASK_SIDE), [(-1, 0), (1, 0)]),
        (round(MARGIN_BELOW * MASK_SIDE), [(0, 1)]),
    ):
        for _ in range(steps):
            grown = area.copy()
            for move in moves:
                moved = Image.new("L", area.size)
                moved.paste(area, move)
                grown = ImageChops.lighter(grown, moved)
            area = grown
    return area


def tilted(image: Image.Image) -> Image.Image:
    """The picture turned a little, with its new corners in its average color, so that
    the photo gets no bright corners."""
    image = image.convert("RGB")
    image.thumbnail((MAX_SIDE, MAX_SIDE))
    average = image.resize((1, 1), Image.Resampling.BOX).getpixel((0, 0))
    return image.rotate(
        TILT_DEGREES, Image.Resampling.BICUBIC, expand=True, fillcolor=average
    )


def on_white(image: Image.Image) -> Image.Image:
    """The image without its removed background: those pixels are still in the file."""
    image = image.convert("RGBA")
    return Image.alpha_composite(Image.new("RGBA", image.size, "white"), image)


def jpeg_data_url(image: Image.Image) -> str:
    image = image.convert("RGB")
    image.thumbnail((MAX_SIDE, MAX_SIDE))
    output = io.BytesIO()
    image.save(output, format="JPEG", quality=92)
    return "data:image/jpeg;base64," + base64.b64encode(output.getvalue()).decode()
