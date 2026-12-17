import copy
import json
from typing import Any

import pytest

from app.taxonomy import (
    ATTRIBUTES,
    TAXONOMY_PATH,
    TaxonomyValidationError,
    get_taxonomy,
    parse_taxonomy,
    validate_clothing_values,
)


def raw_taxonomy() -> dict[str, Any]:
    with TAXONOMY_PATH.open(encoding="utf-8") as file:
        data: dict[str, Any] = json.load(file)
    return data


def errors_for(**values: Any) -> dict[str, str]:
    values.setdefault("category", "tops")
    values.setdefault("type", "T-Shirt")
    with pytest.raises(TaxonomyValidationError) as caught:
        validate_clothing_values(**values)
    return caught.value.fields


def test_shared_file_matches_approved_taxonomy() -> None:
    taxonomy = get_taxonomy()
    assert taxonomy.version == 1
    assert list(taxonomy.categories) == [
        "tops",
        "bottoms",
        "dresses",
        "knitwear",
        "jackets-coats",
        "shoes",
        "bags",
        "accessories",
    ]
    assert sum(len(c.types) for c in taxonomy.categories.values()) == 48
    assert len(taxonomy.colors) == 15
    assert len(taxonomy.styles) == 15
    assert taxonomy.seasons == ("spring", "summer", "fall", "winter", "all year")
    for category in taxonomy.categories.values():
        assert list(category.types)[-1] == "Other"


def test_every_allowed_value_is_accepted() -> None:
    taxonomy = get_taxonomy()
    for category in taxonomy.categories.values():
        for clothing_type in category.types.values():
            for attribute, values in clothing_type.attributes.items():
                for value in values:
                    validate_clothing_values(
                        category=category.id,
                        type=clothing_type.name,
                        details={attribute: value},
                    )
    validate_clothing_values(
        category="tops",
        type="T-Shirt",
        colors=list(taxonomy.colors),
        styles=list(taxonomy.styles),
        seasons=list(taxonomy.seasons),
    )


@pytest.mark.parametrize(
    ("category", "clothing_type", "details"),
    [
        (
            "tops",
            "Button-Up Shirt",
            {"pattern": "stripes", "fit": "oversized", "sleeve_length": "long sleeve"},
        ),
        (
            "bottoms",
            "Jeans",
            {"fit": "wide leg", "item_length": "short", "rise": "high rise"},
        ),
        ("bottoms", "Skirt", {"item_length": "midi", "pattern": "sequins / glitter"}),
        ("dresses", "Jumpsuit", {"fit": "tailored", "item_length": "ankle length"}),
        ("knitwear", "Other", {"sleeve_length": "sleeveless"}),
        ("jackets-coats", "Coat", {"fit": "tailored", "item_length": "long"}),
        (
            "shoes",
            "Boots",
            {"heel_height": "platform", "boot_length": "over the knee"},
        ),
        ("bags", "Handbag / Shoulder Bag", {"bag_size": "medium"}),
        ("accessories", "Jewelry", {}),
    ],
)
def test_valid_items_pass(
    category: str, clothing_type: str, details: dict[str, str]
) -> None:
    validate_clothing_values(
        category=category,
        type=clothing_type,
        colors=["black", "gold"],
        styles=["elegant", "going out"],
        seasons=["all year"],
        details=details,
    )


def test_item_without_type_and_details_passes() -> None:
    validate_clothing_values(category="bags", type=None, colors=["brown"])


def test_unknown_category_is_rejected() -> None:
    assert set(errors_for(category="outerwear", type="Coat")) == {"category"}


@pytest.mark.parametrize(
    ("category", "clothing_type"),
    [
        ("tops", "t-shirt"),  # exact names only
        ("tops", "Boots"),  # type from another category
        ("bottoms", "Shorts"),  # replaced by item_length
        ("shoes", "Platform"),  # kept only as a heel height
        ("accessories", "Necklace"),  # alias, mapped to Jewelry by the frontend
    ],
)
def test_unknown_type_is_rejected(category: str, clothing_type: str) -> None:
    assert set(errors_for(category=category, type=clothing_type)) == {"type"}


