"""The hosted mode with fake HTTP answers: no key, network, GPU or torch."""

import base64
import io
import json
import os
import subprocess
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import httpx
import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from garment_extraction import hosted, server
from garment_extraction.errors import ModelError
from garment_extraction.sam import RESCUE_PROMPTS

KEY = "secret-key"
SETTINGS = {"ROBOFLOW_API_KEY": KEY, "OLLAMA_URL": "https://ollama.test/"}
SIZE = (300, 400)
SHIRT = dict(category="tops", sub_category="T-Shirt", colors=["white"], description_en="white t-shirt",
             sam_prompt="white t-shirt", boxes=[[300, 150, 700, 450]])


def rle(mask, compressed=True):
    """The other direction of decode_rle, as COCO writes it."""
    flat = mask.T.reshape(-1)
    edges = np.flatnonzero(np.diff(flat)) + 1
    counts = np.diff([0, *edges, flat.size]).tolist()
    if flat[0]:
        counts = [0, *counts]
    text = ""
    for i, count in enumerate(counts):
        value = count - counts[i - 2] if i > 2 else count
        more = True
        while more:
            char = value & 0x1F
            value >>= 5
            more = value != -1 if char & 0x10 else value != 0
            text += chr((char | 0x20 if more else char) + 48)
    return {"size": list(mask.shape), "counts": text if compressed else counts}


def sent_image(request):
    return Image.open(io.BytesIO(base64.b64decode(json.loads(request.content)["image"]["value"])))


def sam_answer(*predictions):
    return httpx.Response(200, json={"prompt_results": [{"predictions": [dict(confidence=s, masks=m) for s, m in predictions]}]})


def dark(image):
    return np.asarray(image.convert("L")) < 128


def segmenter(photo, handler):
    return hosted.RoboflowSegmenter(httpx.Client(transport=httpx.MockTransport(handler)), KEY, photo)


def test_decodes_the_compressed_masks_of_coco():
    # Written by pycocotools: a block with a hole, which a polygon would lose.
    mask = np.zeros((40, 30), bool)
    mask[5:35, 4:26] = True
    mask[15:20, 10:15] = False
    known = {"size": [40, 30], "counts": "U5n0:0000000000\\OK55KK55KK55KK55KK55?00000000000000000000k4"}
    assert rle(mask) == known
    assert np.array_equal(hosted.decode_rle(known, (30, 40)), mask)
    assert np.array_equal(hosted.decode_rle(rle(mask, compressed=False), (30, 40)), mask)


@pytest.mark.parametrize("seed", range(5))
def test_decodes_any_mask(seed):
    mask = np.random.default_rng(seed).random((37, 53)) < 0.3
    assert np.array_equal(hosted.decode_rle(rle(mask), (53, 37)), mask)


@pytest.mark.parametrize("broken", [None, {}, {"size": [40, 30], "counts": "1"}, {"size": [30, 40], "counts": [1200]}, {"size": [40, 30], "counts": "o"}])
def test_broken_mask(broken):
    with pytest.raises(ModelError):
        hosted.decode_rle(broken, (30, 40))


@pytest.mark.parametrize("size", [(300, 400), (3000, 4000)])
@pytest.mark.parametrize("turns", [0, 1, 2, 3])
def test_mask_returns_to_its_place(size, turns):
    """The photo has one dark, asymmetric shape, and the fake SAM marks what is dark in the image it receives."""
    unit = size[0] // 100
    pixels = np.full((size[1], size[0], 3), 255, np.uint8)
    pixels[40 * unit : 90 * unit, 30 * unit : 45 * unit] = 0
    pixels[80 * unit : 90 * unit, 30 * unit : 70 * unit] = 0
    photo = Image.fromarray(pixels)
    roi = (20 * unit, 25 * unit, 80 * unit, 125 * unit)
    sizes = []

    def handler(request):
        image = sent_image(request)
        sizes.append(image.size)
        return sam_answer((0.9, rle(dark(image))))

    [(score, mask)] = segmenter(photo, handler)("shirt", roi, turns)
    assert score == 0.9 and mask.shape == (size[1], size[0]) and mask.dtype == bool
    assert np.count_nonzero(mask != (pixels[:, :, 0] == 0)) <= 0.01 * np.count_nonzero(mask)
    assert max(sizes[0]) <= hosted.SAM_MAX_SIDE and (sizes[0][0] > sizes[0][1]) == bool(turns % 2)


