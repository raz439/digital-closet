"""Signed links to private image files. A plain <img> tag cannot send the login
token, so the backend checks the owner first and then hands out a link that
works without it for one to two hours.

Links expire at a fixed hour boundary, so an image keeps the same link for the
whole hour and the browser can cache it."""

import base64
import hashlib
import hmac
import time
from urllib.parse import quote

from app.core.config import settings

HOUR = 3600


def _key() -> bytes:
    # A separate key, so a media signature can never be mistaken for a login token.
    return hashlib.sha256(b"media-links:" + settings.SECRET_KEY.encode()).digest()


def _signature(relative_path: str, expires: int) -> str:
    message = f"{relative_path}\n{expires}".encode()
    digest = hmac.new(_key(), message, hashlib.sha256).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode()


def signed_url(relative_path: str, now: float | None = None) -> str:
    """A link to the file at relative_path under MEDIA_ROOT."""
    current = int(time.time() if now is None else now)
    expires = (current // HOUR + 2) * HOUR
    return (
        f"{settings.API_V1_STR}/media/{quote(relative_path)}"
        f"?expires={expires}&sig={_signature(relative_path, expires)}"
    )


def is_valid(relative_path: str, expires: int, sig: str) -> bool:
    if expires < time.time():
        return False
    return hmac.compare_digest(sig, _signature(relative_path, expires))
