"""Stage 3: read the type, colors, details and name from the catalog photo.

ATTRIBUTES_STAGE picks how: fake, or ollama, a vision model on an Ollama server.
The prompt and the answer format are the ones compared on real photos in ML-1.
The color rules were added later, after comparing 20 mostly light items.
"""

import base64
import io
from typing import Any

import httpx
from PIL import Image
from pydantic import BaseModel, ConfigDict

from app import trace
from app.core.config import settings
from app.stages.contract import Attributes, check_category
from app.taxonomy import Category, get_taxonomy

# The server spends most of its time reading the picture: 37 seconds at 1024, 21 at 768
# and 10 at 512. On 18 catalog images, the details were as good at 512.
MAX_SIDE = 512


class ModelAnswer(BaseModel):
    """The model's JSON. The details, such as fit, arrive as extra fields."""

    model_config = ConfigDict(extra="allow")

    sub_category: str
    colors: list[str]
    style: str
    season: str
    name: str


class CategoryAnswer(BaseModel):
    category: str


def read_attributes(image: Image.Image, category: str) -> Attributes:
    if settings.ATTRIBUTES_STAGE == "ollama":
        return ollama_attributes(image, category)
    return fake_attributes(category)


def fake_attributes(category: str) -> Attributes:
    """A white T-shirt for a top, and nothing for the rest."""
    if category != "tops":
        return Attributes(model_version="fake-1")
    return Attributes(
        model_version="fake-1",
        name="White T-shirt",
        type="T-Shirt",
        colors=["white"],
        styles=["casual"],
        seasons=["summer"],
        details={"pattern": "solid", "fit": "regular"},
    )


def ollama_attributes(image: Image.Image, category: str) -> Attributes:
    """Ask the vision model. Any failure raises, and the draft then keeps only
    its category."""
    rules = get_taxonomy().categories[category]
    request = ollama_request(image, rules)
    with trace.step(
        "read_details",
        model=settings.OLLAMA_MODEL,
        prompt=request["prompt"],
        inputs=[image],
    ) as step:
        step.answer = ask_ollama(request)
        return parse_answer(step.answer, rules)


def ollama_category(image: Image.Image) -> str:
    """Ask the vision model for the category ID, for a photo that did not go
    through segmentation. Raises when the model fails."""
    categories = get_taxonomy().categories
    options = "\n".join(
        f"- {key}: {rules.label} ({', '.join(rules.types)})"
        for key, rules in categories.items()
    )
    prompt = (
        "You are tagging one clothing item for a digital wardrobe app. "
        f"Choose its category from:\n{options}\n"
        "Answer with one JSON object only."
    )
    schema = {
        "type": "object",
        "properties": {"category": {"type": "string", "enum": list(categories)}},
        "required": ["category"],
    }
    text = ask_ollama(model_request(image, prompt, schema))
    category = CategoryAnswer.model_validate_json(text).category
    check_category(category)
    return category


def ask_ollama(request: dict[str, Any]) -> str:
    response = httpx.post(
        settings.OLLAMA_URL.rstrip("/") + "/api/generate",
        json=request,
        timeout=settings.OLLAMA_TIMEOUT_SECONDS,
        verify=settings.OLLAMA_VERIFY_TLS,
    )
    response.raise_for_status()
    answer: str = response.json()["response"]
    return answer


def ollama_request(image: Image.Image, category: Category) -> dict[str, Any]:
    return model_request(image, build_prompt(category), answer_schema(category))


def model_request(
    image: Image.Image, prompt: str, schema: dict[str, Any]
) -> dict[str, Any]:
    return {
        "model": settings.OLLAMA_MODEL,
        "prompt": prompt,
        "images": [jpeg_base64(image)],
        "format": schema,
        "stream": False,
        "think": False,
        "options": {"temperature": 0, "seed": 13},
    }


