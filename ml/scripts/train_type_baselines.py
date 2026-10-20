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
TEST_LABELS_PATH = ROOT / "dataset" / "test" / "TEST_113_labels.xlsx"
TEST_IMAGES_DIR = ROOT / "dataset" / "test" / "images"
OUTPUT_ROOT = ROOT / "models" / "type"
MODEL_FILENAME = "model.keras"
CLASS_NAMES_FILENAME = "class_names.json"

IMAGE_SIZE = (224, 224)
BATCH_SIZE = 32
EPOCHS = 15
RANDOM_SEED = 42

CATEGORY_CONFIG = {
    "Dresses & Jumpsuits": {
        "slug": "dresses-jumpsuits",
        "class_names": ["Dress", "Jumpsuit"],
    },
    "Accessories": {
        "slug": "accessories",
        "class_names": ["Belt", "Scarf", "Hat", "Sunglasses", "Jewelry"],
    },
    "Bottoms": {
        "slug": "bottoms",
        "class_names": ["Jeans", "Pants", "Skirt", "Shorts", "Leggings"],
    },
}


def load_retail_labels() -> pd.DataFrame:
    labels = pd.read_excel(
        LABELS_PATH,
        sheet_name="Dataset",
        usecols=["filename", "category", "type"],
    )
    labels = labels.copy()
    for column in ("filename", "category", "type"):
        labels[column] = labels[column].astype("string").str.strip()
    if labels[["filename", "category", "type"]].isna().any().any():
        raise ValueError("Retail labels contain blank filename/category/type values.")
    if labels["filename"].duplicated().any():
        raise ValueError("Retail labels contain duplicate filenames.")
    return labels


def index_images(directory: Path, ignore_root_unresolved: bool = False) -> dict[str, Path]:
    if not directory.is_dir():
        raise FileNotFoundError(f"Image directory not found: {directory}")
    indexed: dict[str, Path] = {}
    duplicates: list[str] = []
    for path in directory.rglob("*"):
        if not path.is_file():
            continue
        if ignore_root_unresolved and path.parent == directory:
            continue
        key = path.name.casefold()
        if key in indexed:
            duplicates.append(path.name)
        else:
            indexed[key] = path
    if duplicates:
        raise ValueError("Duplicate source image filenames: " + ", ".join(sorted(duplicates)))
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
        return np.asarray(image, dtype=np.float32)


def load_arrays(rows: pd.DataFrame, image_index: dict[str, Path], class_names: list[str]):
    images: list[np.ndarray] = []
    labels: list[int] = []
    paths: list[Path] = []
    missing: list[str] = []
    unreadable: list[str] = []
    for row in rows.itertuples(index=False):
        path = image_index.get(row.filename.casefold())
        if path is None:
            missing.append(row.filename)
            continue
        try:
            images.append(load_image(path))
        except Exception as error:
            unreadable.append(f"{row.filename}: {type(error).__name__}: {error}")
            continue
        labels.append(class_names.index(row.type))
        paths.append(path)
    if missing or unreadable:
        raise ValueError(
            "Training images are missing or unreadable. "
            f"Missing={missing}; unreadable={unreadable}"
        )
    return np.stack(images), np.asarray(labels, dtype=np.int32), paths


def make_dataset(tf, images, labels, training: bool):
    dataset = tf.data.Dataset.from_tensor_slices((images, labels))
    if training:
        dataset = dataset.shuffle(len(labels), seed=RANDOM_SEED, reshuffle_each_iteration=True)
    return dataset.batch(BATCH_SIZE).prefetch(tf.data.AUTOTUNE)


def build_model(tf, class_count: int, category_slug: str):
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
        class_count, activation="softmax", name="type_predictions"
    )(x)
    model = tf.keras.Model(inputs, outputs, name=f"digital_closet_{category_slug}_type_classifier")
    model.compile(
        optimizer=tf.keras.optimizers.Adam(),
        loss="sparse_categorical_crossentropy",
        metrics=["accuracy"],
    )
    return model


