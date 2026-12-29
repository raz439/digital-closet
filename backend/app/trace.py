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
    # False when other steps already say what happened.
    keep: bool = True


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


def record(step: Step) -> None:
    """Save a step that has ended. A photo must never fail because its record could
    not be saved."""
    save = _save.get()
    if save is not None and step.keep:
        try:
            save(step)
        except Exception:
            logger.exception("the step %s could not be recorded", step.name)


@contextmanager
def step(
    name: str,
    *,
    model: str | None = None,
    prompt: str | None = None,
    inputs: Sequence[Image.Image] = (),
) -> Generator[Step]:
    """Time the work inside. The caller fills in the rest, and an exception is
    recorded and raised again. A caller that moves started_at shortens the time."""
    current = Step(name, model, prompt, inputs, garment=_garment.get())
    started, started_at = time.monotonic(), current.started_at
    try:
        yield current
    except Exception as error:
        current.error = f"{type(error).__name__}: {error}"[:MAX_ERROR]
        raise
    finally:
        moved = (current.started_at - started_at).total_seconds()
        current.seconds = max(0, time.monotonic() - started - moved)
        record(current)
