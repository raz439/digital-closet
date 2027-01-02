"""The hosted mode: SAM 3 on Roboflow and a vision model on an Ollama server, so no GPU, weights or torch."""

import base64
import io
import json
import logging
import os
import re
from contextlib import nullcontext
from pathlib import Path
from time import perf_counter

import httpx
import numpy as np
from dotenv import dotenv_values
from PIL import Image

from .errors import ModelError
from .qwen import (
    accessory_question, colors, garment_types, instruction, list_questions, outfit_instruction, taxonomy, type_question, visible_values,
)
from .report import marked, model_call
from .settings import confidence

ENV_FILE = Path(__file__).resolve().parents[2] / ".env"
SETTINGS = ("ROBOFLOW_API_KEY", "OLLAMA_URL", "OLLAMA_MODEL", "OLLAMA_VERIFY_TLS")
SAM_URL = "https://serverless.roboflow.com/sam3/concept_segment"
SAM_TIMEOUT_SECONDS = 60
# SAM 3 works on 1008 px and draws even smaller masks, so a larger upload is only slower.
SAM_MAX_SIDE = 1536
SAM_MAX_NAMES = 16  # Roboflow refuses a call with more.
OLLAMA_TIMEOUT_SECONDS = 120  # The faculty server is shared, and the model may have to load first.
# The server spends most of its time reading the photo: 37 seconds at 1024, 14 at 768.
OLLAMA_MAX_SIDE = 768
# Models disagree on pixels, so the hosted one is asked for a fixed scale. validate_qwen turns it into pixels.
BOX_SCALE = 1000

logger = logging.getLogger("garment_extraction")


def read_settings() -> dict:
    """From the environment, or else from the .env file in the repository root."""
    values = {**dotenv_values(ENV_FILE), **os.environ}
    return {name: values[name] for name in SETTINGS if values.get(name)}


def jpeg_base64(image: Image.Image, max_side: int) -> tuple[str, tuple[int, int]]:
    small = image.convert("RGB")
    small.thumbnail((max_side, max_side))
    output = io.BytesIO()
    small.save(output, format="JPEG", quality=95)
    return base64.b64encode(output.getvalue()).decode(), small.size


def post(client: httpx.Client, name: str, url: str, body: dict, headers: dict | None = None) -> dict:
    """The JSON answer. Any failure is a ModelError, whose text has no key and no address."""
    try:
        response = client.post(url, json=body, headers=headers)
    except httpx.TimeoutException as error:
        raise ModelError(f"{name} did not answer in time") from error
    except (httpx.HTTPError, httpx.InvalidURL) as error:
        raise ModelError(f"{name} could not be reached ({type(error).__name__})") from error
    if not response.is_success:
        raise ModelError(f"{name} answered with status {response.status_code}")
    try:
        answer = response.json()
    except ValueError as error:
        raise ModelError(f"{name} did not answer with JSON") from error
    if not isinstance(answer, dict):
        raise ModelError(f"{name} answered in an unexpected format")
    return answer


def rle_counts(text: str) -> list[int]:
    """COCO's compressed run lengths: 5 bits a character, and from the fourth run on, the change from two runs before."""
    counts, position = [], 0
    while position < len(text):
        value = shift = 0
        more = True
        while more:
            char = ord(text[position]) - 48
            value |= (char & 0x1F) << shift
            more = bool(char & 0x20)
            position += 1
            shift += 5
            if not more and char & 0x10:
                value -= 1 << shift
        counts.append(value + counts[-2] if len(counts) > 2 else value)
    return counts


def decode_rle(rle: dict, size: tuple[int, int]) -> np.ndarray:
    """A boolean mask of the image that was sent. size is its (width, height)."""
    try:
        height, width = rle["size"]
        counts = rle["counts"]
        counts = rle_counts(counts) if isinstance(counts, str) else [int(c) for c in counts]
    except (KeyError, TypeError, ValueError, IndexError) as error:
        raise ModelError("SAM 3 returned a mask in an unexpected format") from error
    if (width, height) != size or min(counts, default=0) < 0 or sum(counts) != width * height:
        raise ModelError("SAM 3 returned a mask that does not fit the photo")
    # The runs go down the columns and start with the background.
    return np.repeat(np.arange(len(counts)) % 2 == 1, counts).reshape(width, height).T


