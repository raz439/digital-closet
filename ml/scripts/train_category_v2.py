from __future__ import annotations

import gc
import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from PIL import Image, ImageOps
from sklearn.metrics import ConfusionMatrixDisplay, classification_report, confusion_matrix
from sklearn.model_selection import train_test_split


ROOT = Path(__file__).resolve().parents[1]
LABELS_PATH = ROOT / "dataset" / "raw" / "digital_closet_master_category_type_FINAL.xlsx"
RAW_IMAGES_DIR = ROOT / "dataset" / "raw" / "images"
TEST_LABELS_PATH = ROOT / "dataset" / "test" / "TEST_113_category_type.xlsx"
TEST_IMAGES_DIR = ROOT / "dataset" / "test" / "images"
BASELINE_PREDICTIONS_PATH = ROOT / "models" / "test_detailed_predictions.csv"
OUTPUT_DIR = ROOT / "models" / "category_v2"
MODEL_PATH = OUTPUT_DIR / "category_model_v2.keras"
CLASS_NAMES_PATH = OUTPUT_DIR / "class_names_v2.json"

IMAGE_SIZE = (224, 224)
BATCH_SIZE = 32
EPOCHS = 15
RANDOM_SEED = 42
CLASS_NAMES = [
    "Tops",
    "Bottoms",
    "Dresses & Jumpsuits",
    "Knitwear & Sweatshirts",
    "Jackets & Coats",
    "Shoes",
    "Bags",
    "Accessories",
]
TYPE_MODELS = {
    "Bottoms": ROOT / "models" / "type_v2" / "bottoms",
    "Dresses & Jumpsuits": ROOT / "models" / "type_v2" / "dresses-jumpsuits",
    "Tops": ROOT / "models" / "type_v2" / "tops",
}


def load_labels(path: Path) -> pd.DataFrame:
    rows = pd.read_excel(path, sheet_name="Dataset", usecols=["filename", "category", "type"])
    for column in ("filename", "category", "type"):
        rows[column] = rows[column].astype("string").str.strip()
    if rows[["filename", "category", "type"]].isna().any().any():
        raise ValueError(f"Blank labels in {path}")
    if rows["filename"].duplicated().any():
        raise ValueError(f"Duplicate filenames in {path}")
    observed = set(rows["category"])
    if observed != set(CLASS_NAMES):
        raise ValueError(f"Category mismatch: observed={sorted(observed)} expected={sorted(CLASS_NAMES)}")
    return rows


def load_test_labels() -> pd.DataFrame:
    rows = pd.read_excel(
        TEST_LABELS_PATH,
        sheet_name="TEST Labels",
        usecols=["filename", "category", "type"],
    )
    for column in ("filename", "category", "type"):
        rows[column] = rows[column].astype("string").str.strip()
    if len(rows) != 113:
        raise ValueError(f"Expected 113 TEST labels, found {len(rows)}")
    if rows[["filename", "category", "type"]].isna().any().any():
        raise ValueError("Blank TEST labels")
    if rows["filename"].duplicated().any():
        raise ValueError("Duplicate TEST filenames")
    return rows


def index_images(directory: Path, ignore_root_unresolved: bool = False) -> dict[str, Path]:
    indexed: dict[str, Path] = {}
    for path in directory.rglob("*"):
        if path.is_file():
            if ignore_root_unresolved and path.parent == directory:
                continue
            key = path.name.casefold()
            if key in indexed:
                raise ValueError(f"Duplicate image filename in {directory}: {path.name}")
            indexed[key] = path
    return indexed


def validate_image_layout(rows: pd.DataFrame, image_index: dict[str, Path], root: Path):
    mismatches: list[str] = []
    for row in rows.itertuples(index=False):
        actual = image_index.get(row.filename.casefold())
        expected = root / row.category / row.type / row.filename
        if actual is None:
            mismatches.append(f"{row.filename}: missing (expected {expected})")
        elif actual.resolve() != expected.resolve():
            mismatches.append(f"{row.filename}: found {actual}, expected {expected}")
    if mismatches:
        preview = "\n  ".join(mismatches[:20])
        suffix = f"\n  ... and {len(mismatches) - 20} more" if len(mismatches) > 20 else ""
        raise ValueError(f"Raw image folder layout does not match the workbook:\n  {preview}{suffix}")


