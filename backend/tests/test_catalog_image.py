import base64
import io
from dataclasses import replace
from typing import Any

import httpx
import pytest
from PIL import Image, ImageDraw
from pydantic import ValidationError

from app.core.config import Settings, settings
from app.stages import catalog_image, run
from app.stages.contract import Garment
from app.taxonomy import get_taxonomy
from tests.utils.stages import draft_of

KEY = "sk-test"


def answer_with(
    monkeypatch: pytest.MonkeyPatch, answer: dict[str, Any] | Exception, status: int
) -> list[dict[str, Any]]:
    """Turn the OpenRouter stage on, with a server that gives this answer."""
    sent: list[dict[str, Any]] = []

    def post(url: str, **options: Any) -> httpx.Response:
        sent.append({"url": url, **options})
        if isinstance(answer, Exception):
            raise answer
        return httpx.Response(status, json=answer, request=httpx.Request("POST", url))

    monkeypatch.setattr(httpx, "post", post)
    monkeypatch.setattr(settings, "CATALOG_STAGE", "openrouter")
    monkeypatch.setattr(settings, "OPENROUTER_API_KEY", KEY)
    return sent


@pytest.fixture
def requests(monkeypatch: pytest.MonkeyPatch) -> list[dict[str, Any]]:
    output = io.BytesIO()
    shirt = Image.new("RGBA", (30, 40), (0, 0, 0, 0))
    shirt.paste("green", (10, 10, 20, 30))
    shirt.save(output, format="PNG")
    image = base64.b64encode(output.getvalue()).decode()
    return answer_with(monkeypatch, {"data": [{"b64_json": image}]}, 200)


def sent_images(request: dict[str, Any]) -> list[Image.Image]:
    urls = [r["image_url"]["url"] for r in request["json"]["input_references"]]
    assert all(url.startswith("data:image/jpeg;base64,") for url in urls)
    data = [base64.b64decode(url.split(",", 1)[1]) for url in urls]
    return [Image.open(io.BytesIO(d)) for d in data]


def straight(image: Image.Image, width: int, height: int) -> Image.Image:
    """A picture that was sent, turned back; its size before the tilt is given."""
    turned = image.rotate(-catalog_image.TILT_DEGREES, Image.Resampling.BICUBIC)
    left, top = (image.width - width) // 2, (image.height - height) // 2
    return turned.crop((left, top, left + width, top + height))


def worn(category: str = "tops", scale: int = 1) -> Garment:
    """A red shirt under a "face" of thin black and white stripes that touches it."""
    photo = Image.new("RGB", (300 * scale, 600 * scale), "gray")
    draw = ImageDraw.Draw(photo)
    for x in range(100 * scale, 200 * scale, 10 * scale):
        color = "white" if x // (10 * scale) % 2 else "black"
        draw.rectangle((x, 100 * scale, x + 10 * scale - 1, 200 * scale - 1), color)
    box = (50 * scale, 200 * scale, 250 * scale, 400 * scale)
    draw.rectangle((box[0], box[1], box[2] - 1, box[3] - 1), "red")
    cutout = photo.crop(box).convert("RGBA")
    return Garment(cutout, category, "seg-1", original=photo, box=box)


def contrast(image: Image.Image, box: tuple[int, int, int, int]) -> int:
    darkest, lightest = image.convert("L").crop(box).getextrema()
    assert isinstance(darkest, int) and isinstance(lightest, int)
    return lightest - darkest


def test_the_models_image_becomes_the_drafts_image(
    requests: list[dict[str, Any]],
) -> None:
    garment = worn()
    draft = draft_of(garment)

    assert draft.warnings == []
    assert draft.image is not None and draft.image.size == (30, 40)
    # Only the shirt is solid, so it does not cover other clothes in a look.
    assert draft.image.getchannel("A").getbbox() == (10, 10, 20, 30)
    assert draft.garment is garment
    assert f"catalog={settings.OPENROUTER_MODEL}/prompt-" in draft.model_version
    assert len(requests) == 1