class RoboflowSegmenter:
    """Stands in for PromptSegmenter. regions keeps the answers of one photo, so that none is paid for twice."""

    def __init__(self, client: httpx.Client, key: str, photo: Image.Image):
        self.client, self.key, self.photo = client, key, photo
        self.regions = {}
        self.calls = 0

    def ask(self, prompts, roi, turns, threshold, call):
        """One call for up to SAM_MAX_NAMES names. The size of the image that was sent, and for each name its
        (score, run-length mask) pairs."""
        crop = self.photo.crop(roi)
        if turns:
            crop = Image.fromarray(np.rot90(np.asarray(crop), turns).copy())
        data, size = jpeg_base64(crop, SAM_MAX_SIDE)
        self.calls += 1
        started = perf_counter()
        answer = post(self.client, "SAM 3 (Roboflow)", SAM_URL, {
            "image": {"type": "base64", "value": data},
            "prompts": [{"type": "text", "text": prompt} for prompt in prompts],
            "format": "rle",
            "output_prob_thresh": threshold,
        }, {"Authorization": f"Bearer {self.key}"})
        logger.info("SAM call %s: %.1f seconds", self.calls, perf_counter() - started)
        try:
            results = sorted(answer["prompt_results"], key=lambda result: result.get("prompt_index", 0))
            if len(results) != len(prompts):
                raise ValueError
            predictions = [[(float(p["confidence"]), p["masks"]) for p in result["predictions"]] for result in results]
        except (AttributeError, KeyError, TypeError, ValueError) as error:
            raise ModelError("SAM 3 (Roboflow) answered in an unexpected format") from error
        found = [[pair for pair in pairs if pair[0] > threshold] for pairs in predictions]
        scores = [[round(score, 3) for score, _ in pairs] for pairs in found]
        call["answer"] = json.dumps({
            "found": sum(map(len, found)),
            "scores": scores[0] if len(prompts) == 1 else dict(zip(prompts, scores)),
        })
        # One picture for each name that was found, in the order of the names.
        call["pictures"] = [marked(crop, [decode_rle(rle, size) for _, rle in pairs]) for pairs in found if pairs]
        return size, predictions

    def ask_together(self, prompts, roi, turns=0, step="find_listed_garments"):
        """Ask for several names in one call and keep the answers, so that asking for each one is free."""
        prompts = [prompt for prompt in prompts if (tuple(roi), turns, prompt, confidence) not in self.regions]
        if len(prompts) < 2:
            return  # Asking for a single name is a call of its own anyway.
        for start in range(0, len(prompts), SAM_MAX_NAMES):
            names = prompts[start : start + SAM_MAX_NAMES]
            with model_call(step, "sam-3", "\n".join(names), roi, turns) as call:
                size, predictions = self.ask(names, roi, turns, confidence, call)
            for name, pairs in zip(names, predictions):
                self.regions[tuple(roi), turns, name, confidence] = size, pairs

    def __call__(self, prompt, roi, turns=0, threshold=None, limit=40):
        threshold = confidence if threshold is None else threshold
        key = (tuple(roi), turns, prompt, threshold)
        if key not in self.regions:
            name = "find_person" if prompt == "person" else "find_garment"
            with model_call(name, "sam-3", prompt, roi, turns) as call:
                size, [predictions] = self.ask([prompt], roi, turns, threshold, call)
            self.regions[key] = size, predictions
        size, predictions = self.regions[key]
        predictions = [p for p in predictions if p[0] > threshold]
        if len(predictions) > limit:
            lowest = sorted((score for score, _ in predictions), reverse=True)[limit - 1]
            predictions = [p for p in predictions if p[0] >= lowest][:limit]
        left, top, right, bottom = roi
        width, height = right - left, bottom - top
        if turns % 2:
            width, height = height, width
        found = []
        for score, rle in predictions:
            mask = decode_rle(rle, size)
            if size != (width, height):
                enlarged = Image.fromarray(mask.astype(np.uint8) * 255).resize((width, height), Image.Resampling.BILINEAR)
                mask = np.asarray(enlarged) > 127
            if not mask.any():
                continue
            full = np.zeros((self.photo.height, self.photo.width), dtype=bool)
            full[top:bottom, left:right] = np.rot90(mask, -turns)
            found.append((score, full))
        return found


def one_of(values) -> dict:
    return {"type": "string", "enum": list(values)}


def answer_object(**properties) -> dict:
    return {"type": "object", "properties": properties, "required": list(properties)}


BOX = {"type": "array", "items": {"type": "integer"}, "minItems": 4, "maxItems": 4}
ITEM = dict(
    category=one_of(taxonomy),
    sub_category=one_of(dict.fromkeys(name for names in taxonomy.values() for name in names)),
    colors={"type": "array", "items": one_of(colors), "maxItems": 3},
    description_en={"type": "string"},
    sam_prompt={"type": "string"},
    boxes={"type": "array", "items": BOX, "maxItems": 6},
)


def inventory_format(item, **more) -> dict:
    return answer_object(
        image_type=one_of(("single", "hanger", "outfit")),
        items={"type": "array", "maxItems": 20, "items": answer_object(**item)},
        subject_box={"anyOf": [BOX, {"type": "null"}]},
        **more,
    )


INVENTORY_FORMAT = inventory_format(ITEM)
OUTFIT_FORMAT = inventory_format(
    dict(ITEM, visible=one_of(visible_values)),
    sunglasses={"type": "boolean"},
    upper_garment_lower_edge={"type": "string"},
    upper_garment_type=one_of(garment_types),
)
PRESENT = answer_object(present={"type": "boolean"}, location={"type": "string"})
ACCESSORY_FORMAT = answer_object(bag=PRESENT, sunglasses=PRESENT)
TYPE_FORMAT = answer_object(lower_edge={"type": "string"}, type=one_of(garment_types))

