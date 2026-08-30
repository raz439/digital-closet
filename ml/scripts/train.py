from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from sklearn.metrics import ConfusionMatrixDisplay, classification_report, confusion_matrix


ROOT = Path(__file__).resolve().parents[1]
TRAIN_DIR = ROOT / "dataset" / "processed" / "train"
VAL_DIR = ROOT / "dataset" / "processed" / "val"
MODELS_DIR = ROOT / "models"
MODEL_PATH = MODELS_DIR / "category_model.keras"
CLASS_NAMES_PATH = MODELS_DIR / "class_names.json"
MODEL_SUMMARY_PATH = MODELS_DIR / "category_model_summary.txt"
HISTORY_PATH = MODELS_DIR / "training_history.json"
ACCURACY_PLOT_PATH = MODELS_DIR / "training_validation_accuracy.png"
LOSS_PLOT_PATH = MODELS_DIR / "training_validation_loss.png"
CONFUSION_MATRIX_PATH = MODELS_DIR / "validation_confusion_matrix.png"
CLASS_METRICS_PATH = MODELS_DIR / "validation_per_category_metrics.json"

IMAGE_SIZE = (224, 224)
BATCH_SIZE = 32
EPOCHS = 15
RANDOM_SEED = 42
EXPECTED_CLASS_COUNT = 8


def save_line_plot(train_values, val_values, ylabel, output_path):
    epochs = range(1, len(train_values) + 1)
    plt.figure(figsize=(8, 5))
    plt.plot(epochs, train_values, marker="o", label=f"Training {ylabel.lower()}")
    plt.plot(epochs, val_values, marker="o", label=f"Validation {ylabel.lower()}")
    plt.xlabel("Epoch")
    plt.ylabel(ylabel)
    plt.title(f"Training and validation {ylabel.lower()}")
    plt.xticks(list(epochs))
    plt.grid(alpha=0.25)
    plt.legend()
    plt.tight_layout()
    plt.savefig(output_path, dpi=160)
    plt.close()


def save_validation_metrics(model, val_ds, class_names):
    y_true = np.concatenate([labels.numpy() for _, labels in val_ds])
    probabilities = model.predict(val_ds, verbose=1)
    y_pred = probabilities.argmax(axis=1)

    matrix = confusion_matrix(
        y_true, y_pred, labels=np.arange(len(class_names))
    )
    figure, axis = plt.subplots(figsize=(11, 9))
    ConfusionMatrixDisplay(matrix, display_labels=class_names).plot(
        ax=axis, cmap="Blues", colorbar=False, xticks_rotation=35
    )
    axis.set_title("Validation confusion matrix")
    figure.tight_layout()
    figure.savefig(CONFUSION_MATRIX_PATH, dpi=180)
    plt.close(figure)

    report = classification_report(
        y_true,
        y_pred,
        labels=np.arange(len(class_names)),
        target_names=class_names,
        output_dict=True,
        zero_division=0,
    )
    per_category = {
        class_name: {
            "precision": report[class_name]["precision"],
            "recall": report[class_name]["recall"],
            "f1_score": report[class_name]["f1-score"],
            "support": int(report[class_name]["support"]),
        }
        for class_name in class_names
    }
    CLASS_METRICS_PATH.write_text(
        json.dumps(per_category, indent=2), encoding="utf-8"
    )
    return per_category


