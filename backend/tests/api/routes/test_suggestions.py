import io
import json
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.core.config import settings

URL = f"{settings.API_V1_STR}/item-suggestions/"
JEANS = {
    "sub_category": "Jeans",
    "fit": "wide leg",
    "item_length": "full length",
    "rise": "high rise",
    "pattern": "solid",
    "colors": ["blue"],
    "style": "casual",
    "season": "all year",
    "name": "Blue wide leg jeans",
}


def photo() -> dict[str, Any]:
    output = io.BytesIO()
    Image.new("RGBA", (30, 40), (0, 0, 255, 255)).save(output, format="PNG")
    return {"file": ("jeans.png", output.getvalue(), "image/png")}


def model_answers(monkeypatch: pytest.MonkeyPatch, *answers: Any) -> None:
    """Turn the Ollama stage on, with a server that gives these answers in order."""
    left = list(answers)

    def post(url: str, **_: Any) -> httpx.Response:
        answer = left.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return httpx.Response(
            200,
            json={"response": json.dumps(answer)},
            request=httpx.Request("POST", url),
        )

    monkeypatch.setattr(httpx, "post", post)
    monkeypatch.setattr(settings, "ATTRIBUTES_STAGE", "ollama")
    monkeypatch.setattr(settings, "OLLAMA_URL", "https://ollama.test")


def test_suggests_the_category_and_its_details(
    client: TestClient,
    normal_user_token_headers: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    model_answers(monkeypatch, {"category": "bottoms"}, JEANS)
    response = client.post(URL, headers=normal_user_token_headers, files=photo())
    assert response.status_code == 200
    body = response.json()
    assert (body["category"], body["type"]) == ("bottoms", "Jeans")
    assert body["name"] == "Blue wide leg jeans"
    assert body["colors"] == ["blue"]
    assert body["details"]["fit"] == "wide leg"


@pytest.mark.parametrize(
    "answers",
    [
        [httpx.ReadTimeout("slow")],
        [{"category": "spaceships"}],
        [{"category": "bottoms"}, {"nonsense": 1}],
    ],
)
def test_a_failing_model_answers_503(
    client: TestClient,
    normal_user_token_headers: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
    answers: list[Any],
) -> None:
    model_answers(monkeypatch, *answers)
    response = client.post(URL, headers=normal_user_token_headers, files=photo())
    assert response.status_code == 503


def test_the_fake_stage_is_never_shown_as_a_suggestion(
    client: TestClient,
    normal_user_token_headers: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "ATTRIBUTES_STAGE", "fake")
    response = client.post(URL, headers=normal_user_token_headers, files=photo())
    assert response.status_code == 503


def test_needs_a_login(client: TestClient) -> None:
    assert client.post(URL, files=photo()).status_code == 401


def test_rejects_a_file_that_is_not_an_image(
    client: TestClient,
    normal_user_token_headers: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    model_answers(monkeypatch)
    files = {"file": ("x.png", b"not an image", "image/png")}
    response = client.post(URL, headers=normal_user_token_headers, files=files)
    assert response.status_code == 422
