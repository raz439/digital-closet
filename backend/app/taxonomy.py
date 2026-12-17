"""Validation of clothing values against the shared taxonomy/clothing.json file.

The frontend reads the same file, so both sides accept exactly the same values.
Validation is strict: values must already be canonical (for example lowercase
detail values and exact type names). Legacy aliases are mapped in the frontend.
"""

import json
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from functools import cache
from pathlib import Path
from typing import Any

# backend/app/taxonomy.py -> repository root locally; /app/app/taxonomy.py -> / in Docker.
TAXONOMY_PATH = Path(__file__).resolve().parents[2] / "taxonomy" / "clothing.json"

ATTRIBUTES = (
    "pattern",
    "fit",
    "item_length",
    "sleeve_length",
    "rise",
    "heel_height",
    "boot_length",
    "bag_size",
)


@dataclass(frozen=True)
class ClothingType:
    name: str
    attributes: Mapping[str, tuple[str, ...]]


@dataclass(frozen=True)
class Category:
    id: str
    label: str
    types: Mapping[str, ClothingType]


@dataclass(frozen=True)
class Taxonomy:
    version: int
    colors: tuple[str, ...]
    styles: tuple[str, ...]
    seasons: tuple[str, ...]
    categories: Mapping[str, Category]


class TaxonomyValidationError(ValueError):
    """Invalid clothing values; ``fields`` maps each field to its problem."""

    def __init__(self, fields: dict[str, str]) -> None:
        super().__init__("Invalid clothing values: " + ", ".join(sorted(fields)))
        self.fields = fields


def _string_list(value: Any, where: str) -> tuple[str, ...]:
    if not isinstance(value, list) or not value:
        raise ValueError(f"{where} must be a non-empty list")
    if not all(isinstance(item, str) and item for item in value):
        raise ValueError(f"{where} must contain non-empty strings")
    if len(set(value)) != len(value):
        raise ValueError(f"{where} has duplicate values")
    return tuple(value)


def parse_taxonomy(data: Any) -> Taxonomy:
    """Build a Taxonomy from decoded JSON, failing loudly on a malformed file."""
    if not isinstance(data, dict):
        raise ValueError("taxonomy must be a JSON object")
    if set(data.get("attributes", {})) != set(ATTRIBUTES):
        raise ValueError("taxonomy attributes do not match the backend attributes")
    categories: dict[str, Category] = {}
    for raw_category in data["categories"]:
        category_id = raw_category["id"]
        if category_id in categories:
            raise ValueError(f"duplicate category {category_id}")
        types: dict[str, ClothingType] = {}
        for raw_type in raw_category["types"]:
            name = raw_type["name"]
            if name in types:
                raise ValueError(f"duplicate type {category_id} / {name}")
            attributes = {
                key: _string_list(values, f"{category_id} / {name} / {key}")
                for key, values in raw_type["attributes"].items()
            }
            unknown = set(attributes) - set(ATTRIBUTES)
            if unknown:
                raise ValueError(f"{category_id} / {name}: unknown {sorted(unknown)}")
            types[name] = ClothingType(name=name, attributes=attributes)
        categories[category_id] = Category(
            id=category_id, label=raw_category["label"], types=types
        )
    return Taxonomy(
        version=data["version"],
        colors=_string_list(data["colors"], "colors"),
        styles=_string_list(data["styles"], "styles"),
        seasons=_string_list(data["seasons"], "seasons"),
        categories=categories,
    )


@cache
def get_taxonomy() -> Taxonomy:
    """Load the shared taxonomy once per process."""
    with TAXONOMY_PATH.open(encoding="utf-8") as file:
        return parse_taxonomy(json.load(file))


def _check_list(
    errors: dict[str, str], field: str, values: Sequence[str], allowed: Sequence[str]
) -> None:
    invalid = [value for value in values if value not in allowed]
    if invalid:
        errors[field] = f"Unknown values: {', '.join(map(repr, invalid))}"
    elif len(set(values)) != len(values):
        errors[field] = "Values must not repeat"


def validate_clothing_values(
    *,
    category: str,
    type: str | None,
    colors: Sequence[str] = (),
    styles: Sequence[str] = (),
    seasons: Sequence[str] = (),
    details: Mapping[str, Any] | None = None,
) -> None:
    """Raise TaxonomyValidationError unless every value is allowed for the item.

    A detail key that does not apply to the type is rejected. A missing detail
    means "not set". Without a type, no details are allowed.
    """
    taxonomy = get_taxonomy()
    details = details or {}
    errors: dict[str, str] = {}

    _check_list(errors, "colors", colors, taxonomy.colors)
    _check_list(errors, "styles", styles, taxonomy.styles)
    _check_list(errors, "seasons", seasons, taxonomy.seasons)

    category_rules = taxonomy.categories.get(category)
    if category_rules is None:
        errors["category"] = f"Unknown category {category!r}"
        raise TaxonomyValidationError(errors)

    if type is None:
        if details:
            errors["details"] = "Details require a type"
        if errors:
            raise TaxonomyValidationError(errors)
        return

    type_rules = category_rules.types.get(type)
    if type_rules is None:
        errors["type"] = f"Unknown type {type!r} for category {category!r}"
        raise TaxonomyValidationError(errors)

    for key, value in details.items():
        allowed = type_rules.attributes.get(key)
        if allowed is None:
            errors[f"details.{key}"] = f"Does not apply to {category} / {type}"
        elif not isinstance(value, str) or value not in allowed:
            errors[f"details.{key}"] = f"Unknown value {value!r}"

    if errors:
        raise TaxonomyValidationError(errors)
