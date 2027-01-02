from app.stages import run
from app.stages.contract import DraftResult, Garment


def draft_of(garment: Garment) -> DraftResult:
    """The draft of one garment, from both stages that come after segmentation."""
    return run.garment_draft(garment, run.catalog_image(0, garment))
