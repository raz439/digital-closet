"""Reusable inference wrapper for the canonical Digital Closet color pipeline."""

from __future__ import annotations

import base64
import binascii
from dataclasses import dataclass
import io
import os
from pathlib import Path
from typing import Any

import joblib
import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError
from scipy.ndimage import binary_erosion, maximum_filter, minimum_filter, sobel

import run_color_extraction_10 as base
import run_color_extraction_10_v2 as canonical


ROOT = Path(__file__).resolve().parents[1]
MODEL_DIR = ROOT / "models" / "color" / "rgb13_v2"
MODEL_PATH = MODEL_DIR / "color_rgb13_knn_v2.joblib"
THRESHOLDS_PATH = MODEL_DIR / "color_rgb13_thresholds_v2.json"
CLASS_NAMES_PATH = MODEL_DIR / "color_rgb13_class_names_v2.json"
MAX_IMAGE_SIDE = 768
RGB13_LABELS = [
    "White", "Beige", "Brown", "Black", "Gray", "Blue", "Green",
    "Yellow", "Orange", "Red", "Pink", "Purple", "Burgundy",
]
WEBSITE_COLOR_LABELS = set(RGB13_LABELS) | {"Gold", "Silver"}


@dataclass(frozen=True)
class MetallicDetection:
    label: str
    area_percent: float
    confidence: float
    mode: str
    evidence: dict[str, float]


def _percentile(values: np.ndarray, percentile: float) -> float:
    return float(np.percentile(values, percentile))


def detect_metallic_material(
    rgb_image: np.ndarray,
    hard_mask: np.ndarray,
) -> MetallicDetection | None:
    """Conservatively route foregrounds with both metallic color and reflection evidence."""
    lab_image = base.srgb_to_lab(rgb_image.reshape(-1, 3).astype(np.float64)).reshape(
        (*rgb_image.shape[:2], 3)
    )
    pixels = lab_image[hard_mask]
    lightness = pixels[:, 0]
    chroma = np.linalg.norm(pixels[:, 1:], axis=1)

    # Measure reflection behavior away from the silhouette boundary so white
    # backgrounds and cutout halos cannot supply the required contrast.
    interior = binary_erosion(hard_mask, iterations=3)
    if not np.any(interior):
        interior = hard_mask
    l_image = lab_image[:, :, 0]
    local_range = maximum_filter(l_image, size=5) - minimum_filter(l_image, size=5)
    local_gradient = np.hypot(sobel(l_image, axis=0), sobel(l_image, axis=1)) / 8.0
    interior_range = local_range[interior]
    interior_gradient = local_gradient[interior]

    l_p10 = _percentile(lightness, 10)
    l_median = _percentile(lightness, 50)
    l_p90 = _percentile(lightness, 90)
    lightness_range = l_p90 - l_p10
    chroma_p90 = _percentile(chroma, 90)
    local_range_gt_8 = float(np.mean(interior_range > 8) * 100)
    local_range_gt_15 = float(np.mean(interior_range > 15) * 100)
    gradient_gt_6 = float(np.mean(interior_gradient > 6) * 100)

    silver_compatible = (
        (pixels[:, 0] >= 25)
        & (pixels[:, 0] <= 94)
        & (chroma <= 12)
    )
    silver_area = float(np.mean(silver_compatible) * 100)
    silver_sparkle = (
        silver_area >= 80
        and 75 <= l_median <= 85
        and l_p10 <= 70
        and lightness_range >= 20
        and local_range_gt_15 >= 50
        and gradient_gt_6 >= 20
    )
    silver_smooth_sheen = (
        silver_area >= 80
        and 50 <= l_median <= 70
        and chroma_p90 <= 6
        and 20 <= lightness_range <= 35
        and 10 <= local_range_gt_15 <= 40
        and gradient_gt_6 <= 8
    )
    if silver_sparkle or silver_smooth_sheen:
        mode = "dense_sparkle" if silver_sparkle else "smooth_broad_sheen"
        confidence = min(0.99, 0.82 + 0.17 * min(1.0, (silver_area - 80) / 20))
        return MetallicDetection(
            label="Silver",
            area_percent=silver_area,
            confidence=confidence,
            mode=mode,
            evidence={
                "compatible_area_percent": silver_area,
                "l_p10": l_p10,
                "l_median": l_median,
                "l_p90_minus_p10": lightness_range,
                "chroma_p90": chroma_p90,
                "local_range_gt_15_percent": local_range_gt_15,
                "gradient_gt_6_percent": gradient_gt_6,
            },
        )

    gold_compatible = (
        (pixels[:, 0] >= 20)
        & (pixels[:, 0] <= 98)
        & (pixels[:, 1] >= -3)
        & (pixels[:, 1] <= 30)
        & (pixels[:, 2] >= 14)
        & (pixels[:, 2] <= 65)
        & (chroma >= 16)
    )
    gold_area = float(np.mean(gold_compatible) * 100)
    if (
        gold_area >= 45
        and l_median >= 65
        and lightness_range >= 22
        and local_range_gt_8 >= 40
        and gradient_gt_6 >= 10
    ):
        confidence = min(0.99, 0.78 + 0.21 * min(1.0, (gold_area - 45) / 40))
        return MetallicDetection(
            label="Gold",
            area_percent=gold_area,
            confidence=confidence,
            mode="warm_reflective",
            evidence={
                "compatible_area_percent": gold_area,
                "l_median": l_median,
                "l_p90_minus_p10": lightness_range,
                "local_range_gt_8_percent": local_range_gt_8,
                "gradient_gt_6_percent": gradient_gt_6,
            },
        )

    return None


