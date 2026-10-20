"""Serve the local wardrobe category and canonical color models on localhost."""

from __future__ import annotations

import base64
import binascii
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
from pathlib import Path
import socket
import threading
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
MODEL_PATH = ROOT / "models" / "category_model.keras"
CLASS_NAMES_PATH = ROOT / "models" / "class_names.json"
HOST = "127.0.0.1"
PORT = 8000
IMAGE_SIZE = (224, 224)
MAX_REQUEST_BYTES = 10 * 1024 * 1024
CATEGORY_PREDICTION_PATH = "/api/category-prediction"
COLOR_PREDICTION_PATH = "/api/color-prediction"


def is_port_in_use() -> bool:
    try:
        with socket.create_connection((HOST, PORT), timeout=0.25):
            return True
    except OSError:
        return False


def load_model_assets() -> tuple[Any, list[str]]:
    global np, Image, UnidentifiedImageError

    import numpy as np
    from PIL import Image, UnidentifiedImageError
    import tensorflow as tf

    if not MODEL_PATH.is_file():
        raise FileNotFoundError(f"Baseline model not found: {MODEL_PATH}")
    if not CLASS_NAMES_PATH.is_file():
        raise FileNotFoundError(f"Class names not found: {CLASS_NAMES_PATH}")

    model = tf.keras.models.load_model(MODEL_PATH)
    with CLASS_NAMES_PATH.open("r", encoding="utf-8") as file:
        class_names = json.load(file)

    if not isinstance(class_names, list) or not class_names or not all(
        isinstance(name, str) and name for name in class_names
    ):
        raise ValueError("class_names.json must contain a non-empty list of class labels")

    output_size = model.output_shape[-1]
    if output_size != len(class_names):
        raise ValueError(
            f"Model has {output_size} outputs but class_names.json has {len(class_names)} labels"
        )

    return model, class_names


MODEL: Any = None
CLASS_NAMES: list[str] = []
PREDICTION_LOCK = threading.Lock()
COLOR_PREDICTOR: Any = None
COLOR_PREDICTION_LOCK = threading.RLock()


def get_color_predictor() -> Any:
    global COLOR_PREDICTOR

    if COLOR_PREDICTOR is None:
        from color_prediction_service import CanonicalColorPredictor

        COLOR_PREDICTOR = CanonicalColorPredictor()
    return COLOR_PREDICTOR


def image_data_url_to_batch(image_data_url: str) -> np.ndarray:
    if not isinstance(image_data_url, str):
        raise ValueError("'image' must be a JPEG or PNG data URL")

    header, separator, encoded = image_data_url.partition(",")
    accepted_formats = {
        "data:image/jpeg;base64": "JPEG",
        "data:image/jpg;base64": "JPEG",
        "data:image/png;base64": "PNG",
    }
    expected_format = accepted_formats.get(header.lower())
    if not separator or expected_format is None:
        raise ValueError("'image' must be a base64-encoded JPEG or PNG data URL")

    try:
        image_bytes = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError) as error:
        raise ValueError("Image data contains invalid base64") from error

    if not image_bytes:
        raise ValueError("Image data is empty")

    try:
        with Image.open(io.BytesIO(image_bytes)) as image:
            if image.format != expected_format:
                raise ValueError(f"Decoded image is not a valid {expected_format}")
            image.load()
            rgb_image = image.convert("RGB").resize(IMAGE_SIZE)
            image_array = np.asarray(rgb_image, dtype=np.float32)
    except (UnidentifiedImageError, OSError) as error:
        raise ValueError("Image could not be decoded") from error

    return np.expand_dims(image_array, axis=0)


class CategoryPredictionHandler(BaseHTTPRequestHandler):
    server_version = "DigitalClosetInferenceServer/1.1"

    def do_POST(self) -> None:
        if self.path not in {CATEGORY_PREDICTION_PATH, COLOR_PREDICTION_PATH}:
            self.send_json(404, {"error": "Endpoint not found"})
            return

        content_type = self.headers.get("Content-Type", "").split(";", 1)[0].strip().lower()
        if content_type != "application/json":
            self.send_json(415, {"error": "Content-Type must be application/json"})
            return

        raw_content_length = self.headers.get("Content-Length")
        try:
            content_length = int(raw_content_length or "")
        except ValueError:
            self.send_json(400, {"error": "A valid Content-Length header is required"})
            return

        if content_length <= 0:
            self.send_json(400, {"error": "Request body is empty"})
            return
        if content_length > MAX_REQUEST_BYTES:
            self.send_json(413, {"error": "Request exceeds the 10 MB size limit"})
            return

        try:
            payload = json.loads(self.rfile.read(content_length))
        except (json.JSONDecodeError, UnicodeDecodeError):
            self.send_json(400, {"error": "Request body must be valid JSON"})
            return

        if not isinstance(payload, dict):
            self.send_json(400, {"error": "Request body must be a JSON object"})
            return

        if self.path == CATEGORY_PREDICTION_PATH:
            self.predict_category(payload)
        else:
            self.predict_colors(payload)

    def predict_category(self, payload: dict[str, Any]) -> None:
        try:
            batch = image_data_url_to_batch(payload.get("image"))
            with PREDICTION_LOCK:
                predictions = np.asarray(MODEL.predict(batch, verbose=0))[0]
            best_index = int(np.argmax(predictions))
            self.send_json(200, {
                "category": CLASS_NAMES[best_index],
                "confidence": float(predictions[best_index]),
            })
        except ValueError as error:
            self.send_json(400, {"error": str(error)})
        except Exception as error:
            print(f"Category prediction failed: {error}")
            self.send_json(500, {"error": "Category prediction failed"})

    def predict_colors(self, payload: dict[str, Any]) -> None:
        try:
            with COLOR_PREDICTION_LOCK:
                colors = get_color_predictor().predict(payload.get("image"))
            self.send_json(200, {"colors": colors})
        except ValueError as error:
            self.send_json(400, {"error": str(error)})
        except Exception as error:
            print(f"Color prediction failed: {error}")
            self.send_json(500, {"error": "Color prediction failed"})

    def send_json(self, status: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format: str, *args: Any) -> None:
        print(f"[{self.log_date_time_string()}] {format % args}")


def main() -> None:
    global MODEL, CLASS_NAMES

    if is_port_in_use():
        print(f"Category inference service is already running on port {PORT}.")
        return

    MODEL, CLASS_NAMES = load_model_assets()
    server = ThreadingHTTPServer((HOST, PORT), CategoryPredictionHandler)
    print(f"Loaded baseline model: {MODEL_PATH}")
    print(f"Loaded class order: {CLASS_NAMES}")
    print(f"Category inference: http://{HOST}:{PORT}{CATEGORY_PREDICTION_PATH}")
    print(f"Color inference: http://{HOST}:{PORT}{COLOR_PREDICTION_PATH}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping category inference service.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