def load_image(path: Path) -> np.ndarray:
    with Image.open(path) as image:
        image.load()
        image = ImageOps.exif_transpose(image).convert("RGB")
        image = image.resize(IMAGE_SIZE, Image.Resampling.BILINEAR)
        return np.asarray(image, dtype=np.uint8)


def load_arrays(rows: pd.DataFrame, image_index: dict[str, Path]):
    missing = [name for name in rows["filename"] if name.casefold() not in image_index]
    if missing:
        raise FileNotFoundError("Missing images: " + ", ".join(missing))
    images = np.stack([load_image(image_index[name.casefold()]) for name in rows["filename"]])
    labels = np.asarray([CLASS_NAMES.index(value) for value in rows["category"]], dtype=np.int32)
    return images, labels


def make_dataset(tf, images, labels, training: bool):
    dataset = tf.data.Dataset.from_tensor_slices((images, labels))
    if training:
        dataset = dataset.shuffle(len(labels), seed=RANDOM_SEED, reshuffle_each_iteration=True)
    return dataset.batch(BATCH_SIZE).prefetch(tf.data.AUTOTUNE)


def build_model(tf):
    augmentation = tf.keras.Sequential(
        [
            tf.keras.layers.RandomFlip("horizontal", seed=RANDOM_SEED),
            tf.keras.layers.RandomRotation(0.03, seed=RANDOM_SEED),
            tf.keras.layers.RandomZoom(0.08, seed=RANDOM_SEED),
            tf.keras.layers.RandomTranslation(0.05, 0.05, seed=RANDOM_SEED),
        ],
        name="light_augmentation",
    )
    backbone = tf.keras.applications.MobileNetV2(
        input_shape=IMAGE_SIZE + (3,), include_top=False, weights="imagenet"
    )
    backbone.trainable = False
    inputs = tf.keras.Input(shape=IMAGE_SIZE + (3,), name="image")
    x = augmentation(inputs)
    x = tf.keras.applications.mobilenet_v2.preprocess_input(x)
    x = backbone(x, training=False)
    x = tf.keras.layers.GlobalAveragePooling2D(name="global_average_pooling")(x)
    x = tf.keras.layers.Dropout(0.2, name="dropout")(x)
    outputs = tf.keras.layers.Dense(
        len(CLASS_NAMES), activation="softmax", name="category_predictions"
    )(x)
    model = tf.keras.Model(inputs, outputs, name="digital_closet_category_classifier_v2")
    model.compile(
        optimizer=tf.keras.optimizers.Adam(),
        loss="sparse_categorical_crossentropy",
        metrics=["accuracy"],
    )
    return model


def evaluate(y_true, y_pred):
    matrix = confusion_matrix(y_true, y_pred, labels=np.arange(len(CLASS_NAMES)))
    report = classification_report(
        y_true,
        y_pred,
        labels=np.arange(len(CLASS_NAMES)),
        target_names=CLASS_NAMES,
        output_dict=True,
        zero_division=0,
    )
    per_category = {
        name: {
            "correct": int(matrix[index, index]),
            "total": int(matrix[index].sum()),
            "accuracy": float(matrix[index, index] / matrix[index].sum()) if matrix[index].sum() else None,
            "precision": float(report[name]["precision"]),
            "recall": float(report[name]["recall"]),
            "f1_score": float(report[name]["f1-score"]),
        }
        for index, name in enumerate(CLASS_NAMES)
    }
    return matrix, per_category


def save_confusion(matrix, title: str, path: Path):
    figure, axis = plt.subplots(figsize=(11, 9))
    ConfusionMatrixDisplay(matrix, display_labels=CLASS_NAMES).plot(
        ax=axis, cmap="Blues", colorbar=False, xticks_rotation=35
    )
    axis.set_title(title)
    figure.tight_layout()
    figure.savefig(path, dpi=180)
    plt.close(figure)


