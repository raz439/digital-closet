"""Add a preview to every clothing item that has an image but no preview yet,
such as items saved before previews existed. Safe to run more than once:

    docker compose exec backend python -m app.backfill_previews
"""

import logging

from sqlmodel import Session, select

from app.core.db import engine
from app.models import ClothingItem
from app.storage import delete_file, preview_source, save_preview

logger = logging.getLogger(__name__)


def backfill_previews(session: Session) -> int:
    """Return how many previews were added."""
    added = 0
    for item in session.exec(select(ClothingItem)).all():
        source = preview_source(item.image_paths)
        if source is None or isinstance(item.image_paths.get("preview"), str):
            continue
        preview = save_preview(source)
        if preview is None:
            logger.warning("item %s: its image could not be read", item.id)
            continue
        item.image_paths = item.image_paths | {"preview": preview}
        session.add(item)
        try:
            session.commit()
        except Exception:
            session.rollback()
            delete_file(preview)
            raise
        added += 1
    return added


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    with Session(engine) as session:
        logger.info("added %s previews", backfill_previews(session))


if __name__ == "__main__":
    main()
