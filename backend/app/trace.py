"""Records what each step of the photo pipeline did, for the admin panel: the model,
the prompt, the pictures in and out, the time, the cost and the error.

A stage wraps its work in step(). The worker decides where the steps are saved, with
recording(); without it, such as in the item suggestions route, nothing is saved.
"""

import logging
import time
from collections.abc import Callable, Generator, Sequence
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
from datetime import datetime

from PIL import Image

from app.models import get_datetime_utc

logger = logging.getLogger(__name__)

MAX_ERROR = 1000


@dataclass
class Step:
    name: str
    # None when our own code did the work, such as blurring the photo.
    model: str | None = None
    prompt: str | None = None
    inputs: Sequence[Image.Image] = ()
    outputs: Sequence[Image.Image] = ()
    answer: str | None = None
    cost_usd: float | None = None
    error: str | None = None
    # Which garment of the photo, from 0. None for steps on the whole photo.
    garment: int | None = None
    started_at: datetime = field(default_factory=get_datetime_utc)
    seconds: float = 0


_save: ContextVar[Callable[[Step], None] | None] = ContextVar("save", default=None)
_garment: ContextVar[int | None] = ContextVar("garment", default=None)


@contextmanager
def recording(save: Callable[[Step], None]) -> Generator[None]:
    """Give every step to save as soon as it ends, so a crash loses only one."""
    token = _save.set(save)
    try:
        yield
    finally:
        _save.reset(token)


@contextmanager
def garment(number: int) -> Generator[None]:
    """The steps inside belong to this garment."""
    token = _garment.set(number)
    try:
        yield
    finally:
        _garment.reset(token)


@contextmanager
def step(
    name: str,
    *,
    model: str | None = None,
    prompt: str | None = None,
    inputs: Sequence[Image.Image] = (),
) -> Generator[Step]:
    """Time the work inside. The caller fills in the rest, and an exception is
    recorded and raised again."""
    current = Step(name, model, prompt, inputs, garment=_garment.get())
    started = time.monotonic()
    try:
        yield current
    except Exception as error:
        current.error = f"{type(error).__name__}: {error}"[:MAX_ERROR]
        raise
    finally:
        current.seconds = time.monotonic() - started
        save = _save.get()
        if save is not None:
            try:
                save(current)
            except Exception:
                # A photo must never fail because its record could not be saved.
                logger.exception("the step %s could not be recorded", name)
