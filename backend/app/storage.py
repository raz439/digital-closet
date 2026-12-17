"""Private image files on disk. The database stores only paths relative to
settings.MEDIA_ROOT; files are never in a public folder."""

import io
import os
import uuid
import warnings
from pathlib import Path

from PIL import Image, ImageOps

from app.core.config import settings
from app.core.errors import FieldValidationError

# Pillow format -> saved file extension. HEIC waits for a tested decoder.
ALLOWED_FORMATS = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}


class UploadTooLargeError(Exception):
    """The upload is over settings.MAX_UPLOAD_BYTES."""


def media_path(relative_path: str) -> Path:
    return settings.MEDIA_ROOT / relative_path


def clean_photo(data: bytes) -> tuple[bytes, str]:
    """Check that data is a real image, turn it upright and drop hidden data
    such as GPS. Returns the re-encoded image and its file extension."""
    if len(data) > settings.MAX_UPLOAD_BYTES:
        raise UploadTooLargeError
    invalid = FieldValidationError(
        {"file": "The file is not a JPEG, PNG or WebP image"}
    )
    try:
        with warnings.catch_warnings():
            # Pillow warns, then fails, on decompression bombs; treat both as invalid.
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data)) as probe:
                image_format = probe.format or ""
                width, height = probe.size
                probe.verify()
            if image_format not in ALLOWED_FORMATS:
                raise invalid
            if width * height > settings.MAX_UPLOAD_PIXELS:
                megapixels = settings.MAX_UPLOAD_PIXELS // 1_000_000
                raise FieldValidationError(
                    {"file": f"The image is larger than {megapixels} megapixels"}
                )
            with Image.open(io.BytesIO(data)) as image:
                upright = ImageOps.exif_transpose(image)
                if upright.mode not in ("RGB", "RGBA", "L", "LA"):
                    # Palette and other modes keep extra state; use plain pixels.
                    upright = upright.convert("RGBA")
                # Copy only the pixels, so no EXIF, GPS or other metadata survives.
                clean = Image.new(upright.mode, upright.size)
                clean.paste(upright)
    except FieldValidationError:
        raise
    except (
        OSError,
        ValueError,
        SyntaxError,
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
    ):
        raise invalid

    if image_format == "JPEG" and clean.mode not in ("RGB", "L"):
        clean = clean.convert("RGB")
    output = io.BytesIO()
    clean.save(output, format=image_format, quality=95)
    return output.getvalue(), ALLOWED_FORMATS[image_format]


def save_file(folder: str, data: bytes, extension: str) -> str:
    """Write data under a random name and return its path relative to MEDIA_ROOT."""
    relative_path = f"{folder}/{uuid.uuid4().hex}.{extension}"
    target = media_path(relative_path)
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_suffix(target.suffix + ".tmp")
    temporary.write_bytes(data)
    os.replace(temporary, target)
    return relative_path


def delete_file(relative_path: str) -> None:
    media_path(relative_path).unlink(missing_ok=True)