def main():
    if not TRAIN_DIR.is_dir() or not VAL_DIR.is_dir():
        raise FileNotFoundError("Run scripts/prepare_dataset.py before training.")

    import tensorflow as tf

    tf.keras.utils.set_random_seed(RANDOM_SEED)
    MODELS_DIR.mkdir(parents=True, exist_ok=True)

    train_ds = tf.keras.utils.image_dataset_from_directory(
        TRAIN_DIR,
        image_size=IMAGE_SIZE,
        batch_size=BATCH_SIZE,
        label_mode="int",
        shuffle=True,
        seed=RANDOM_SEED,
    )
    val_ds = tf.keras.utils.image_dataset_from_directory(
        VAL_DIR,
        image_size=IMAGE_SIZE,
        batch_size=BATCH_SIZE,
        label_mode="int",
        shuffle=False,
    )
    class_names = train_ds.class_names
    if class_names != val_ds.class_names:
        raise ValueError("Train and validation class orders do not match.")
    if len(class_names) != EXPECTED_CLASS_COUNT:
        raise ValueError(
            f"Expected {EXPECTED_CLASS_COUNT} classes, found {len(class_names)}: "
            + ", ".join(class_names)
        )

    CLASS_NAMES_PATH.write_text(
        json.dumps(class_names, indent=2), encoding="utf-8"
    )
    train_ds = train_ds.prefetch(tf.data.AUTOTUNE)
    val_ds = val_ds.prefetch(tf.data.AUTOTUNE)

    augmentation = tf.keras.Sequential(
        [
            tf.keras.layers.RandomFlip("horizontal", seed=RANDOM_SEED),
            tf.keras.layers.RandomRotation(0.03, seed=RANDOM_SEED),
            tf.keras.layers.RandomZoom(0.08, seed=RANDOM_SEED),
            tf.keras.layers.RandomTranslation(0.05, 0.05, seed=RANDOM_SEED),
        ],
        name="light_augmentation",
    )
    base_model = tf.keras.applications.MobileNetV2(
        input_shape=IMAGE_SIZE + (3,),
        include_top=False,
        weights="imagenet",
    )
    base_model.trainable = False

    inputs = tf.keras.Input(shape=IMAGE_SIZE + (3,), name="image")
    x = augmentation(inputs)
    x = tf.keras.applications.mobilenet_v2.preprocess_input(x)
    x = base_model(x, training=False)
    x = tf.keras.layers.GlobalAveragePooling2D(name="global_average_pooling")(x)
    x = tf.keras.layers.Dropout(0.2, name="dropout")(x)
    outputs = tf.keras.layers.Dense(
        len(class_names), activation="softmax", name="category_predictions"
    )(x)
    model = tf.keras.Model(inputs, outputs, name="digital_closet_category_classifier")
    model.compile(
        optimizer=tf.keras.optimizers.Adam(),
        loss="sparse_categorical_crossentropy",
        metrics=["accuracy"],
    )
    with MODEL_SUMMARY_PATH.open("w", encoding="utf-8") as summary_file:
        model.summary(print_fn=lambda line: summary_file.write(line + "\n"))
    model.summary()

    early_stopping = tf.keras.callbacks.EarlyStopping(
        monitor="val_loss",
        patience=3,
        restore_best_weights=True,
        verbose=1,
    )
    checkpoint = tf.keras.callbacks.ModelCheckpoint(
        MODEL_PATH,
        monitor="val_accuracy",
        mode="max",
        save_best_only=True,
        verbose=1,
    )
    history = model.fit(
        train_ds,
        validation_data=val_ds,
        epochs=EPOCHS,
        callbacks=[early_stopping, checkpoint],
    )

    history_values = {
        key: [float(value) for value in values]
        for key, values in history.history.items()
    }
    best_accuracy_epoch = int(np.argmax(history_values["val_accuracy"])) + 1
    best_loss_epoch = int(np.argmin(history_values["val_loss"])) + 1
    history_values["best_validation_accuracy"] = max(history_values["val_accuracy"])
    history_values["best_validation_accuracy_epoch"] = best_accuracy_epoch
    history_values["best_validation_loss"] = min(history_values["val_loss"])
    history_values["best_validation_loss_epoch"] = best_loss_epoch
    history_values["early_stopping_triggered"] = early_stopping.stopped_epoch > 0
    HISTORY_PATH.write_text(json.dumps(history_values, indent=2), encoding="utf-8")

    save_line_plot(
        history_values["accuracy"],
        history_values["val_accuracy"],
        "Accuracy",
        ACCURACY_PLOT_PATH,
    )
    save_line_plot(
        history_values["loss"],
        history_values["val_loss"],
        "Loss",
        LOSS_PLOT_PATH,
    )

    best_model = tf.keras.models.load_model(MODEL_PATH)
    per_category = save_validation_metrics(best_model, val_ds, class_names)

    print("\nBaseline training summary")
    print("-------------------------")
    print("Class order: " + " | ".join(class_names))
    for epoch, (train_accuracy, validation_accuracy) in enumerate(
        zip(history_values["accuracy"], history_values["val_accuracy"]), start=1
    ):
        print(
            f"Epoch {epoch}: train_accuracy={train_accuracy:.6f} "
            f"val_accuracy={validation_accuracy:.6f}"
        )
    print(f"Best validation accuracy: {history_values['best_validation_accuracy']:.6f}")
    print(f"Best validation loss: {history_values['best_validation_loss']:.6f}")
    print(f"Best model saved at epoch: {best_accuracy_epoch}")
    print(f"Early stopping triggered: {history_values['early_stopping_triggered']}")
    print("Per-category validation metrics:")
    for class_name, metrics in per_category.items():
        print(
            f"  {class_name}: precision={metrics['precision']:.6f} "
            f"recall={metrics['recall']:.6f} f1={metrics['f1_score']:.6f}"
        )
    print(f"Saved model: {MODEL_PATH}")
    print(f"Saved class names: {CLASS_NAMES_PATH}")


if __name__ == "__main__":
    main()
