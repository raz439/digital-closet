import base64
import io
import json
from typing import Any

import httpx
import pytest
from PIL import Image
from pydantic import ValidationError

from app.core.config import Settings, settings
from app.stages import attributes, run
from app.stages.contract import Garment
from app.taxonomy import get_taxonomy, validate_clothing_values
from tests.utils.stages import draft_of

CATEGORIES = get_taxonomy().categories
JEANS = {
    "sub_category": "Jeans",
    "fit": "wide leg",
    "item_length": "full length",
    "rise": None,
    "pattern": "solid",
    "colors": ["blue", "white"],
    "style": "casual",
    "season": "all year",
    "name": "Blue wide leg jeans",
}


@pytest.fixture
def requests(monkeypatch: pytest.MonkeyPatch) -> list[dict[str, Any]]:
    """Turn the Ollama stage on, with a server that answers JEANS."""
    return answer_with(monkeypatch, json.dumps(JEANS))


def answer_with(
    monkeypatch: pytest.MonkeyPatch, answer: str | Exception, status: int = 200
) -> list[dict[str, Any]]:
    sent: list[dict[str, Any]] = []

    def post(url: str, **options: Any) -> httpx.Response:
        sent.append({"url": url, **options})
        if isinstance(answer, Exception):
            raise answer
        request = httpx.Request("POST", url)
        return httpx.Response(status, json={"response": answer}, request=request)

    monkeypatch.setattr(httpx, "post", post)
    monkeypatch.setattr(settings, "ATTRIBUTES_STAGE", "ollama")
    monkeypatch.setattr(settings, "OLLAMA_URL", "https://ollama.test/")
    return sent


def bottoms() -> Garment:
    return Garment(Image.new("RGBA", (3000, 1500), (0, 0, 0, 0)), "bottoms", "seg-1")


def test_the_models_answer_becomes_a_draft(requests: list[dict[str, Any]]) -> None:
    draft = draft_of(bottoms())

    assert draft.warnings == []
    assert draft.predicted == {
        "name": "Blue wide leg jeans",
        "category": "bottoms",
        "type": "Jeans",
        "colors": ["blue", "white"],
        "styles": ["casual"],
        "seasons": ["all year"],
        # rise is null: the model could not see it.
        "details": {
            "fit": "wide leg",
            "item_length": "full length",
            "pattern": "solid",
        },
    }
    assert draft.model_version.endswith(f"attributes={settings.OLLAMA_MODEL}")
    assert len(requests) == 1


def test_the_request_sent_to_the_server(
    monkeypatch: pytest.MonkeyPatch, requests: list[dict[str, Any]]
) -> None:
    monkeypatch.setattr(settings, "OLLAMA_VERIFY_TLS", False)
    attributes.read_attributes(bottoms().image, "bottoms")

    [sent] = requests
    assert sent["url"] == "https://ollama.test/api/generate"
    assert sent["timeout"] == settings.OLLAMA_TIMEOUT_SECONDS
    assert sent["verify"] is False
    body = sent["json"]
    assert body["model"] == settings.OLLAMA_MODEL
    assert body["stream"] is False
    [photo] = body["images"]
    with Image.open(io.BytesIO(base64.b64decode(photo))) as image:
        assert (image.format, image.size) == ("JPEG", (768, 384))
        # The removed background is sent as white, not black.
        assert image.getpixel((0, 0)) == (255, 255, 255)


@pytest.mark.parametrize("category", CATEGORIES.values(), ids=lambda c: c.id)
def test_the_prompt_and_format_cover_the_whole_category(category: Any) -> None:
    prompt = attributes.build_prompt(category)
    schema = attributes.answer_schema(category)
    properties = schema["properties"]

    assert f"'{category.label}'" in prompt
    assert properties["sub_category"]["enum"] == list(category.types)
    assert schema["required"] == list(properties)
    # The model must know the colors the format allows, or it picks a wrong one.
    assert f"{list(get_taxonomy().colors)}" in prompt
    assert properties["colors"]["items"]["enum"] == list(get_taxonomy().colors)
    for name, rules in category.types.items():
        assert f"- {name}: " in prompt
        for key, values in rules.attributes.items():
            assert f"{key}: {list(values)}" in prompt
            allowed = properties[key]["anyOf"][0]["enum"]
            assert set(values) <= set(allowed)
            assert len(set(allowed)) == len(allowed)


def test_fields_of_other_types_are_ignored(monkeypatch: pytest.MonkeyPatch) -> None:
    # Sweatpants have no rise; "mom" is a fit for jeans only.
    answer = JEANS | {"sub_category": "Sweatpants", "rise": "low rise", "fit": "mom"}
    answer_with(monkeypatch, json.dumps(answer))
    draft = draft_of(bottoms())

    assert draft.predicted["details"] == {
        "item_length": "full length",
        "pattern": "solid",
    }
    assert draft.warnings == [run.DROPPED_WARNING]  # For the fit, not for the rise.


@pytest.mark.parametrize(
    ("answer", "status"),
    [
        (httpx.ReadTimeout("busy"), 200),
        (httpx.ConnectError("refused"), 200),
        ("", 504),
        ("not json", 200),
        ('{"sub_category": "Jeans"}', 200),
    ],
)
def test_a_failing_server_leaves_only_the_category(
    monkeypatch: pytest.MonkeyPatch, answer: str | Exception, status: int
) -> None:
    answer_with(monkeypatch, answer, status)
    draft = draft_of(bottoms())

    assert draft.warnings == [run.ATTRIBUTES_WARNING]
    assert draft.predicted["name"] == "Bottoms"
    assert draft.predicted["type"] is None
    values = {k: v for k, v in draft.predicted.items() if k != "name"}
    validate_clothing_values(**values)


def test_the_ollama_stage_needs_an_address() -> None:
    with pytest.raises(ValidationError, match="needs OLLAMA_URL"):
        Settings(
            _env_file=None,
            SECRET_KEY=settings.SECRET_KEY,
            FIRST_SUPERUSER=settings.FIRST_SUPERUSER,
            FIRST_SUPERUSER_PASSWORD=settings.FIRST_SUPERUSER_PASSWORD,
            ATTRIBUTES_STAGE="ollama",
            OLLAMA_URL="",
        )
