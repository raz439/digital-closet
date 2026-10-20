from __future__ import annotations

import argparse
from collections import Counter
from pathlib import Path
import shutil
import tempfile

import pandas as pd
from PIL import Image, ImageOps
from sklearn.model_selection import train_test_split


ROOT = Path(__file__).resolve().parents[1]
DATASET_DIR = ROOT / "dataset"
RAW_DIR = DATASET_DIR / "raw"
PROCESSED_DIR = DATASET_DIR / "processed"
TEST_DIR = (DATASET_DIR / "test").resolve()
DEFAULT_LABELS = RAW_DIR / "digital_closet_master_category_type_FINAL.xlsx"
DEFAULT_IMAGES_DIR = RAW_DIR / "images"

RANDOM_SEED = 42
CATEGORIES = [
    "Tops",
    "Bottoms",
    "Dresses & Jumpsuits",
    "Knitwear & Sweatshirts",
    "Jackets & Coats",
    "Shoes",
    "Bags",
    "Accessories",
]
TENSORFLOW_SAFE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp", ".gif"}


def parse_args():
    parser = argparse.ArgumentParser(
        description="Prepare the verified category-only Digital Closet dataset."
    )
    parser.add_argument("--labels", type=Path, default=DEFAULT_LABELS)
    parser.add_argument("--images-dir", type=Path, default=DEFAULT_IMAGES_DIR)
    return parser.parse_args()


def is_within(path: Path, directory: Path) -> bool:
    try:
        path.resolve().relative_to(directory.resolve())
        return True
    except ValueError:
        return False


def load_labels(labels_path: Path) -> pd.DataFrame:
    if not labels_path.is_file():
        raise FileNotFoundError(f"Label workbook not found: {labels_path}")

    labels = pd.read_excel(
        labels_path, sheet_name="Dataset", usecols=["filename", "category", "type"]
    )
    if labels.empty:
        raise ValueError("The Dataset sheet contains no labeled rows.")

    labels = labels.copy()
    labels["filename"] = labels["filename"].astype("string").str.strip()
    labels["category"] = labels["category"].astype("string").str.strip()
    labels["type"] = labels["type"].astype("string").str.strip()

    blank_rows = labels[labels[["filename", "category", "type"]].isna().any(axis=1)]
    if not blank_rows.empty:
        rows = ", ".join(str(index + 2) for index in blank_rows.index)
        raise ValueError(
            f"Blank filename/category/type values in Dataset sheet row(s): {rows}"
        )

    unknown = sorted(set(labels["category"]) - set(CATEGORIES))
    if unknown:
        raise ValueError("Unknown categories in label workbook: " + ", ".join(unknown))

    duplicates = labels.loc[
        labels["filename"].duplicated(keep=False), "filename"
    ].tolist()
    if duplicates:
        raise ValueError("Duplicate filenames in label workbook: " + ", ".join(duplicates))

    return labels[["filename", "category", "type"]]


def index_source_images(images_dir: Path) -> tuple[dict[str, Path], set[str]]:
    if not images_dir.is_dir():
        raise FileNotFoundError(f"Source image folder not found: {images_dir}")
    if is_within(images_dir, TEST_DIR) or images_dir.resolve() == TEST_DIR.parent:
        raise ValueError(f"Source folder must not be the held-out test dataset: {images_dir}")

    indexed: dict[str, Path] = {}
    ambiguous: set[str] = set()
    for path in images_dir.rglob("*"):
        if not path.is_file() or is_within(path, TEST_DIR):
            continue
        # Root-level files are unresolved review candidates, not training data.
        if path.parent == images_dir:
            continue
        key = path.name.casefold()
        if key in indexed:
            ambiguous.add(key)
        else:
            indexed[key] = path
    return indexed, ambiguous