def main():
    for path in (LABELS_PATH, RAW_IMAGES_DIR, TEST_LABELS_PATH, TEST_IMAGES_DIR, BASELINE_PREDICTIONS_PATH):
        if not path.exists():
            raise FileNotFoundError(path)

    labels = load_labels(LABELS_PATH)
    test_rows = load_test_labels()
    overlap = sorted(set(labels["filename"].str.casefold()) & set(test_rows["filename"].str.casefold()))
    if overlap:
        raise ValueError("Raw/TEST filename overlap: " + ", ".join(overlap))

    train_rows, validation_rows = train_test_split(
        labels,
        test_size=0.2,
        random_state=RANDOM_SEED,
        stratify=labels["category"],
    )
    train_rows = train_rows.reset_index(drop=True)
    validation_rows = validation_rows.reset_index(drop=True)
    train_counts = {name: int(train_rows["category"].eq(name).sum()) for name in CLASS_NAMES}
    validation_counts = {name: int(validation_rows["category"].eq(name).sum()) for name in CLASS_NAMES}

    raw_index = index_images(RAW_IMAGES_DIR, ignore_root_unresolved=True)
    validate_image_layout(labels, raw_index, RAW_IMAGES_DIR)
    test_index = index_images(TEST_IMAGES_DIR)
    missing_raw = [name for name in labels["filename"] if name.casefold() not in raw_index]
    missing_test = [name for name in test_rows["filename"] if name.casefold() not in test_index]
    if missing_raw or missing_test:
        raise FileNotFoundError(f"Missing raw={missing_raw}; missing TEST={missing_test}")

    print("CATEGORY V2 PREFLIGHT")
    print(f"Usable images: {len(labels)}")
    print(f"TEST filename overlap: {len(overlap)}")
    print(f"Seed: {RANDOM_SEED}")
    print(f"Exact class order: {CLASS_NAMES}")
    print(f"Train total: {len(train_rows)}")
    print(f"Validation total: {len(validation_rows)}")
    print(f"Train counts: {train_counts}")
    print(f"Validation counts: {validation_counts}", flush=True)

    import tensorflow as tf

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    pd.concat(
        [train_rows.assign(split="train"), validation_rows.assign(split="validation")],
        ignore_index=True,
    ).to_csv(OUTPUT_DIR / "split_manifest.csv", index=False, encoding="utf-8-sig")
    CLASS_NAMES_PATH.write_text(json.dumps(CLASS_NAMES, indent=2), encoding="utf-8")

    train_images, train_labels = load_arrays(train_rows, raw_index)
    validation_images, validation_labels = load_arrays(validation_rows, raw_index)
    train_ds = make_dataset(tf, train_images, train_labels, True)
    validation_ds = make_dataset(tf, validation_images, validation_labels, False)

    tf.keras.backend.clear_session()
    tf.keras.utils.set_random_seed(RANDOM_SEED)
    model = build_model(tf)
    with (OUTPUT_DIR / "model_summary.txt").open("w", encoding="utf-8") as file:
        model.summary(print_fn=lambda line: file.write(line + "\n"))
    early_stopping = tf.keras.callbacks.EarlyStopping(
        monitor="val_loss", patience=3, restore_best_weights=True, verbose=1
    )
    checkpoint = tf.keras.callbacks.ModelCheckpoint(
        MODEL_PATH, monitor="val_accuracy", mode="max", save_best_only=True, verbose=1
    )
    history = model.fit(
        train_ds,
        validation_data=validation_ds,
        epochs=EPOCHS,
        callbacks=[early_stopping, checkpoint],
    )
    history_values = {key: [float(value) for value in values] for key, values in history.history.items()}
    history_values.update(
        {
            "best_validation_accuracy": float(max(history_values["val_accuracy"])),
            "best_validation_accuracy_epoch": int(np.argmax(history_values["val_accuracy"])) + 1,
            "best_validation_loss": float(min(history_values["val_loss"])),
            "best_validation_loss_epoch": int(np.argmin(history_values["val_loss"])) + 1,
            "early_stopping_triggered": early_stopping.stopped_epoch > 0,
        }
    )
    (OUTPUT_DIR / "training_history.json").write_text(json.dumps(history_values, indent=2), encoding="utf-8")

    best_model = tf.keras.models.load_model(MODEL_PATH)
    validation_probabilities = best_model.predict(validation_images, batch_size=BATCH_SIZE, verbose=1)
    validation_predictions = validation_probabilities.argmax(axis=1)
    validation_matrix, validation_metrics = evaluate(validation_labels, validation_predictions)
    save_confusion(validation_matrix, "Category V2 validation confusion matrix", OUTPUT_DIR / "validation_confusion_matrix.png")

    del train_images, train_labels, train_ds, validation_ds, model
    gc.collect()

    test_images, test_labels = load_arrays(test_rows, test_index)
    test_probabilities = best_model.predict(test_images, batch_size=BATCH_SIZE, verbose=1)
    test_predictions = test_probabilities.argmax(axis=1)
    test_matrix, test_metrics = evaluate(test_labels, test_predictions)
    save_confusion(test_matrix, "Category V2 TEST confusion matrix", OUTPUT_DIR / "test_confusion_matrix.png")
    test_results = test_rows.copy()
    test_results["predicted_category_v2"] = [CLASS_NAMES[int(index)] for index in test_predictions]
    test_results["v2_correct"] = test_results["category"].eq(test_results["predicted_category_v2"])

    baseline = pd.read_csv(BASELINE_PREDICTIONS_PATH, usecols=["filename", "predicted_category", "correct"])
    baseline["filename"] = baseline["filename"].astype("string").str.strip()
    comparison = test_results.merge(baseline, on="filename", validate="one_to_one")
    comparison["changed"] = comparison["predicted_category_v2"].ne(comparison["predicted_category"])
    comparison["baseline_correct"] = comparison["correct"].astype(bool)
    fixes = int((~comparison["baseline_correct"] & comparison["v2_correct"]).sum())
    breaks = int((comparison["baseline_correct"] & ~comparison["v2_correct"]).sum())
    changed = comparison.loc[
        comparison["changed"],
        ["filename", "category", "type", "predicted_category", "predicted_category_v2", "baseline_correct", "v2_correct"],
    ].copy()
    changed.to_csv(OUTPUT_DIR / "changed_predictions_vs_baseline.csv", index=False, encoding="utf-8-sig")
    test_results.to_csv(OUTPUT_DIR / "test_predictions.csv", index=False, encoding="utf-8-sig")

    test_results["predicted_type"] = pd.Series([pd.NA] * len(test_results), dtype="string")
    for category, type_dir in TYPE_MODELS.items():
        indices = np.flatnonzero(test_results["predicted_category_v2"].eq(category).to_numpy())
        if not len(indices):
            continue
        type_model = tf.keras.models.load_model(type_dir / "model_v2.keras")
        type_classes = json.loads((type_dir / "class_names_v2.json").read_text(encoding="utf-8"))
        probabilities = type_model.predict(test_images[indices], batch_size=BATCH_SIZE, verbose=1)
        test_results.loc[indices, "predicted_type"] = [type_classes[int(index)] for index in probabilities.argmax(axis=1)]
        del type_model
        gc.collect()

    target_mask = test_results["category"].isin(TYPE_MODELS)
    test_results["category_correct"] = test_results["category"].eq(test_results["predicted_category_v2"])
    test_results["type_correct"] = test_results["type"].eq(test_results["predicted_type"])
    test_results["both_correct"] = test_results["category_correct"] & test_results["type_correct"]
    hierarchical = {
        "correct": int(test_results.loc[target_mask, "both_correct"].sum()),
        "total": int(target_mask.sum()),
    }
    hierarchical["accuracy"] = hierarchical["correct"] / hierarchical["total"]
    test_results.to_csv(OUTPUT_DIR / "hierarchical_test_predictions.csv", index=False, encoding="utf-8-sig")

    summary = {
        "usable_images": len(labels),
        "test_overlap": len(overlap),
        "class_order": CLASS_NAMES,
        "train_total": len(train_rows),
        "validation_total": len(validation_rows),
        "train_counts": train_counts,
        "validation_counts": validation_counts,
        "best_validation_accuracy": history_values["best_validation_accuracy"],
        "best_validation_accuracy_epoch": history_values["best_validation_accuracy_epoch"],
        "validation_per_category": validation_metrics,
        "validation_confusion_matrix": validation_matrix.tolist(),
        "test": {
            "correct": int(test_results["v2_correct"].sum()),
            "total": len(test_results),
            "accuracy": float(test_results["v2_correct"].mean()),
            "per_category": test_metrics,
            "confusion_matrix": test_matrix.tolist(),
        },
        "baseline_comparison": {
            "changed_count": len(changed),
            "baseline_errors_fixed": fixes,
            "baseline_correct_broken": breaks,
            "changed_predictions": changed.to_dict(orient="records"),
        },
        "hierarchical": hierarchical,
        "model_path": str(MODEL_PATH.resolve()),
        "class_names_path": str(CLASS_NAMES_PATH.resolve()),
    }
    (OUTPUT_DIR / "summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print("\nCATEGORY V2 COMPLETE")
    print(json.dumps(summary, indent=2), flush=True)


if __name__ == "__main__":
    main()
