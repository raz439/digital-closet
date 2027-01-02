import threading
from pathlib import Path

import pytest
from PIL import Image

from app import pipeline
from app.core.config import settings
from app.stages import run
from app.stages.contract import Attributes, CatalogImage, DraftResult, Garment
from app.taxonomy import get_taxonomy, validate_clothing_values
from tests.utils.stages import draft_of


@pytest.fixture
def photo(tmp_path: Path) -> Path:
    path = tmp_path / "photo.jpg"
    Image.new("RGB", (3000, 1500), "black").save(path, format="JPEG")
    return path


def garment(category: str = "tops", color: str = "red") -> Garment:
    return Garment(Image.new("RGBA", (4, 4), color), category, "seg-1")


def draft_with(
    monkeypatch: pytest.MonkeyPatch, attributes: Attributes, category: str = "tops"
) -> DraftResult:
    monkeypatch.setattr(run, "read_attributes", lambda _image, _category: attributes)
    return draft_of(garment(category))


def assert_can_be_approved(draft: DraftResult) -> None:
    values = {k: v for k, v in draft.predicted.items() if k != "name"}
    validate_clothing_values(**values)
    assert draft.predicted["name"].strip()


def test_the_fake_stages_run_end_to_end(
    monkeypatch: pytest.MonkeyPatch, photo: Path
) -> None:
    monkeypatch.setattr(settings, "PIPELINE_ADAPTER", "stages")
    [draft] = pipeline.process_photo(photo)

    assert draft.predicted["name"] == "White T-shirt"
    assert draft.predicted["type"] == "T-Shirt"
    assert draft.warnings == []
    assert draft.model_version == "segmentation=fake-1 catalog=fake-1 attributes=fake-1"
    assert draft.image is not None and draft.image.size == (1024, 512)
    assert draft.garment is not None and draft.garment.image.size == (1024, 512)
    assert_can_be_approved(draft)


@pytest.mark.parametrize("category", get_taxonomy().categories)
def test_the_fake_attributes_fit_every_category(category: str) -> None:
    draft = draft_of(garment(category))
    assert draft.predicted["category"] == category
    assert draft.warnings == []
    assert_can_be_approved(draft)


def test_each_garment_goes_through_the_stages_in_order(
    monkeypatch: pytest.MonkeyPatch, photo: Path
) -> None:
    catalog = {"tops": Image.new("RGB", (5, 5)), "shoes": Image.new("RGB", (6, 6))}
    seen: list[tuple[Image.Image, str]] = []

    def attributes(image: Image.Image, category: str) -> Attributes:
        seen.append((image, category))
        return Attributes("attr-1", name=f"My {category}")

    garments = [garment("tops"), garment("shoes")]
    monkeypatch.setattr(run, "find_garments", lambda _path: garments)
    monkeypatch.setattr(
        run, "make_catalog_image", lambda g: CatalogImage(catalog[g.category], "cat-1")
    )
    monkeypatch.setattr(run, "read_attributes", attributes)
    drafts = run.staged_process_photo(photo)

    # The attributes stage gets the catalog image, not the cut-out.
    assert [(id(image), c) for image, c in seen] == [
        (id(catalog["tops"]), "tops"),
        (id(catalog["shoes"]), "shoes"),
    ]
    assert [d.predicted["name"] for d in drafts] == ["My tops", "My shoes"]
    assert [d.image for d in drafts] == [catalog["tops"], catalog["shoes"]]
    # The draft keeps the cut-out next to the catalog image.
    assert [d.garment for d in drafts] == garments


def test_the_catalog_images_are_made_at_the_same_time(
    monkeypatch: pytest.MonkeyPatch, photo: Path
) -> None:
    together = threading.Barrier(3, timeout=10)  # Opens when three are in progress.

    def catalog(garment: Garment) -> CatalogImage:
        together.wait()
        if garment.category == "shoes":
            raise TimeoutError("busy")
        return CatalogImage(garment.image, "cat-1")

    garments = [garment("tops"), garment("shoes"), garment("bottoms")]
    monkeypatch.setattr(run, "find_garments", lambda _path: garments)
    monkeypatch.setattr(run, "make_catalog_image", catalog)
    drafts = run.staged_process_photo(photo)

    assert [d.garment for d in drafts] == garments
    # One failed image does not touch the other garments.
    assert [d.warnings for d in drafts] == [[], [run.CATALOG_WARNING], []]


