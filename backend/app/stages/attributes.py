"""Stage 3: read the type, colors, details and name from the catalog photo."""

from PIL import Image

from app.stages.contract import Attributes


def read_attributes(
    image: Image.Image,  # noqa: ARG001 (the fake does not look at it)
    category: str,
) -> Attributes:
    """Fake for now: a white T-shirt for a top, and nothing for the rest."""
    if category != "tops":
        return Attributes(model_version="fake-1")
    return Attributes(
        model_version="fake-1",
        name="White T-shirt",
        type="T-Shirt",
        colors=["white"],
        styles=["casual"],
        seasons=["summer"],
        details={"pattern": "solid", "fit": "regular"},
    )
