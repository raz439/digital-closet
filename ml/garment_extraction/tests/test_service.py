"""The whole service with fake models: Qwen answers with fixed text and SAM with fixed masks."""

import base64
import io
import json
from contextlib import nullcontext

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from garment_extraction import server

SIZE = (300, 400)
MASKS = {
    "person": (slice(20, 390), slice(80, 220)),
    "white t-shirt": (slice(60, 180), slice(90, 210)),
    "blue jeans": (slice(185, 350), slice(95, 205)),
    "handbag": (slice(200, 260), slice(200, 250)),
    "black boots": (slice(360, 385), slice(100, 200)),
}


class FakeSegmenter:
    def __init__(self, photo):
        self.photo, self.regions = photo, {}

    def __call__(self, prompt, roi, turns=0):
        if prompt not in MASKS or turns:
            return []
        areas = MASKS[prompt] if isinstance(MASKS[prompt], list) else [MASKS[prompt]]
        left, top, right, bottom = roi
        found = []
        for score, area in zip((0.9, 0.5), areas):
            mask = np.zeros((self.photo.height, self.photo.width), bool)
            mask[area] = True
            inside = np.zeros_like(mask)
            inside[top:bottom, left:right] = mask[top:bottom, left:right]
            if inside.any():
                found.append((score, inside))
        return found


class FakeModels:
    version = "garment-extraction-1"
    turn = nullcontext()

    def segmenter(self, photo):
        return FakeSegmenter(photo)

    def reader(self):
        return self

    def finish(self, photo):
        pass


def garment(category, sub_category, color, name, box):
    return dict(category=category, sub_category=sub_category, colors=[color], description_en=name, sam_prompt=name, boxes=[box])


SHIRT = garment("tops", "T-Shirt", "white", "white t-shirt", [90, 60, 210, 180])
JEANS = garment("bottoms", "Jeans", "blue", "blue jeans", [95, 185, 205, 350])
BOOTS = garment("shoes", "Boots", "black", "black boots", [100, 360, 200, 385])
BAG = garment("bags", "Handbag / Shoulder Bag", "black", "handbag", [200, 200, 250, 260])


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(server, "load_models", FakeModels)
    with TestClient(server.app) as test_client:
        yield test_client


def answer(monkeypatch, image_type, items, bag=False):
    prompts = []

    def infer(models, photo, capture_type):
        prompts.append(capture_type)
        return json.dumps(dict(image_type=image_type, items=items)), dict(processed_size=photo.size)

    monkeypatch.setattr(FakeModels, "infer", infer, raising=False)
    accessories = json.dumps(dict(bag=dict(present=bag), sunglasses=dict(present=False)))
    monkeypatch.setattr(FakeModels, "accessories", lambda *a: accessories, raising=False)
    monkeypatch.setattr(FakeModels, "type", lambda *a: '{"type": "top"}', raising=False)
    return prompts


def send(client, size=SIZE, exif=None):
    data = io.BytesIO()
    Image.new("RGB", size, (120, 130, 140)).save(data, format="JPEG", **({"exif": exif} if exif else {}))
    return client.post("/api/garment-extraction", files={"file": ("photo.jpg", data.getvalue(), "image/jpeg")})


def test_outfit(client, monkeypatch):
    prompts = answer(monkeypatch, "outfit", [SHIRT, JEANS], bag=True)
    response = send(client)
    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"model_version", "items", "left_out", "calls"} and body["model_version"] == "garment-extraction-1"
    assert [(i["category"], i["colors"]) for i in body["items"]] == [("Tops", ["white"]), ("Bottoms", ["blue"])]
    assert all(set(i) == {"category", "type", "colors", "confidence", "cutout", "box"} for i in body["items"])
    assert [i["type"] for i in body["items"]] == [None, None]  # Nothing is covered.
    assert prompts == ["outfit"]
    image = Image.open(io.BytesIO(base64.b64decode(body["items"][0]["cutout"])))
    assert image.format == "PNG" and image.mode == "RGBA" and image.size == (120, 120)


def test_a_bag_is_left_out_of_an_outfit(client, monkeypatch):
    answer(monkeypatch, "outfit", [BAG, BOOTS], bag=True)
    body = send(client).json()
    assert [i["category"] for i in body["items"]] == ["Shoes"]
    assert body["left_out"] == [{"name": "handbag", "reason": "belts, jewelry, other small accessories and partly hidden bags are left out of a full look"}]


def test_what_the_photo_shows_of_a_garment_decides(client, monkeypatch):
    answer(monkeypatch, "outfit", [SHIRT, dict(BAG, visible="clear"), dict(BOOTS, visible="only_a_detail")])
    body = send(client).json()
    assert [i["category"] for i in body["items"]] == ["Tops", "Bags"]
    assert body["left_out"] == [{"name": "black boots", "reason": "only a small piece of it shows in the photo"}]


@pytest.mark.parametrize("listed", [[BAG], []])
def test_a_bag_that_the_photo_is_about_stays(client, monkeypatch, listed):
    """Also when the model did not list it, and only the second question finds it."""
    answer(monkeypatch, "outfit", listed, bag=True)
    body = send(client).json()
    assert [i["category"] for i in body["items"]] == ["Bags"] and body["left_out"] == []


