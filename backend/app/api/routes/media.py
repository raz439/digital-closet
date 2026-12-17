"""Serves private image files through signed links; no login token needed."""

import time
from pathlib import PurePosixPath
from typing import Any

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from app.core.media_links import is_valid
from app.storage import media_path

router = APIRouter(prefix="/media", tags=["media"])


@router.get("/{relative_path:path}", response_class=FileResponse)
def read_media(relative_path: str, expires: int, sig: str) -> Any:
    # A valid signature already pins the path; ".." is refused as a second guard.
    if ".." in PurePosixPath(relative_path).parts or not is_valid(
        relative_path, expires, sig
    ):
        raise HTTPException(status_code=403, detail="This link is invalid or expired")
    path = media_path(relative_path)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Image not found")
    max_age = max(0, expires - int(time.time()))
    return FileResponse(path, headers={"Cache-Control": f"private, max-age={max_age}"})