def test_request_and_no_second_payment():
    requests = []

    def handler(request):
        requests.append(request)
        image = sent_image(request)
        return sam_answer((0.9, rle(np.ones(image.size[::-1], bool))), (0.35, rle(np.ones(image.size[::-1], bool))))

    segment = segmenter(Image.new("RGB", SIZE), handler)
    full = (0, 0, *SIZE)
    assert len(segment("person", full)) == 1  # A score has to be above the threshold, as on the GPU.
    segment("person", full)
    assert segment.calls == len(requests) == 1
    body = json.loads(requests[0].content)
    assert requests[0].url == hosted.SAM_URL and requests[0].headers["Authorization"] == f"Bearer {KEY}"
    assert body["prompts"] == [{"type": "text", "text": "person"}]
    assert body["format"] == "rle" and body["output_prob_thresh"] == 0.35
    segment("shirt", full)
    segment("person", (0, 0, 100, 100))
    segment("person", full, 1)
    segment("person", full, 0, 0.5)
    assert segment.calls == 5
    segment.regions.clear()
    segment("person", full)
    assert segment.calls == 6


def test_limit_keeps_the_best_in_their_order():
    mask = rle(np.ones(SIZE[::-1], bool))
    segment = segmenter(Image.new("RGB", SIZE), lambda request: sam_answer(*[(s, mask) for s in (0.5, 0.9, 0.4, 0.8)]))
    assert [score for score, _ in segment("shirt", (0, 0, *SIZE), limit=2)] == [0.9, 0.8]


def fail(request):
    raise httpx.ReadTimeout("late", request=request)


BAD_ANSWERS = [
    fail,
    lambda request: httpx.Response(401, text=f"bad key {KEY}"),
    lambda request: httpx.Response(500),
    lambda request: httpx.Response(200, text="<html>"),
    lambda request: httpx.Response(200, json={}),
    lambda request: httpx.Response(200, json={"prompt_results": [], "response": "{}"}),
    lambda request: httpx.Response(200, json={"prompt_results": [{}], "response": '{"image_type": "single"'}),
    lambda request: httpx.Response(200, json={"prompt_results": {}, "response": '{"image_type": "single", "items": null, "subject_box": null}'}),
]


@pytest.fixture
def service(monkeypatch):
    """The whole service in hosted mode. Returns a function that sends a photo, given the two fake servers."""
    monkeypatch.setenv("GARMENT_MODELS", "hosted")
    monkeypatch.setattr(hosted, "read_settings", lambda: SETTINGS)

    def send(sam, ollama):
        with TestClient(server.app) as client:
            models = server.app.state.models
            models.sam_client = httpx.Client(transport=httpx.MockTransport(sam))
            models.ollama.client = httpx.Client(transport=httpx.MockTransport(ollama))
            data = io.BytesIO()
            Image.new("RGB", SIZE, (120, 130, 140)).save(data, format="JPEG")
            answer = client.post("/api/garment-extraction", files={"file": ("photo.jpg", data.getvalue(), "image/jpeg")})
            assert models.segmenters == {}
            return answer

    return send


