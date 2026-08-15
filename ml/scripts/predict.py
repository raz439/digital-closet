from pathlib import Path
import argparse
import json


ROOT = Path(__file__).resolve().parents[1]
MODEL_PATH = ROOT / "models" / "category_model.keras"
CLASS_NAMES_PATH = ROOT / "models" / "class_names.json"
IMAGE_SIZE = (224, 224)


def load_image(image_path):
    """Load one image and convert it to a model-ready batch."""
    import numpy as np
    from PIL import Image

    image = Image.open(image_path).convert("RGB")
    image = image.resize(IMAGE_SIZE)
    array = np.array(image, dtype=np.float32)
    return np.expand_dims(array, axis=0)


def main():
    parser = argparse.ArgumentParser(description="Predict a broad wardrobe category for one image.")
    parser.add_argument("image_path", help="Path to the clothing image")
    args = parser.parse_args()

    image_path = Path(args.image_path)
    if not image_path.exists():
        raise FileNotFoundError(f"Image not found: {image_path}")
    if not MODEL_PATH.exists() or not CLASS_NAMES_PATH.exists():
        raise FileNotFoundError("Train a model first with scripts/train.py")

    import tensorflow as tf

    # Load the trained model and class names saved during training.
    model = tf.keras.models.load_model(MODEL_PATH)
    with CLASS_NAMES_PATH.open("r", encoding="utf-8") as f:
        class_names = json.load(f)

    batch = load_image(image_path)
    predictions = model.predict(batch, verbose=0)[0]

    top_indices = predictions.argsort()[-3:][::-1]
    best_index = top_indices[0]

    print(f"Predicted category: {class_names[best_index]}")
    print(f"Confidence: {predictions[best_index]:.4f}")
    print("\nTop 3 predictions")
    print("-----------------")
    for index in top_indices:
        print(f"{class_names[index]}: {predictions[index]:.4f}")


if __name__ == "__main__":
    main()