@pytest.mark.parametrize(
    ("field", "values"),
    [
        ("colors", ["cream"]),
        ("colors", ["denim"]),
        ("colors", ["Black"]),
        ("styles", ["preppy"]),
        ("seasons", ["autumn"]),
    ],
)
def test_unknown_shared_values_are_rejected(field: str, values: list[str]) -> None:
    assert set(errors_for(**{field: values})) == {field}


def test_repeated_shared_values_are_rejected() -> None:
    assert errors_for(colors=["black", "black"]) == {"colors": "Values must not repeat"}


@pytest.mark.parametrize(
    ("category", "clothing_type", "key"),
    [
        ("tops", "T-Shirt", "sleeve_length"),
        ("tops", "Bodysuit", "item_length"),
        ("bottoms", "Sweatpants", "rise"),
        ("bottoms", "Jeans", "sleeve_length"),
        ("shoes", "Sneakers", "boot_length"),
        ("shoes", "Ballet Flats", "heel_height"),
        ("bags", "Clutch", "bag_size"),
        ("accessories", "Watch", "pattern"),
        ("tops", "T-Shirt", "material"),  # removed attribute
        ("tops", "T-Shirt", "texture"),  # removed attribute
        ("tops", "T-Shirt", "shoulder"),  # removed attribute
    ],
)
def test_detail_that_does_not_apply_is_rejected(
    category: str, clothing_type: str, key: str
) -> None:
    errors = errors_for(category=category, type=clothing_type, details={key: "solid"})
    assert set(errors) == {f"details.{key}"}
    assert "Does not apply" in errors[f"details.{key}"]


@pytest.mark.parametrize(
    ("category", "clothing_type", "key", "value"),
    [
        ("bottoms", "Jeans", "pattern", "ripped"),
        ("bottoms", "Pants", "pattern", "printed"),
        ("tops", "T-Shirt", "pattern", "Solid"),
        ("tops", "T-Shirt", "fit", "fitted"),
        ("tops", "Button-Up Shirt", "sleeve_length", "sleeveless"),
        ("dresses", "Dress", "sleeve_length", "3/4 sleeve"),
        ("dresses", "Dress", "sleeve_length", "half sleeve"),
        ("dresses", "Dress", "item_length", "full length"),
        ("bottoms", "Jeans", "fit", "flared"),
        ("shoes", "Heels", "heel_height", "flat"),
        ("tops", "T-Shirt", "fit", None),
        ("tops", "T-Shirt", "fit", ["slim"]),
    ],
)
def test_invalid_detail_value_is_rejected(
    category: str, clothing_type: str, key: str, value: Any
) -> None:
    errors = errors_for(category=category, type=clothing_type, details={key: value})
    assert set(errors) == {f"details.{key}"}


def test_details_without_type_are_rejected() -> None:
    assert set(errors_for(type=None, details={"pattern": "solid"})) == {"details"}


def test_all_problems_are_reported_together() -> None:
    errors = errors_for(
        colors=["cream"],
        seasons=["autumn"],
        details={"fit": "fitted", "rise": "high rise"},
    )
    assert set(errors) == {"colors", "seasons", "details.fit", "details.rise"}


def test_error_message_names_fields() -> None:
    with pytest.raises(TaxonomyValidationError, match="details.fit"):
        validate_clothing_values(
            category="tops", type="T-Shirt", details={"fit": "fitted"}
        )


def test_attributes_match_shared_file() -> None:
    assert tuple(raw_taxonomy()["attributes"]) == ATTRIBUTES


@pytest.mark.parametrize(
    "corrupt",
    [
        lambda data: data["categories"][0]["types"].append(
            copy.deepcopy(data["categories"][0]["types"][0])
        ),
        lambda data: data["categories"].append(copy.deepcopy(data["categories"][0])),
        lambda data: data["categories"][0]["types"][0]["attributes"].update(
            material=["cotton"]
        ),
        lambda data: data["categories"][0]["types"][0]["attributes"].update(fit=[]),
        lambda data: data["colors"].append("white"),
        lambda data: data["attributes"].pop("bag_size"),
        lambda data: data.update(styles="casual"),
    ],
)
def test_malformed_taxonomy_is_rejected(corrupt: Any) -> None:
    data = raw_taxonomy()
    corrupt(data)
    with pytest.raises(ValueError):
        parse_taxonomy(data)