def test_a_photo_without_garments_gives_no_drafts(
    monkeypatch: pytest.MonkeyPatch, photo: Path
) -> None:
    monkeypatch.setattr(run, "find_garments", lambda _path: [])
    assert run.staged_process_photo(photo) == []


def test_only_a_segmentation_failure_fails_the_photo(
    monkeypatch: pytest.MonkeyPatch, photo: Path
) -> None:
    def fail(*_args: object) -> None:
        raise TimeoutError("busy")

    monkeypatch.setattr(run, "make_catalog_image", fail)
    monkeypatch.setattr(run, "read_attributes", fail)
    cutout = garment("shoes")
    draft = draft_of(cutout)
    assert draft.image is cutout.image
    assert draft.garment is cutout
    assert draft.predicted["category"] == "shoes"
    assert draft.predicted["name"] == "Shoes"
    assert draft.predicted["type"] is None
    assert draft.warnings == [run.CATALOG_WARNING, run.ATTRIBUTES_WARNING]
    assert draft.model_version == "segmentation=seg-1 catalog=failed attributes=failed"
    assert_can_be_approved(draft)

    monkeypatch.setattr(run, "find_garments", fail)
    with pytest.raises(TimeoutError):
        run.staged_process_photo(photo)


def test_values_outside_the_taxonomy_are_dropped_and_the_rest_kept(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    draft = draft_with(
        monkeypatch,
        Attributes(
            "attr-1",
            name="  ",
            type="T-Shirt",
            colors=["blue", "teal", "blue"],
            styles=["fancy"],
            seasons=["summer"],
            details={"pattern": "solid", "fit": "huge", "rise": "low rise"},
        ),
    )
    assert draft.predicted == {
        "name": "Tops",
        "category": "tops",
        "type": "T-Shirt",
        "colors": ["blue"],
        "styles": [],
        "seasons": ["summer"],
        "details": {"pattern": "solid"},
    }
    assert draft.warnings == [run.DROPPED_WARNING]
    assert_can_be_approved(draft)


def test_details_without_a_known_type_are_dropped(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    attributes = Attributes("attr-1", type="Jeans", details={"pattern": "solid"})
    draft = draft_with(monkeypatch, attributes)
    assert (draft.predicted["type"], draft.predicted["details"]) == (None, {})
    assert draft.warnings == [run.DROPPED_WARNING]
    assert_can_be_approved(draft)


def test_a_corrected_category_wins_and_asks_the_user_to_check(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    attributes = Attributes("attr-1", category="bottoms", type="Jeans")
    draft = draft_with(monkeypatch, attributes)
    assert draft.predicted["category"] == "bottoms"
    assert draft.predicted["type"] == "Jeans"
    assert draft.warnings == [run.CATEGORY_WARNING]
    assert_can_be_approved(draft)

    agreed = Attributes("attr-1", name="x" * 300, category="tops")
    draft = draft_with(monkeypatch, agreed)
    assert draft.warnings == []
    assert len(draft.predicted["name"]) == 255


def test_an_unknown_category_is_refused_where_it_is_made() -> None:
    with pytest.raises(ValueError, match="hats"):
        garment("hats")
    with pytest.raises(ValueError, match="Tops"):
        Attributes("attr-1", category="Tops")


def test_the_box_must_have_the_size_of_the_cut_out() -> None:
    photo, cutout = Image.new("RGB", (20, 10)), Image.new("RGBA", (4, 3))
    placed = Garment(cutout, "tops", "seg-1", original=photo, box=(5, 2, 9, 5))
    assert placed.box == (5, 2, 9, 5)
    with pytest.raises(ValueError, match="does not fit"):
        Garment(cutout, "tops", "seg-1", original=photo, box=(5, 2, 13, 8))


def test_a_garment_only_has_a_type_of_its_category() -> None:
    cutout = Image.new("RGBA", (4, 4))
    assert Garment(cutout, "tops", "seg-1").type is None
    assert Garment(cutout, "tops", "seg-1", type="Tank Top").type == "Tank Top"
    with pytest.raises(ValueError, match="Unknown type 'Jeans' in tops"):
        Garment(cutout, "tops", "seg-1", type="Jeans")