def save_plot(train_values, validation_values, label: str, path: Path):
    epochs = range(1, len(train_values) + 1)
    plt.figure(figsize=(8, 5))
    plt.plot(epochs, train_values, marker="o", label=f"Training {label.lower()}")
    plt.plot(epochs, validation_values, marker="o", label=f"Validation {label.lower()}")
    plt.xlabel("Epoch")
    plt.ylabel(label)
    plt.title(f"Type classifier training and validation {label.lower()}")
    plt.xticks(list(epochs))
    plt.grid(alpha=0.25)
    plt.legend()
    plt.tight_layout()
    plt.savefig(path, dpi=160)
    plt.close()


def evaluate_predictions(
    model,
    images: np.ndarray,
    rows: pd.DataFrame,
    class_names: list[str],
    output_dir: Path,
    prefix: str,
):
    probabilities = model.predict(images, batch_size=BATCH_SIZE, verbose=1)
    true_indices = np.asarray([class_names.index(value) for value in rows["type"]])
    predicted_indices = probabilities.argmax(axis=1)
    matrix = confusion_matrix(
        true_indices, predicted_indices, labels=np.arange(len(class_names))
    )
    report = classification_report(
        true_indices,
        predicted_indices,
        labels=np.arange(len(class_names)),
        target_names=class_names,
        output_dict=True,
        zero_division=0,
    )

    metrics = {}
    for index, class_name in enumerate(class_names):
        total = int(matrix[index].sum())
        correct = int(matrix[index, index])
        metrics[class_name] = {
            "images": total,
            "correct": correct,
            "accuracy": correct / total if total else None,
            "precision": float(report[class_name]["precision"]),
            "recall": float(report[class_name]["recall"]),
            "f1_score": float(report[class_name]["f1-score"]),
        }
    (output_dir / f"{prefix}_per_type_metrics.json").write_text(
        json.dumps(metrics, indent=2), encoding="utf-8"
    )

    records = []
    for row, scores, predicted_index in zip(
        rows.itertuples(index=False), probabilities, predicted_indices
    ):
        true_index = class_names.index(row.type)
        predicted_type = class_names[int(predicted_index)]
        records.append(
            {
                "filename": row.filename,
                "true_category": row.category,
                "true_type": row.type,
                "predicted_type": predicted_type,
                "predicted_confidence": float(scores[predicted_index]),
                "true_type_confidence": float(scores[true_index]),
                "correct": predicted_type == row.type,
            }
        )
    results = pd.DataFrame(records)
    results.to_csv(output_dir / f"{prefix}_predictions.csv", index=False, encoding="utf-8-sig")
    results.loc[~results["correct"]].to_csv(
        output_dir / f"{prefix}_misclassifications.csv", index=False, encoding="utf-8-sig"
    )

    figure, axis = plt.subplots(figsize=(max(7, len(class_names) * 1.5), 6))
    ConfusionMatrixDisplay(matrix, display_labels=class_names).plot(
        ax=axis, cmap="Blues", colorbar=False, xticks_rotation=30
    )
    axis.set_title(f"{prefix.replace('_', ' ').title()} confusion matrix")
    figure.tight_layout()
    figure.savefig(output_dir / f"{prefix}_confusion_matrix.png", dpi=180)
    plt.close(figure)

    correct = int(results["correct"].sum())
    return {
        "correct": correct,
        "total": len(results),
        "accuracy": correct / len(results) if len(results) else None,
        "per_type": metrics,
        "confusion_matrix": matrix.tolist(),
        "misclassifications": results.loc[~results["correct"]].to_dict(orient="records"),
    }


def load_oracle_test_rows(category: str, class_names: list[str]):
    test_labels = pd.read_excel(TEST_LABELS_PATH, sheet_name="TEST Labels")
    if "type" not in test_labels.columns:
        return None, "TEST_113_labels.xlsx has no 'type' column"
    for column in ("filename", "category", "type"):
        test_labels[column] = test_labels[column].astype("string").str.strip()
    rows = test_labels.loc[test_labels["category"].eq(category)].copy()
    if rows["type"].isna().any():
        missing = rows.loc[rows["type"].isna(), "filename"].tolist()
        return None, "Missing test Type labels: " + ", ".join(missing)
    unknown = sorted(set(rows["type"]) - set(class_names))
    if unknown:
        return None, "Test Types are not represented by this model: " + ", ".join(unknown)
    return rows[["filename", "category", "type"]], None