def decode_image_data_url(image_data_url: str) -> Image.Image:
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
        with Image.open(io.BytesIO(image_bytes)) as source:
            if source.format != expected_format:
                raise ValueError(f"Decoded image is not a valid {expected_format}")
            source.load()
            image = ImageOps.exif_transpose(source).convert("RGBA")
    except (UnidentifiedImageError, OSError) as error:
        raise ValueError("Image could not be decoded") from error

    scale = min(1.0, MAX_IMAGE_SIDE / max(image.size))
    if scale < 1:
        image = image.resize(
            (round(image.width * scale), round(image.height * scale)),
            Image.Resampling.LANCZOS,
        )
    return image


class CanonicalColorPredictor:
    """Run the frozen RGB13 mapper and the canonical aggregation/output rules."""

    def __init__(self) -> None:
        import json

        for path in (MODEL_PATH, THRESHOLDS_PATH, CLASS_NAMES_PATH):
            if not path.is_file():
                raise FileNotFoundError(f"Color model artifact not found: {path}")

        labels = json.loads(CLASS_NAMES_PATH.read_text(encoding="utf-8"))
        if labels != RGB13_LABELS:
            raise RuntimeError(f"Unexpected RGB13 class order: {labels}")

        self.mapper: dict[str, Any] = joblib.load(MODEL_PATH)
        threshold_data = json.loads(THRESHOLDS_PATH.read_text(encoding="utf-8"))
        self.thresholds = np.asarray([threshold_data["knn"][label] for label in labels])
        if self.mapper.get("labels") != labels or self.mapper.get("k") != 9:
            raise RuntimeError("Unexpected frozen RGB13 mapper configuration")

        # The canonical module inherits a legacy RGB14 label global. Bind both
        # modules to the frozen RGB13 ordering before invoking shared functions.
        base.LABELS = labels
        canonical.LABELS = labels
        self._rembg_session: Any = None

    def _foreground_mask(self, image: Image.Image) -> np.ndarray:
        alpha = np.asarray(image.getchannel("A"), dtype=np.float32) / 255.0
        has_transparent_background = bool(np.any(alpha < 0.05) and np.any(alpha >= 0.8))
        if has_transparent_background:
            hard_mask, _ = canonical.adaptive_mask(alpha)
            return hard_mask

        # Opaque fallback inputs still use the exact canonical BiRefNet mask.
        from rembg import new_session, remove

        if self._rembg_session is None:
            os.environ["U2NET_HOME"] = str(canonical.MODEL_CACHE.resolve())
            self._rembg_session = new_session("birefnet-general")
        rgb_image = image.convert("RGB")
        mask_image = remove(
            rgb_image,
            session=self._rembg_session,
            only_mask=True,
            post_process_mask=False,
        )
        soft_mask = np.asarray(mask_image.convert("L"), dtype=np.float32) / 255.0
        hard_mask, _ = canonical.adaptive_mask(soft_mask)
        return hard_mask

    def predict(self, image_data_url: str) -> list[str]:
        image = decode_image_data_url(image_data_url)
        hard_mask = self._foreground_mask(image)
        if int(hard_mask.sum()) < 100:
            raise ValueError("Image does not contain enough foreground garment pixels")

        rgb_image = np.asarray(image.convert("RGB"))
        rgb_pixels = rgb_image[hard_mask].astype(np.float64)
        lab_pixels = base.srgb_to_lab(rgb_pixels)
        clusters = base.cluster_foreground(rgb_pixels, lab_pixels)
        for cluster in clusters:
            canonical.predict_and_allocate(cluster, self.mapper, self.thresholds)
        areas, representatives, _ = canonical.aggregate_official_areas(clusters, self.mapper)
        colors = canonical.outputs_at_threshold(areas, representatives, 15)
        metallic = detect_metallic_material(rgb_image, hard_mask)
        if metallic is not None:
            # This mirrors the existing benchmark material route: once the
            # foreground itself is confidently metallic, RGB13 fabric aliases
            # such as Beige/Yellow or Gray/White are replaced by the material.
            colors = [metallic.label]

        if not colors or any(color not in WEBSITE_COLOR_LABELS for color in colors):
            raise ValueError("Color pipeline did not produce valid website colors")
        return colors