def validate_physical_layout(
    labels: pd.DataFrame, source_images: dict[str, Path], images_dir: Path
):
    mismatches: list[str] = []
    for row in labels.itertuples(index=False):
        actual = source_images.get(row.filename.casefold())
        expected = images_dir / row.category / row.type / row.filename
        if actual is None:
            mismatches.append(f"{row.filename}: missing (expected {expected})")
        elif actual.resolve() != expected.resolve():
            mismatches.append(f"{row.filename}: found {actual}, expected {expected}")
    if mismatches:
        preview = "\n  ".join(mismatches[:20])
        suffix = f"\n  ... and {len(mismatches) - 20} more" if len(mismatches) > 20 else ""
        raise ValueError(f"Raw image folder layout does not match the workbook:\n  {preview}{suffix}")


def verify_image(image_path: Path):
    with Image.open(image_path) as image:
        image.load()


def copy_or_convert_image(source: Path, destination_dir: Path) -> Path:
    destination_dir.mkdir(parents=True, exist_ok=True)
    if source.suffix.lower() in TENSORFLOW_SAFE_EXTENSIONS:
        verify_image(source)
        destination = destination_dir / source.name
        shutil.copy2(source, destination)
        return destination

    destination = destination_dir / f"{source.stem}.jpg"
    with Image.open(source) as image:
        image.load()
        rgb_image = ImageOps.exif_transpose(image).convert("RGB")
        rgb_image.save(destination, format="JPEG", quality=95, subsampling=0)
    return destination


def prepare_split(
    rows: pd.DataFrame,
    split_name: str,
    staging_dir: Path,
    source_images: dict[str, Path],
    ambiguous_names: set[str],
) -> tuple[Counter, list[tuple[str, str]]]:
    counts = Counter({category: 0 for category in CATEGORIES})
    skipped: list[tuple[str, str]] = []

    for row in rows.itertuples(index=False):
        filename = row.filename
        key = filename.casefold()
        source = source_images.get(key)
        if key in ambiguous_names:
            skipped.append((filename, "multiple source files have this filename"))
            continue
        if source is None:
            skipped.append((filename, "source image file is missing"))
            continue

        try:
            copy_or_convert_image(source, staging_dir / split_name / row.category)
        except Exception as error:
            skipped.append(
                (filename, f"unreadable image: {type(error).__name__}: {error}")
            )
            continue
        counts[row.category] += 1

    return counts, skipped


def install_staged_dataset(staging_dir: Path):
    for split_name in ("train", "val"):
        destination = PROCESSED_DIR / split_name
        if destination.exists():
            shutil.rmtree(destination)
        shutil.move(str(staging_dir / split_name), str(destination))


def print_summary(train_counts: Counter, val_counts: Counter, skipped):
    train_total = sum(train_counts.values())
    val_total = sum(val_counts.values())
    print("\nDataset preparation summary")
    print("---------------------------")
    print(f"Total processed images: {train_total + val_total}")
    print(f"Train total: {train_total}")
    print(f"Validation total: {val_total}")
    print("Train count per category:")
    for category in CATEGORIES:
        print(f"  {category}: {train_counts[category]}")
    print("Validation count per category:")
    for category in CATEGORIES:
        print(f"  {category}: {val_counts[category]}")
    print(f"Missing/unreadable files: {len(skipped)}")
    for filename, reason in skipped:
        print(f"  {filename}: {reason}")


def main():
    args = parse_args()
    labels = load_labels(args.labels.expanduser().resolve())
    images_dir = args.images_dir.expanduser().resolve()
    source_images, ambiguous_names = index_source_images(
        images_dir
    )
    validate_physical_layout(labels, source_images, images_dir)
    train_rows, val_rows = train_test_split(
        labels,
        test_size=0.2,
        random_state=RANDOM_SEED,
        stratify=labels["category"],
    )

    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(
        prefix="category_prepare_", dir=PROCESSED_DIR
    ) as temp_dir:
        staging_dir = Path(temp_dir)
        for split_name in ("train", "val"):
            for category in CATEGORIES:
                (staging_dir / split_name / category).mkdir(parents=True, exist_ok=True)

        train_counts, skipped_train = prepare_split(
            train_rows, "train", staging_dir, source_images, ambiguous_names
        )
        val_counts, skipped_val = prepare_split(
            val_rows, "val", staging_dir, source_images, ambiguous_names
        )
        install_staged_dataset(staging_dir)

    print_summary(train_counts, val_counts, skipped_train + skipped_val)


if __name__ == "__main__":
    main()
