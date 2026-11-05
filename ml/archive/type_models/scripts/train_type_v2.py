from __future__ import annotations

from sklearn.model_selection import train_test_split

import train_type_baselines as baseline


baseline.LABELS_PATH = (
    baseline.ROOT
    / "dataset"
    / "raw"
    / "digital_closet_master_category_type_FINAL.xlsx"
)
baseline.TEST_LABELS_PATH = (
    baseline.ROOT / "dataset" / "test" / "TEST_113_category_type.xlsx"
)
baseline.OUTPUT_ROOT = baseline.ROOT / "models" / "type_v2"
baseline.MODEL_FILENAME = "model_v2.keras"
baseline.CLASS_NAMES_FILENAME = "class_names_v2.json"
baseline.CATEGORY_CONFIG = {
    "Bottoms": {
        "slug": "bottoms",
        "class_names": ["Jeans", "Pants", "Skirt", "Shorts", "Leggings"],
    },
    "Dresses & Jumpsuits": {
        "slug": "dresses-jumpsuits",
        "class_names": ["Dress", "Jumpsuit"],
    },
    "Tops": {
        "slug": "tops",
        "class_names": [
            "T-Shirt",
            "Tank Top",
            "Strapless",
            "Blouse",
            "Bodysuit",
            "Button-Up Shirt",
            "Other",
        ],
    },
}


def print_preflight() -> None:
    labels = baseline.load_retail_labels()
    baseline.verify_no_test_overlap(labels)
    image_index = baseline.index_images(
        baseline.RAW_IMAGES_DIR, ignore_root_unresolved=True
    )
    baseline.validate_image_layout(labels, image_index, baseline.RAW_IMAGES_DIR)

    print("V2 TYPE TRAINING PREFLIGHT")
    print(f"Raw labels: {baseline.LABELS_PATH}")
    print(f"Held-out TEST labels: {baseline.TEST_LABELS_PATH}")
    print(f"Seed: {baseline.RANDOM_SEED}")
    print("TEST filename overlap: 0")

    for category, config in baseline.CATEGORY_CONFIG.items():
        class_names = config["class_names"]
        rows = labels.loc[
            labels["category"].eq(category) & labels["type"].isin(class_names)
        ].copy()
        missing = sorted(
            filename
            for filename in rows["filename"]
            if filename.casefold() not in image_index
        )
        if missing:
            raise FileNotFoundError(
                f"Missing raw images for {category}: " + ", ".join(missing)
            )
        observed = set(rows["type"])
        if observed != set(class_names):
            raise ValueError(
                f"Unexpected represented Types for {category}: "
                f"observed={sorted(observed)}, expected={sorted(class_names)}"
            )
        train_rows, validation_rows = train_test_split(
            rows,
            test_size=0.2,
            random_state=baseline.RANDOM_SEED,
            stratify=rows["type"],
        )
        train_counts = {
            name: int((train_rows["type"] == name).sum()) for name in class_names
        }
        validation_counts = {
            name: int((validation_rows["type"] == name).sum())
            for name in class_names
        }
        print(f"\n{category}: usable images={len(rows)}")
        print(f"Exact class order: {class_names}")
        print(f"Train counts: {train_counts}")
        print(f"Validation counts: {validation_counts}")


if __name__ == "__main__":
    print_preflight()
    baseline.main()