SCALE_TEXT = f"on a scale from 0 to {BOX_SCALE}: x from the left edge to the right edge of the image, y from the top edge to the bottom edge"
HOSTED_INSTRUCTION = instruction.replace(
    "in the same absolute pixel coordinate format", "in the same 0 to 1000 coordinate format"
).replace(
    "in absolute pixels of the resized model input, with origin at the top left. Do not normalize", "whole numbers " + SCALE_TEXT
) + "\nList only things to wear, and bags. A phone, a camera, keys, a cup or any other object in the hand is not an accessory: leave it out.\n"
# The model may list the phone of a mirror photo anyway. "phone bag" and "camera bag" are bags and stay.
NOT_WORN = re.compile(r"\b(smart|cell|mobile )?(phone|iphone|camera)( case)?$", re.IGNORECASE)


def drop_objects(text: str) -> str:
    """The same answer without the phone or camera that the photo was taken with."""
    inventory = json.loads(text)
    inventory["items"] = [
        item for item in inventory["items"]
        if not (isinstance(item, dict) and NOT_WORN.search(str(item.get("sam_prompt", "")).strip()))
    ]
    return json.dumps(inventory)


class OllamaReader:
    def __init__(self, client: httpx.Client, url: str, model: str):
        self.client, self.url, self.model = client, url.rstrip("/") + "/api/generate", model

    def ask(self, name, photo, prompt, answer_format) -> str:
        with model_call(name, self.model, prompt) as call:
            return self.send(photo, prompt, answer_format, call)

    def send(self, photo, prompt, answer_format, call) -> str:
        started = perf_counter()
        answer = post(self.client, "The Ollama server", self.url, {
            "model": self.model,
            "prompt": prompt,
            "images": [jpeg_base64(photo, OLLAMA_MAX_SIDE)[0]],
            "format": answer_format,
            "stream": False,
            "think": False,
            "options": {"temperature": 0, "seed": 13},
        })
        logger.info("Ollama call: %.1f seconds", perf_counter() - started)
        # A cut-off or empty answer must fail here: the parsing in qwen.py may read it as "nothing found".
        try:
            text = answer["response"]
            call["answer"] = str(text)
            fields = json.loads(text)
            if not set(answer_format["required"]) <= set(fields) or not isinstance(fields.get("items", []), list):
                raise ValueError
        except (KeyError, TypeError, ValueError) as error:
            raise ModelError("The Ollama server answered in an unexpected format") from error
        return text

    def infer(self, photo, capture_type):
        extra, answer_format = ("", INVENTORY_FORMAT) if capture_type in ("single", "hanger") else (outfit_instruction + list_questions, OUTFIT_FORMAT)
        text = self.ask("list_garments", photo, HOSTED_INSTRUCTION + extra, answer_format)
        return drop_objects(text), dict(processed_size=(BOX_SCALE, BOX_SCALE))

    def accessories(self, photo):
        return self.ask("check_accessories", photo, accessory_question, ACCESSORY_FORMAT)

    def type(self, photo):
        return self.ask("check_type", photo, type_question, TYPE_FORMAT)


class HostedModels:
    version = "garment-extraction-1-hosted"
    turn = nullcontext()  # The models run elsewhere, so photos don't wait for each other.

    def __init__(self, settings: dict) -> None:
        missing = [name for name in ("ROBOFLOW_API_KEY", "OLLAMA_URL") if not settings.get(name)]
        if missing:
            raise RuntimeError(f"GARMENT_MODELS=hosted needs {' and '.join(missing)} in the environment or in .env")
        # httpx logs every address, and the Ollama server's belongs only in .env.
        logging.getLogger("httpx").setLevel(logging.WARNING)
        self.key = settings["ROBOFLOW_API_KEY"]
        self.sam_client = httpx.Client(timeout=SAM_TIMEOUT_SECONDS)
        # False only for a server inside the university with a self-signed certificate.
        verify = settings.get("OLLAMA_VERIFY_TLS", "true").strip().lower() not in ("false", "0", "no")
        self.ollama = OllamaReader(
            httpx.Client(timeout=OLLAMA_TIMEOUT_SECONDS, verify=verify),
            settings["OLLAMA_URL"],
            settings.get("OLLAMA_MODEL", "muse-glimmer-1.5:latest"),
        )
        self.segmenters = {}  # One for each photo in progress, by id().

    def reader(self) -> OllamaReader:
        return self.ollama

    def segmenter(self, photo) -> RoboflowSegmenter:
        """The same one for the whole photo, with its answers."""
        if id(photo) not in self.segmenters:
            self.segmenters[id(photo)] = RoboflowSegmenter(self.sam_client, self.key, photo)
        return self.segmenters[id(photo)]

    def finish(self, photo) -> None:
        """The photo is done or failed: note its cost and forget it."""
        segmenter = self.segmenters.pop(id(photo), None)
        if segmenter is not None:
            logger.info("SAM calls for this photo: %s", segmenter.calls)
