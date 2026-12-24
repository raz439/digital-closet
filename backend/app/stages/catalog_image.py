"""Stage 2: turn a cut-out garment into a catalog photo."""

from app.stages.contract import CatalogImage, Garment


def make_catalog_image(garment: Garment) -> CatalogImage:
    """Fake for now: the garment's image, unchanged."""
    return CatalogImage(image=garment.image, model_version="fake-1")
