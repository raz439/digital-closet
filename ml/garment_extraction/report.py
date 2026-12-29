"""What each call to a hosted model was asked, what came back and how long it took.

The answer of the service carries this list, and the backend shows it to the admins.
"""

import base64
import io
from contextlib import contextmanager
from contextvars import ContextVar
from time import perf_counter

import numpy as np
from PIL import Image

PICTURE_MAX_SIDE = 1024
MARK_COLOR = (37, 99, 235)


class Report:
    """The calls for one photo. Their times count from the moment the photo arrived."""

    def __init__(self):
        self.started = perf_counter()
        self.calls = []


current: ContextVar[Report | None] = ContextVar("report", default=None)


@contextmanager
def model_call(name: str, model: str, prompt: str, area=None, turns: int = 0):
    """Time the call inside and add it to the current report, also when it fails.

    area and turns say which part of the photo the model got: left, top, right, bottom, then quarter turns to
    the left. The caller fills in the answer and the picture.
    """
    started = perf_counter()
    call = dict(name=name, model=model, prompt=prompt, area=area, turns=turns, answer=None, picture=None, error=None)
    try:
        yield call
    except Exception as error:
        call["error"] = str(error)
        raise
    finally:
        report = current.get()
        if report is not None:
            call.update(after=started - report.started, seconds=perf_counter() - started)
            report.calls.append(call)


def marked(image: Image.Image, masks) -> str:
    """The image with everything inside the masks in blue, as a base64 JPEG."""
    small = image.copy()
    small.thumbnail((PICTURE_MAX_SIDE, PICTURE_MAX_SIDE))
    found = Image.fromarray(np.logical_or.reduce(masks).astype(np.uint8) * 255).resize(small.size)
    blue = Image.blend(small, Image.new("RGB", small.size, MARK_COLOR), 0.55)
    output = io.BytesIO()
    Image.composite(blue, small, found).save(output, format="JPEG", quality=85)
    return base64.b64encode(output.getvalue()).decode()