def parse_answer(text: str, category: Category) -> Attributes:
    answer = ModelAnswer.model_validate_json(text)
    chosen = category.types.get(answer.sub_category)
    # The format lists the fields of every type, so ignore the other types' ones.
    details = {
        key: value
        for key, value in (answer.model_extra or {}).items()
        if chosen and key in chosen.attributes and isinstance(value, str)
    }
    return Attributes(
        model_version=settings.OLLAMA_MODEL,
        name=answer.name,
        type=answer.sub_category,
        colors=answer.colors,
        styles=[answer.style],
        seasons=[answer.season],
        details=details,
    )


def jpeg_base64(image: Image.Image) -> str:
    """The image on a white background, at most MAX_SIDE pixels on its longest side."""
    small = image.convert("RGBA")
    small.thumbnail((MAX_SIDE, MAX_SIDE))
    white = Image.new("RGBA", small.size, "white")
    output = io.BytesIO()
    Image.alpha_composite(white, small).convert("RGB").save(
        output, format="JPEG", quality=95
    )
    return base64.b64encode(output.getvalue()).decode()


def build_prompt(category: Category) -> str:
    fields_per_type = "\n".join(
        f"- {name}: "
        + (
            "; ".join(f"{key}: {list(v)}" for key, v in rules.attributes.items())
            or "(no extra fields)"
        )
        for name, rules in category.types.items()
    )
    return (
        "You are tagging one clothing item for a digital wardrobe app. "
        f"Its category is '{category.label}'.\n"
        f"1. Choose its type (sub_category) from: {list(category.types)}.\n"
        "2. Fill ONLY the fields listed for that type, choosing values ONLY from the "
        "given lists. Set every field not listed for that type to null. If a listed "
        "field cannot be seen in the image, use null.\n"
        f"Fields per type:\n{fields_per_type}\n"
        "3. For every item also give: colors (1-3 values, most dominant first), "
        "style and season.\n"
        # Without the list, the model starts a word such as "light" or "pale", which
        # the format blocks, and it ends on a wrong color such as "pink".
        f"Choose colors ONLY from: {list(get_taxonomy().colors)}. Give the basic "
        "color, never a shade: light blue, pale blue, navy and denim are blue; "
        "cream and off-white are white; mustard and pale yellow are yellow; olive, "
        "mint and pistachio are green; lilac and lavender are purple.\n"
        "4. name: a short English display name for the item, as a shopper would see "
        "it in a wardrobe app. 2-5 words, only the first word capitalized, built as "
        "<main color> <one key detail if useful> <item noun>, e.g. 'White T-shirt', "
        "'Black tailored pants', 'Gold sequin clutch', 'Beige knit cardigan'. "
        "Only the colors field is limited to the basic colors: in the name, say the "
        "shade when it is clear, e.g. 'Light blue linen shirt', 'Navy pleated skirt'. "
        "Do not invent brands or details you cannot see.\n"
        "Answer with one JSON object only."
    )


def answer_schema(category: Category) -> dict[str, Any]:
    """The JSON schema Ollama holds the model to, so it can only answer with
    values from the taxonomy."""
    taxonomy = get_taxonomy()
    details: dict[str, list[str]] = {}
    for rules in category.types.values():
        for key, values in rules.attributes.items():
            known = details.setdefault(key, [])
            known.extend(value for value in values if value not in known)

    def one_of(values: Any) -> dict[str, Any]:
        return {"type": "string", "enum": list(values)}

    properties: dict[str, Any] = {
        "sub_category": one_of(category.types),
        **{k: {"anyOf": [one_of(v), {"type": "null"}]} for k, v in details.items()},
        "colors": {
            "type": "array",
            "items": one_of(taxonomy.colors),
            "minItems": 1,
            "maxItems": 3,
        },
        "style": one_of(taxonomy.styles),
        "season": one_of(taxonomy.seasons),
        "name": {"type": "string", "maxLength": 60},
    }
    return {
        "type": "object",
        "properties": properties,
        "required": list(properties),
    }