def test_only_clothes_that_are_mostly_covered_have_a_type(client, monkeypatch):
    strip = (slice(60, 180), slice(130, 150))  # 5% of the person: under an open jacket, for example.
    monkeypatch.setitem(MASKS, "white t-shirt", strip)
    shirt = dict(SHIRT, boxes=[[130, 60, 150, 180]])
    answer(monkeypatch, "outfit", [shirt, JEANS, BOOTS])
    # The boots are small too, but shoes are small even when all of them shows.
    assert [i["type"] for i in send(client).json()["items"]] == ["T-Shirt", None, None]
    answer(monkeypatch, "outfit", [dict(shirt, sub_category="Other"), JEANS])
    assert [i["type"] for i in send(client).json()["items"]] == [None, None]
    monkeypatch.delitem(MASKS, "person")
    answer(monkeypatch, "single", [shirt])
    assert [i["type"] for i in send(client).json()["items"]] == [None]


CARDIGAN = garment("knitwear", "Cardigan", "red", "striped cardigan", [85, 60, 215, 200])
TOP_UNDER_IT = garment("tops", "Other", "black", "black top under cardigan", [110, 60, 165, 200])
OPEN_CARDIGAN = (slice(60, 200), np.r_[85:150, 165:215])
TOP_IN_THE_GAP = (slice(70, 190), slice(150, 165))


@pytest.mark.parametrize("marked_as_top, boxes", [
    ([OPEN_CARDIGAN], [[85, 60, 215, 200]]),
    ([OPEN_CARDIGAN, TOP_IN_THE_GAP], [[85, 60, 215, 200], [150, 70, 165, 190]]),
])
def test_a_slice_of_a_garment_is_not_a_second_garment(client, monkeypatch, marked_as_top, boxes):
    # Asked for a "top" in a close crop around the gap, SAM first marks the slice of the cardigan that the crop shows.
    monkeypatch.setitem(MASKS, "striped cardigan", OPEN_CARDIGAN)
    monkeypatch.setitem(MASKS, "top", marked_as_top)
    answer(monkeypatch, "outfit", [CARDIGAN, TOP_UNDER_IT])
    assert [i["box"] for i in send(client).json()["items"]] == boxes


def test_a_shirt_that_hardly_shows_is_left_out(client, monkeypatch):
    monkeypatch.setitem(MASKS, "white t-shirt", (slice(178, 184), slice(95, 205)))  # Only its hem, above the jeans.
    answer(monkeypatch, "outfit", [dict(SHIRT, boxes=[[95, 178, 205, 184]]), JEANS])
    body = send(client).json()
    assert [i["category"] for i in body["items"]] == ["Bottoms"]
    [left_out] = body["left_out"]
    assert left_out["name"] == "white t-shirt" and left_out["reason"].startswith("barely visible: what shows is only 1.")


@pytest.mark.parametrize("answered, image_type", [("single", "single"), ("hanger", "hanger"), ("outfit", "single")])
def test_garment_that_nobody_wears(client, monkeypatch, answered, image_type):
    """Qwen often calls a garment that lies flat an outfit and adds clothes at the edge of the photo."""
    monkeypatch.delitem(MASKS, "person")
    prompts = answer(monkeypatch, answered, [SHIRT, JEANS])
    types = []
    extract = server.extract_items
    monkeypatch.setattr(server, "extract_items", lambda photo, kind, *a: types.append(kind) or extract(photo, kind, *a))
    body = send(client).json()
    assert [i["category"] for i in body["items"]] == ["Bottoms"]
    assert prompts == ["single"] and types == [image_type]


@pytest.mark.parametrize("legs", [(slice(330, 400), slice(80, 200)), (slice(140, 380), slice(0, 40))])
def test_legs_of_the_photographer_are_not_an_outfit(client, monkeypatch, legs):
    """At the bottom of the photo, and tall ones at its side."""
    monkeypatch.setitem(MASKS, "person", legs)
    assert answer(monkeypatch, "outfit", [SHIRT]) == []
    assert [i["category"] for i in send(client).json()["items"]] == ["Tops"]


def test_box_is_where_the_cutout_was_taken_from(client, monkeypatch):
    answer(monkeypatch, "outfit", [SHIRT, JEANS])
    for item in send(client).json()["items"]:
        left, top, right, bottom = item["box"]
        image = Image.open(io.BytesIO(base64.b64decode(item["cutout"])))
        assert image.size == (right - left, bottom - top)
        rows, columns = MASKS["white t-shirt" if item["category"] == "Tops" else "blue jeans"]
        assert abs(left - columns.start) <= 5 and abs(top - rows.start) <= 5


def test_rotated_photo_is_turned_upright(client, monkeypatch):
    answer(monkeypatch, "outfit", [SHIRT])
    exif = Image.Exif()
    exif[0x0112] = 6
    body = send(client, size=SIZE[::-1], exif=exif).json()
    assert [i["category"] for i in body["items"]] == ["Tops"]


def test_nothing_found(client, monkeypatch):
    answer(monkeypatch, "outfit", [])
    assert send(client).json() == {"model_version": "garment-extraction-1", "items": [], "left_out": [], "calls": []}


def test_unreadable_file(client):
    response = client.post("/api/garment-extraction", files={"file": ("photo.jpg", b"not an image", "image/jpeg")})
    assert response.status_code == 400


def test_health(client):
    assert client.get("/api/health").json() == {"status": "ok"}