def good_sam(request):
    body, image = json.loads(request.content), sent_image(request)
    mask = np.zeros(image.size[::-1], bool)
    if body["prompts"][0]["text"] == "white t-shirt":
        mask[image.height // 4 : image.height * 3 // 4, image.width // 4 : image.width * 3 // 4] = True
    return sam_answer((0.9, rle(mask))) if mask.any() else sam_answer()


def good_ollama(items, asked=None, sunglasses=False, top_is="top"):
    def handler(request):
        body = json.loads(request.content)
        if asked is not None:
            asked.append(body)
        answers = dict(image_type="single", items=items, subject_box=None, bag={"present": False}, sunglasses={"present": False},
                       lower_edge="waist", type="top", upper_garment_lower_edge="waist", upper_garment_type=top_is)
        if "items" in body["format"]["required"]:
            answers["sunglasses"] = sunglasses  # Here it is one of the questions that come with the list.
        return httpx.Response(200, json={"response": json.dumps({name: answers[name] for name in body["format"]["required"]})})

    return handler


def test_service(service, caplog):
    asked = []
    caplog.set_level("INFO")
    body = service(good_sam, good_ollama([SHIRT], asked)).json()
    assert body["model_version"] == "garment-extraction-1-hosted"
    assert [(i["category"], i["colors"]) for i in body["items"]] == [("Tops", ["white"])]
    assert "SAM calls for this photo: " in caplog.text
    assert KEY not in caplog.text and "ollama.test" not in caplog.text
    [request] = asked
    assert request["think"] is False and request["options"]["temperature"] == 0 and request["model"] == "muse-glimmer-1.5:latest"
    assert "from 0 to 1000" in request["prompt"] and "pixel" not in request["prompt"]


def test_two_photos_at_once_do_not_wait_or_mix(monkeypatch):
    """Both reach SAM before either gets an answer, and only the light photo has a shirt."""
    monkeypatch.setenv("GARMENT_MODELS", "hosted")
    monkeypatch.setattr(hosted, "read_settings", lambda: SETTINGS)
    both_here = threading.Barrier(2, timeout=10)

    def sam(request):
        prompts = json.loads(request.content)["prompts"]
        if prompts[0]["text"] == "person":
            both_here.wait()
        if dark(sent_image(request)).all():
            return httpx.Response(200, json={"prompt_results": [{"predictions": []} for _ in prompts]})
        return good_sam(request)

    def send(color):
        data = io.BytesIO()
        Image.new("RGB", SIZE, color).save(data, format="JPEG")
        return client.post("/api/garment-extraction", files={"file": ("photo.jpg", data.getvalue(), "image/jpeg")}).json()

    with TestClient(server.app) as client, ThreadPoolExecutor() as pool:
        models = server.app.state.models
        models.sam_client = httpx.Client(transport=httpx.MockTransport(sam))
        models.ollama.client = httpx.Client(transport=httpx.MockTransport(good_ollama([SHIRT])))
        light, black = pool.map(send, ["white", "black"])
        assert models.segmenters == {}
    assert [len(light["items"]), len(black["items"])] == [1, 0]
    # Each answer reports only its own calls.
    assert [sum(c["name"] == "find_person" for c in answer["calls"]) for answer in (light, black)] == [1, 1]


def pictures(call):
    return [np.asarray(Image.open(io.BytesIO(base64.b64decode(p))).convert("RGB")).astype(int) for p in call["pictures"]]


def test_every_model_call_is_reported(service):
    asked = []
    calls = service(good_sam, good_ollama([SHIRT], asked)).json()["calls"]
    assert [(c["name"], c["prompt"]) for c in calls[:3]] == [
        ("find_person", "person"), ("list_garments", asked[0]["prompt"]), ("find_garment", "white t-shirt")]
    person, listed, shirt = calls[:3]
    assert person["area"] == [0, 0, *SIZE] and json.loads(person["answer"]) == {"found": 0, "scores": []} and person["pictures"] == []
    assert listed["model"] == "muse-glimmer-1.5:latest" and listed["area"] is None
    assert json.loads(listed["answer"])["items"][0]["sam_prompt"] == "white t-shirt"
    assert shirt["model"] == "sam-3" and json.loads(shirt["answer"]) == {"found": 1, "scores": [0.9]}
    left, top, right, bottom = shirt["area"]
    [pixels] = pictures(shirt)
    assert pixels.shape[:2] == (bottom - top, right - left)
    middle, corner = pixels[pixels.shape[0] // 2, pixels.shape[1] // 2], pixels[3, 3]
    assert middle[2] - middle[0] > 80 and abs(corner[2] - corner[0]) < 40  # What SAM found is blue.
    assert all(c["error"] is None and c["seconds"] >= 0 for c in calls)
    assert [c["after"] for c in calls] == sorted(c["after"] for c in calls)


def test_boxes_are_scaled_to_the_photo():
    reader = hosted.OllamaReader(httpx.Client(transport=httpx.MockTransport(good_ollama([SHIRT]))), "https://ollama.test", "m")
    from garment_extraction.qwen import read_photo

    _, inventory, _, _ = read_photo(Image.new("RGB", (3000, 4000)), False, reader)
    assert inventory["items"][0]["boxes"] == [[900, 600, 2100, 1800]]


@pytest.mark.parametrize("name, kept", [("smartphone", False), ("pink smartphone", False), ("black iPhone", False), ("cell phone", False),
                                        ("phone case", False), ("camera", False), ("camera bag", True), ("phone bag", True), ("headphones", True)])
def test_phone_is_not_an_accessory(name, kept):
    phone = dict(SHIRT, category="accessories", sub_category="Other", sam_prompt=name)
    reader = hosted.OllamaReader(httpx.Client(transport=httpx.MockTransport(good_ollama([SHIRT, phone]))), "https://ollama.test", "m")
    items = json.loads(reader.infer(Image.new("RGB", SIZE), "outfit")[0])["items"]
    assert [i["sam_prompt"] for i in items] == ["white t-shirt"] + [name] * kept


def general_sam(asked, found=None):
    """Finds nothing, except one general name on the given try, counted from 1. Notes the names of every call."""
    def handler(request):
        names = [prompt["text"] for prompt in json.loads(request.content)["prompts"]]
        asked.append(names)
        image = sent_image(request)
        mask = np.zeros(image.size[::-1], bool)
        mask[image.height // 4 : image.height * 3 // 4, image.width // 4 : image.width * 3 // 4] = True
        number = sum(len(names) > 1 for names in asked)
        results = [dict(prompt_index=i, predictions=[dict(confidence=0.9, masks=rle(mask))] if (name, number) == found else [])
                   for i, name in enumerate(names)]
        # The order of the answers must not matter.
        return httpx.Response(200, json={"prompt_results": results[::-1]})

    return handler


def test_photo_without_a_garment(service):
    """The vision model saw none either, so one call with every general name is enough."""
    asked = []
    response = service(general_sam(asked), good_ollama([]))
    assert response.status_code == 200 and response.json()["items"] == []
    assert asked == [["person"], list(RESCUE_PROMPTS)]
    last = response.json()["calls"][-1]
    assert last["name"] == "find_any_garment" and last["prompt"] == "\n".join(RESCUE_PROMPTS)
    assert json.loads(last["answer"]) == {"found": 0, "scores": {name: [] for name in RESCUE_PROMPTS}} and last["pictures"] == []


def test_listed_garment_that_sam_cannot_find(service):
    """There is something to find, so the general names are tried in all four directions."""
    asked = []
    response = service(general_sam(asked), good_ollama([SHIRT]))
    assert response.json()["items"] == []
    assert [names for names in asked if len(names) > 1] == [list(RESCUE_PROMPTS)] * 4
    assert [c["turns"] for c in response.json()["calls"] if c["name"] == "find_any_garment"] == [0, 2, 1, 3]


@pytest.mark.parametrize("listed, found", [([], ("dress", 1)), ([SHIRT], ("dress", 1)), ([SHIRT], ("bag", 2))])
def test_general_name_finds_the_garment(service, listed, found):
    asked = []
    body = service(general_sam(asked, found), good_ollama(listed)).json()
    assert [i["category"] for i in body["items"]] == [{"dress": "Dresses & Jumpsuits", "bag": "Bags"}[found[0]]]
    assert sum(len(names) > 1 for names in asked) == found[1]
    [call] = [c for c in body["calls"] if c["name"] == "find_any_garment" and c["pictures"]]
    assert json.loads(call["answer"]) == {"found": 1, "scores": {name: [0.9] * (name == found[0]) for name in RESCUE_PROMPTS}}


def outfit_sam(asked, areas):
    """Marks each name at its own place in the photo, given as shares of its width and height."""
    def handler(request):
        names = [prompt["text"] for prompt in json.loads(request.content)["prompts"]]
        image = sent_image(request)
        asked.append((names, image.size))
        results = []
        for i, name in enumerate(names):
            mask = np.zeros(image.size[::-1], bool)
            # Only the first look has the scale of the whole photo, so a closer one finds nothing.
            if name in areas and image.width > 0.5 * SIZE[0]:
                left, top, right, bottom = (int(share * side) for share, side in zip(areas[name], image.size * 2))
                mask[top:bottom, left:right] = True
            results.append(dict(prompt_index=i, predictions=[dict(confidence=0.9, masks=rle(mask))] if mask.any() else []))
        return httpx.Response(200, json={"prompt_results": results})

    return handler


@pytest.mark.parametrize("sunglasses, top_is, category", [(False, "top", "Tops"), (False, "dress", "Dresses & Jumpsuits"), (True, "top", "Tops")])
def test_the_list_of_an_outfit_answers_the_other_questions_too(service, sunglasses, top_is, category):
    asked, questions = [], []
    areas = {"person": (0.2, 0.05, 0.8, 0.95), "white t-shirt": (0.3, 0.2, 0.7, 0.8)}
    body = service(outfit_sam(asked, areas), good_ollama([SHIRT], questions, sunglasses, top_is)).json()
    assert len(questions) == 1
    assert [i["category"] for i in body["items"]] == [category]
    assert (["sunglasses"] in [names for names, _ in asked]) == sunglasses


def test_a_bag_missing_from_a_photo_of_accessories_is_asked_for(service):
    hat = dict(SHIRT, category="accessories", sub_category="Hat", sam_prompt="straw hat")
    areas = {"person": (0.2, 0.05, 0.8, 0.95), "straw hat": (0.3, 0.1, 0.7, 0.3)}
    body = service(outfit_sam([], areas), good_ollama([hat])).json()
    assert [c["name"] for c in body["calls"] if c["model"] != "sam-3"] == ["list_garments", "check_accessories"]


def test_all_garments_of_an_outfit_are_asked_for_in_one_call(service):
    asked = []
    areas = {"person": (0.2, 0.05, 0.8, 0.95), "white t-shirt": (0.3, 0.1, 0.7, 0.45), "blue jeans": (0.3, 0.5, 0.7, 0.9)}
    jeans = dict(SHIRT, category="bottoms", sub_category="Jeans", colors=["blue"], sam_prompt="blue jeans", boxes=[[300, 500, 700, 900]])
    shoes = dict(SHIRT, category="shoes", sub_category="Flip Flops", colors=[], sam_prompt="flip flops", boxes=[[300, 900, 700, 950]])
    body = service(outfit_sam(asked, areas), good_ollama([SHIRT, jeans, shoes])).json()
    assert [i["category"] for i in body["items"]] == ["Tops", "Bottoms"]
    names = ["white t-shirt", "blue jeans", "flip flops"]
    assert [n for n, _ in asked[:2]] == [["person"], names]
    assert not any(set(n) & {"white t-shirt", "blue jeans"} and size == asked[1][1] for n, size in asked[2:])
    [call] = [c for c in body["calls"] if c["name"] == "find_listed_garments"]
    assert call["prompt"].split("\n") == names
    assert json.loads(call["answer"]) == {"found": 2, "scores": {"white t-shirt": [0.9], "blue jeans": [0.9], "flip flops": []}}
    # Each picture marks only its own garment.
    shirt, trousers = (picture[:, :, 2] - picture[:, :, 0] > 60 for picture in pictures(call))
    assert shirt.any() and trousers.any() and not (shirt & trousers).any()


EARRING = dict(SHIRT, category="accessories", sub_category="Jewelry", colors=["silver"], sam_prompt="silver earring", boxes=[[450, 80, 470, 110]])


def test_accessories_are_left_out_of_an_outfit(service):
    asked = []
    areas = {"person": (0.2, 0.05, 0.8, 0.95), "white t-shirt": (0.3, 0.1, 0.7, 0.45), "silver earring": (0.45, 0.08, 0.47, 0.11)}
    belt = dict(EARRING, sub_category="Belt", sam_prompt="black belt")
    bag = dict(EARRING, category="bags", sub_category="Handbag / Shoulder Bag", sam_prompt="black crossbody bag strap", visible="only_a_detail")
    questions = []
    body = service(outfit_sam(asked, areas), good_ollama([SHIRT, EARRING, belt, bag], questions)).json()
    assert "visible" in questions[0]["format"]["properties"]["items"]["items"]["required"]
    assert [i["category"] for i in body["items"]] == ["Tops"]
    left_out = [x["name"] for x in body["left_out"]]
    assert left_out == ["black crossbody bag strap", "silver earring", "black belt"]
    assert not any(set(left_out) & set(names) for names, _ in asked)  # No call is spent on them.


@pytest.mark.parametrize("worn", [True, False])
def test_jewelry_that_the_photo_is_about_stays(service, worn):
    areas = {"silver earring": (0.4, 0.4, 0.6, 0.6)} | ({"person": (0.2, 0.05, 0.8, 0.95)} if worn else {})
    body = service(outfit_sam([], areas), good_ollama([dict(EARRING, boxes=[[200, 200, 800, 800]])])).json()
    assert [i["category"] for i in body["items"]] == ["Accessories"] and body["left_out"] == []


def test_more_names_than_one_call_takes():
    asked = []
    names = [f"garment {i}" for i in range(20)]
    segment = segmenter(Image.new("RGB", SIZE), general_sam(asked))
    segment.ask_together(names, (0, 0, *SIZE))
    assert asked == [names[:16], names[16:]]
    assert [segment(name, (0, 0, *SIZE)) for name in names] == [[]] * 20 and segment.calls == 2


def test_missing_answer_for_one_of_the_names():
    segment = segmenter(Image.new("RGB", SIZE), lambda request: sam_answer())
    with pytest.raises(ModelError):
        segment.ask_together(["skirt", "pants"], (0, 0, *SIZE))


@pytest.mark.parametrize("bad", BAD_ANSWERS)
@pytest.mark.parametrize("server_name", ["sam", "ollama"])
def test_failed_call_is_not_an_empty_photo(service, caplog, bad, server_name):
    response = service(bad, good_ollama([SHIRT])) if server_name == "sam" else service(good_sam, bad)
    assert response.status_code == 502
    body = response.json()
    assert "items" not in body
    # The report ends with the call that failed.
    assert [bool(c["error"]) for c in body["calls"]] == [False] * (len(body["calls"]) - 1) + [True]
    assert body["calls"][-1]["error"] == body["detail"]
    assert KEY not in response.text + caplog.text


def test_missing_settings(monkeypatch):
    with pytest.raises(RuntimeError, match="ROBOFLOW_API_KEY and OLLAMA_URL"):
        hosted.HostedModels({})
    monkeypatch.setenv("GARMENT_MODELS", "cloud")
    with pytest.raises(ValueError, match="local or hosted"):
        server.load_models()


def test_settings_come_from_the_env_file(monkeypatch, tmp_path):
    for name in hosted.SETTINGS:
        monkeypatch.delenv(name, raising=False)
    (tmp_path / ".env").write_text("ROBOFLOW_API_KEY=from-file\nOLLAMA_URL=\nPOSTGRES_PASSWORD=other\n")
    monkeypatch.setattr(hosted, "ENV_FILE", tmp_path / ".env")
    monkeypatch.setenv("OLLAMA_MODEL", "from-environment")
    assert hosted.read_settings() == {"ROBOFLOW_API_KEY": "from-file", "OLLAMA_MODEL": "from-environment"}


def test_starts_without_torch():
    code = """
import sys
for name in ("torch", "torchvision", "transformers", "accelerate"):
    sys.modules[name] = None  # Importing it now fails.
from fastapi.testclient import TestClient
from garment_extraction import server
with TestClient(server.app) as client:
    assert client.get("/api/health").json() == {"status": "ok"}
"""
    env = {**os.environ, **SETTINGS, "GARMENT_MODELS": "hosted"}
    done = subprocess.run([sys.executable, "-c", code], cwd=Path(__file__).parents[2], env=env, capture_output=True, text=True)
    assert done.returncode == 0, done.stderr