def verify_no_test_overlap(retail_labels: pd.DataFrame):
    test_labels = pd.read_excel(TEST_LABELS_PATH, sheet_name="TEST Labels", usecols=["filename"])
    retail_names = set(retail_labels["filename"].str.casefold())
    test_names = set(test_labels["filename"].astype("string").str.strip().str.casefold())
    overlap = sorted(retail_names & test_names)
    if overlap:
        raise ValueError("Retail/test filename overlap: " + ", ".join(overlap))


def train_category(tf, labels: pd.DataFrame, image_index: dict[str, Path], category: str, config):
    slug = config["slug"]
    class_names = config["class_names"]
    rows = labels.loc[labels["category"].eq(category)].copy()
    observed = set(rows["type"])
    if observed != set(class_names):
        raise ValueError(
            f"Unexpected represented Types for {category}: observed={sorted(observed)}, "
            f"expected={sorted(class_names)}"
        )

    train_rows, validation_rows = train_test_split(
        rows,
        test_size=0.2,
        random_state=RANDOM_SEED,
        stratify=rows["type"],
    )
    train_rows = train_rows.reset_index(drop=True)
    validation_rows = validation_rows.reset_index(drop=True)
    output_dir = OUTPUT_ROOT / slug
    output_dir.mkdir(parents=True, exist_ok=True)

    train_counts = {name: int((train_rows["type"] == name).sum()) for name in class_names}
    validation_counts = {
        name: int((validation_rows["type"] == name).sum()) for name in class_names
    }
    manifest = pd.concat(
        [train_rows.assign(split="train"), validation_rows.assign(split="validation")],
        ignore_index=True,
    )
    manifest.to_csv(output_dir / "split_manifest.csv", index=False, encoding="utf-8-sig")
    (output_dir / CLASS_NAMES_FILENAME).write_text(
        json.dumps(class_names, indent=2), encoding="utf-8"
    )

    train_images, train_labels, _ = load_arrays(train_rows, image_index, class_names)
    validation_images, validation_labels, _ = load_arrays(
        validation_rows, image_index, class_names
    )
    train_dataset = make_dataset(tf, train_images, train_labels, training=True)
    validation_dataset = make_dataset(
        tf, validation_images, validation_labels, training=False
    )

    tf.keras.backend.clear_session()
    tf.keras.utils.set_random_seed(RANDOM_SEED)
    model = build_model(tf, len(class_names), slug)
    with (output_dir / "model_summary.txt").open("w", encoding="utf-8") as file:
        model.summary(print_fn=lambda line: file.write(line + "\n"))

    early_stopping = tf.keras.callbacks.EarlyStopping(
        monitor="val_loss", patience=3, restore_best_weights=True, verbose=1
    )
    checkpoint = tf.keras.callbacks.ModelCheckpoint(
        output_dir / MODEL_FILENAME,
        monitor="val_accuracy",
        mode="max",
        save_best_only=True,
        verbose=1,
    )
    print(f"\nTraining Type baseline: {category}")
    print(f"Class order: {class_names}")
    print(f"Train counts: {train_counts}")
    print(f"Validation counts: {validation_counts}")
    history = model.fit(
        train_dataset,
        validation_data=validation_dataset,
        epochs=EPOCHS,
        callbacks=[early_stopping, checkpoint],
    )

    history_values = {
        key: [float(value) for value in values] for key, values in history.history.items()
    }
    best_accuracy_epoch = int(np.argmax(history_values["val_accuracy"])) + 1
    best_loss_epoch = int(np.argmin(history_values["val_loss"])) + 1
    history_values.update(
        {
            "best_validation_accuracy": float(max(history_values["val_accuracy"])),
            "best_validation_accuracy_epoch": best_accuracy_epoch,
            "best_validation_loss": float(min(history_values["val_loss"])),
            "best_validation_loss_epoch": best_loss_epoch,
            "early_stopping_triggered": early_stopping.stopped_epoch > 0,
        }
    )
    (output_dir / "training_history.json").write_text(
        json.dumps(history_values, indent=2), encoding="utf-8"
    )
    save_plot(
        history_values["accuracy"],
        history_values["val_accuracy"],
        "Accuracy",
        output_dir / "training_validation_accuracy.png",
    )
    save_plot(
        history_values["loss"],
        history_values["val_loss"],
        "Loss",
        output_dir / "training_validation_loss.png",
    )

    best_model = tf.keras.models.load_model(output_dir / MODEL_FILENAME)
    validation_summary = evaluate_predictions(
        best_model,
        validation_images,
        validation_rows,
        class_names,
        output_dir,
        "validation",
    )

    oracle_rows, oracle_error = load_oracle_test_rows(category, class_names)
    if oracle_error:
        oracle_summary = {"status": "not_run", "reason": oracle_error}
    else:
        test_index = index_images(TEST_IMAGES_DIR)
        oracle_images, _, _ = load_arrays(oracle_rows, test_index, class_names)
        oracle_summary = {
            "status": "completed",
            **evaluate_predictions(
                best_model,
                oracle_images,
                oracle_rows,
                class_names,
                output_dir,
                "oracle_test",
            ),
        }
    (output_dir / "oracle_test_evaluation.json").write_text(
        json.dumps(oracle_summary, indent=2), encoding="utf-8"
    )

    summary = {
        "category": category,
        "class_order": class_names,
        "train_total": len(train_rows),
        "validation_total": len(validation_rows),
        "train_counts": train_counts,
        "validation_counts": validation_counts,
        "best_validation_accuracy": history_values["best_validation_accuracy"],
        "best_validation_loss": history_values["best_validation_loss"],
        "best_checkpoint_epoch": best_accuracy_epoch,
        "best_validation_loss_epoch": best_loss_epoch,
        "early_stopping_triggered": history_values["early_stopping_triggered"],
        "validation": validation_summary,
        "oracle_test": oracle_summary,
    }
    (output_dir / "summary.json").write_text(
        json.dumps(summary, indent=2), encoding="utf-8"
    )

    del model, best_model, train_dataset, validation_dataset
    del train_images, validation_images, train_labels, validation_labels
    gc.collect()
    return summary


