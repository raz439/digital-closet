import argparse
from pathlib import Path
import shutil

import pandas as pd
from sklearn.model_selection import train_test_split


ROOT = Path(__file__).resolve().parents[1]
RAW_DIR = ROOT / "dataset" / "raw"
PROCESSED_DIR = ROOT / "dataset" / "processed"
STYLES_CSV = RAW_DIR / "styles.csv"
IMAGES_DIR = RAW_DIR / "images"

CATEGORIES = [
    "Tops",
    "Bottoms",
    "Dresses",
    "Shoes",
    "Bags",
    "Jackets & Coats",
    "Knitwear",
    "Accessories",
]

KNITWEAR_TYPES = {
    "sweaters",
    "sweatshirts",
    "hoodies",
    "cardigans",
    "knit tops",
    "knit vests",
    "turtlenecks",
    "pullovers",
}

JACKET_TYPES = {
    "jackets",
    "blazers",
    "nehru jackets",
    "rain jacket",
    "coats",
    "trench coats",
    "leather jackets",
    "denim jackets",
    "puffer jackets",
}


def normalize_text(value):
    """Return a lowercase string for safe label comparisons."""
    if pd.isna(value):
        return ""
    return str(value).strip().lower()


def map_to_wardrobe_category(row):
    """Map Kaggle labels to the app's broad wardrobe categories."""
    article_type = normalize_text(row.get("articleType"))
    master_category = normalize_text(row.get("masterCategory"))
    sub_category = normalize_text(row.get("subCategory"))

    if article_type in KNITWEAR_TYPES:
        return "Knitwear"

    if article_type in JACKET_TYPES:
        return "Jackets & Coats"

    if article_type in {"dress", "dresses"}:
        return "Dresses"

    if sub_category == "topwear":
        return "Tops"

    if sub_category == "bottomwear":
        return "Bottoms"

    if sub_category == "shoes" or master_category == "footwear":
        return "Shoes"

    if sub_category == "bags":
        return "Bags"

    if master_category == "accessories" or sub_category == "accessories":
        return "Accessories"

    return None


def find_image_path(image_id):
    """Find an image by id using common Fashion Product Images extensions."""
    image_id = str(image_id).strip()
    if image_id.endswith(".0"):
        image_id = image_id[:-2]

    for extension in (".jpg", ".jpeg", ".png"):
        image_path = IMAGES_DIR / f"{image_id}{extension}"
        if image_path.exists():
            return image_path
    return None


def create_category_folders():
    """Create train and validation folders for every category."""
    for split in ("train", "val"):
        for category in CATEGORIES:
            (PROCESSED_DIR / split / category).mkdir(parents=True, exist_ok=True)


def copy_split(rows, split_name):
    """Copy image files into category folders and count successful copies."""
    counts = {category: 0 for category in CATEGORIES}
    missing = 0

    for _, row in rows.iterrows():
        image_path = find_image_path(row["id"])
        if image_path is None:
            missing += 1
            continue

        category = row["wardrobe_category"]
        destination = PROCESSED_DIR / split_name / category / image_path.name
        shutil.copy2(image_path, destination)
        counts[category] += 1

    return counts, missing


def print_summary(train_counts, val_counts, missing_count):
    """Print a simple copy summary after preparation."""
    print("\nDataset preparation summary")
    print("---------------------------")
    for category in CATEGORIES:
        print(f"{category}: train={train_counts[category]} val={val_counts[category]}")
    print(f"Missing images skipped: {missing_count}")


def print_preview(df):
    """Print mapped row counts without modifying the dataset."""
    category_counts = df["wardrobe_category"].value_counts()
    print("Wardrobe category preview")
    print("-------------------------")
    for category in CATEGORIES:
        print(f"{category}: {category_counts.get(category, 0)}")


def parse_args():
    parser = argparse.ArgumentParser(description="Prepare the wardrobe image dataset.")
    parser.add_argument(
        "--preview",
        action="store_true",
        help="Print mapped category counts without creating folders or copying images.",
    )
    return parser.parse_args()


def main():
    args = parse_args()

    if not STYLES_CSV.exists():
        raise FileNotFoundError(f"Expected CSV at {STYLES_CSV}")

    # Read the Kaggle metadata and keep only rows that map to wardrobe categories.
    df = pd.read_csv(STYLES_CSV, on_bad_lines="skip")
    df["wardrobe_category"] = df.apply(map_to_wardrobe_category, axis=1)

    if args.preview:
        print_preview(df)
        return

    if not IMAGES_DIR.exists():
        raise FileNotFoundError(f"Expected image folder at {IMAGES_DIR}")

    df = df.dropna(subset=["wardrobe_category"])
    if df.empty:
        raise ValueError("No rows matched the wardrobe category mapping.")

    create_category_folders()

    # Split 80/20 while preserving category balance where possible.
    category_counts = df["wardrobe_category"].value_counts()
    stratify = df["wardrobe_category"] if category_counts.min() >= 2 else None
    train_df, val_df = train_test_split(
        df,
        test_size=0.2,
        random_state=42,
        stratify=stratify,
    )

    train_counts, missing_train = copy_split(train_df, "train")
    val_counts, missing_val = copy_split(val_df, "val")

    print_summary(train_counts, val_counts, missing_train + missing_val)


if __name__ == "__main__":
    main()