def test_the_request_sent_to_openrouter(requests: list[dict[str, Any]]) -> None:
    cutout = Image.new("RGBA", (3000, 1500), (0, 0, 0, 0))
    cutout.paste("red", (1000, 500, 2000, 1000))
    catalog_image.make_catalog_image(Garment(cutout, "bags", "seg-1"))

    [sent] = requests
    assert sent["url"] == "https://openrouter.ai/api/v1/images"
    assert sent["headers"] == {"Authorization": f"Bearer {KEY}"}
    assert sent["timeout"] == settings.OPENROUTER_TIMEOUT_SECONDS
    assert sent["json"]["model"] == settings.OPENROUTER_MODEL
    assert sent["json"]["aspect_ratio"] == "3:4"
    assert sent["json"]["background"] == "transparent"
    assert sent["json"]["output_format"] == "png"
    assert "Image 2" not in sent["json"]["prompt"]
    [image] = sent_images(sent)
    assert max(image.size) == 1536
    # The removed background is sent as white, not as the pixels behind it.
    assert image.getpixel((round(image.width * 0.2), image.height // 2)) == (255,) * 3


def test_the_pictures_are_tilted_so_the_model_cannot_copy_them(
    requests: list[dict[str, Any]],
) -> None:
    garment = worn()
    catalog_image.make_catalog_image(garment)

    cutout, photo = sent_images(requests[0])
    # Both by the same angle, with nothing cut off: 200 x 200 and 300 x 600 before.
    assert cutout.size == pytest.approx((245, 245), abs=3)
    assert photo.size == pytest.approx((445, 657), abs=3)
    # The photo's new corners are not white or black, which would look like an object.
    corner = photo.getpixel((2, 2))
    assert isinstance(corner, tuple) and 60 < min(corner) and max(corner) < 220
    # The draft still keeps the cut-out as it was.
    assert garment.image.size == (200, 200)


@pytest.mark.parametrize("scale", [1, 5])
def test_the_photo_is_sent_with_the_face_blurred(
    requests: list[dict[str, Any]], scale: int
) -> None:
    garment = worn(scale=scale)
    catalog_image.make_catalog_image(garment)

    [sent] = requests
    assert "Image 2" in sent["json"]["prompt"]
    _, tilted = sent_images(sent)
    # Large photos are made smaller, both before and after the tilt.
    size = (
        (300, 600) if scale == 1 else (round(1536 * 300 / 657), round(1536 * 600 / 657))
    )
    photo = straight(tilted, *size)
    unit = photo.width / 300
    # Nothing is left of the face's stripes, down to the collar it touches.
    x1, y1, x2, y2 = (round(v * unit) for v in (100, 100, 200, 196))
    assert contrast(photo, (x1, y1, x2, y2)) < 60
    assert garment.original is not None
    before = garment.original.resize(photo.size)
    assert contrast(before, (x1, y1, x2, y2)) > 200
    # The garment itself is sharp.
    red = photo.getpixel((round(60 * unit), round(300 * unit)))
    assert isinstance(red, tuple) and red[0] > 240 and red[1] < 15


def test_the_photo_is_not_sent_when_it_could_show_a_face() -> None:
    known = worn()
    assert catalog_image.blurred_photo(known) is not None
    assert catalog_image.blurred_photo(worn("accessories")) is None
    whole = known.image.convert("RGB")  # The fake segmentation cuts nothing out.
    for garment in (
        Garment(known.image, "tops", "seg-1"),
        Garment(known.image, "tops", "seg-1", original=known.original),
        Garment(whole, "tops", "seg-1", original=known.original, box=known.box),
    ):
        assert catalog_image.blurred_photo(garment) is None


@pytest.mark.parametrize("category", get_taxonomy().categories)
def test_the_prompt_has_the_rules_of_one_category(category: str) -> None:
    prompt = catalog_image.build_prompt(category, with_photo=False)
    label = get_taxonomy().categories[category].label

    assert f"(category: {label})" in prompt
    assert "{" not in prompt
    assert prompt.count("\n## ") == 1
    sleeves = category in ("tops", "knitwear", "jackets-coats")
    assert ("Long sleeves:" in prompt) is sleeves


def test_the_prompt_names_the_type_when_it_is_known(
    requests: list[dict[str, Any]],
) -> None:
    known = worn()
    for garment_type in ("Tank Top", None):
        catalog_image.make_catalog_image(replace(known, type=garment_type))

    with_type, without = (r["json"]["prompt"] for r in requests)
    assert 'type is "Tank Top"' in with_type
    # The stain check stays last, or the model often ignores it.
    assert with_type.index('"Tank Top"') < with_type.index("Final check, stains:")
    assert "{" not in with_type
    assert "item's type is" not in without


@pytest.mark.parametrize(
    ("answer", "status"),
    [
        (httpx.ReadTimeout("busy"), 200),
        ({"error": {"message": "content moderation"}}, 403),
        ({"error": {"message": "no credit"}}, 402),
        ({"data": []}, 200),
        ({"data": [{"b64_json": "bm90IGFuIGltYWdl"}]}, 200),
    ],
)
def test_a_failure_shows_the_cut_out_and_is_not_paid_twice(
    monkeypatch: pytest.MonkeyPatch, answer: dict[str, Any] | Exception, status: int
) -> None:
    sent = answer_with(monkeypatch, answer, status)
    garment = worn()
    draft = draft_of(garment)

    assert draft.warnings == [run.CATALOG_WARNING]
    assert draft.image is garment.image
    assert len(sent) == 1


def test_the_openrouter_stage_needs_a_key() -> None:
    with pytest.raises(ValidationError, match="needs OPENROUTER_API_KEY"):
        Settings(
            _env_file=None,
            SECRET_KEY=settings.SECRET_KEY,
            FIRST_SUPERUSER=settings.FIRST_SUPERUSER,
            FIRST_SUPERUSER_PASSWORD=settings.FIRST_SUPERUSER_PASSWORD,
            CATALOG_STAGE="openrouter",
            OPENROUTER_API_KEY="",
        )