def main():
    for path in (LABELS_PATH, RAW_IMAGES_DIR, TEST_LABELS_PATH, TEST_IMAGES_DIR):
        if not path.exists():
            raise FileNotFoundError(f"Required input not found: {path}")

    labels = load_retail_labels()
    verify_no_test_overlap(labels)
    image_index = index_images(RAW_IMAGES_DIR, ignore_root_unresolved=True)
    validate_image_layout(labels, image_index, RAW_IMAGES_DIR)
    relevant_rows = labels[labels["category"].isin(CATEGORY_CONFIG)]
    missing = sorted(
        filename
        for filename in relevant_rows["filename"]
        if filename.casefold() not in image_index
    )
    if missing:
        raise FileNotFoundError("Missing retail images: " + ", ".join(missing))

    import tensorflow as tf

    OUTPUT_ROOT.mkdir(parents=True, exist_ok=True)
    summaries = {}
    for category, config in CATEGORY_CONFIG.items():
        summaries[config["slug"]] = train_category(
            tf, labels, image_index, category, config
        )
    (OUTPUT_ROOT / "training_summary.json").write_text(
        json.dumps(summaries, indent=2), encoding="utf-8"
    )

    print("\nType baseline training complete")
    for slug, summary in summaries.items():
        print(
            f"{summary['category']}: train={summary['train_total']} "
            f"validation={summary['validation_total']} "
            f"best_val_accuracy={summary['best_validation_accuracy']:.6f} "
            f"best_val_loss={summary['best_validation_loss']:.6f} "
            f"checkpoint_epoch={summary['best_checkpoint_epoch']} "
            f"oracle_test={summary['oracle_test']['status']}"
        )
        print(f"  Saved: {OUTPUT_ROOT / slug / MODEL_FILENAME}")


if __name__ == "__main__":
    main()
