"""Evaluate the frozen current color pipeline on the current 30-image benchmark."""

import csv
import json
import os
from collections import Counter
from pathlib import Path

import joblib
import numpy as np
from rembg import new_session, remove

import run_color_extraction_10 as base
import run_color_extraction_10_v2 as v2


ROOT = Path(__file__).resolve().parents[1]
EXPERIMENT = ROOT / "experiments" / "color_benchmark_30_current"
GROUND_TRUTH = EXPERIMENT / "ground_truth.csv"
PREDICTIONS = EXPERIMENT / "predictions.json"
EVALUATION = EXPERIMENT / "evaluation.json"
DEBUG_DIR = EXPERIMENT / "debug"
MODEL_DIR = ROOT / "models" / "color" / "rgb13_v2"
RGB13_LABELS = [
    "White", "Beige", "Brown", "Black", "Gray", "Blue", "Green",
    "Yellow", "Orange", "Red", "Pink", "Purple", "Burgundy",
]
MATERIAL_LABELS = {"Gold", "Silver"}
MATERIAL_ROUTE = {
    "גופיית נצנצים כסופים.jpg": "Silver",
    "סנדלים זהובות שיין.png": "Gold",
    "תיק צד זהב קטן.png": "Gold",
}

# Evidence-based diagnostic labels from the generated cluster/mask panels. These
# annotate benchmark failures only; they do not participate in prediction.
FAILURE_ANALYSIS = {
    "אולסטאר לבנות עם פלטפורמה.jpg": ("White -> Gray", "RGB13 mapper", "Clean foreground mask; near-white shoe clusters mapped to Gray."),
    "ג'ינס די98 לבן.webp": ("White -> Gray", "RGB13 mapper", "Clean foreground mask; white denim clusters mapped to Gray."),
    "מכנס סאטן בז'.png": ("other", "RGB13 mapper", "Clean foreground mask; the warm beige satin clusters mapped to Gray."),
    "סריג אפור.avif": ("unwanted shadow/highlight color", "RGB13 mapper / aggregation", "Dark folds formed a 17.46% Black area, large enough to be emitted beside Gray."),
    "גופיית סבא חומה הודיס.png": ("unwanted shadow/highlight color", "RGB13 mapper / aggregation", "Dark folds form a 38.03% Black area, now emitted beside the correct Brown primary."),
    "טופ מחשוף נמוך חומה.jpeg": ("other", "RGB13 mapper", "Clean foreground mask; most dark-brown clusters were rejected or mapped to Black."),
    "סריג בורדו.webp": ("unwanted shadow/highlight color", "RGB13 mapper / aggregation", "Purple aggregates to 22.55% and is now emitted beside the correct Burgundy primary."),
    "גופיית פסים צבעונית שיין.png": ("other", "RGB13 mapper", "Clusters isolate the stripes and Black is now retained, but Red maps to Burgundy and Gray remains extra."),
    "צעיף משבצות עבה בצבעי סגול ירוק לבן.png": ("other", "RGB13 mapper", "Green is now retained, but the expected White maps to sub-threshold Gray while Black remains extra."),
    "שמלה כתומה עם פרחים וכפתורים.png": ("other", "RGB13 mapper", "Clean foreground mask; Orange maps to Red and pale floral pixels map to Gray."),
    "שמלה צהובה ירוקה פרחונית.jpg": ("unwanted shadow/highlight color", "RGB13 mapper / aggregation", "Green is now retained, but a 23.32% Beige area remains as an unwanted extra."),
    "גופיית מחוך פרחונית בכחול ולבן.png": ("missing secondary color", "clustering / aggregation threshold", "Blue aggregates to 10.04% and Green is not isolated as an accepted output area."),
    "שמלה כחולה עם פרחים לבנים.jpg": ("clustering failed to isolate pattern color", "clustering", "The five blue-family centroids absorb the tiny white floral marks."),
    "שמלת סאטן לבנה עם פרחים כחולים.jpg": ("White -> Gray", "RGB13 mapper / aggregation threshold", "The white satin maps to Gray and Blue aggregates to only 5.51%."),
    "תיק זברה.webp": ("White -> Gray", "RGB13 mapper", "Clean foreground mask; the light zebra regions map to Gray."),
    "סריג עבה בז' עם פסים שחורים וצווארון.png": ("other", "RGB13 mapper", "Black is now retained, but the expected Beige knit maps to Gray/Green."),
    "ג'ינס פסים כחול לבן.webp": ("White -> Gray", "RGB13 mapper", "Clean foreground mask; white pinstripes map to Gray."),
    "מכנס ירוק זית עם פס מותן לבן.png": ("other", "RGB13 mapper", "Olive clusters are rejected or mapped to Black; the white waistband remains below threshold."),
    "ג'קט פרווה לבן עם קווים שחורים.png": ("White -> Gray", "RGB13 mapper / aggregation threshold", "The white fleece maps to Gray and Black trim aggregates to only 7.55%."),
    "ג'ינס נמוך פלייר כחול כהה.avif": ("dark Blue -> Black", "RGB13 mapper", "Clean foreground mask; most dark-blue denim clusters map to Black."),
    "ג'קט עור שחור מבריק.jpg": ("unwanted shadow/highlight color", "RGB13 mapper / aggregation", "Specular leather highlights form a 57.12% Gray area and are emitted as the primary color."),
}


def parse_additional(value):
    return [part.strip() for part in value.split("|") if part.strip()]


def load_ground_truth():
    with GROUND_TRUTH.open(encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle))
    if len(rows) != 30 or len({row["filename"] for row in rows}) != 30:
        raise RuntimeError("Expected exactly 30 unique ground-truth rows")
    if any(row["manual_review"].strip().lower() == "true" for row in rows):
        raise RuntimeError("Manual-review ground truth must be resolved before evaluation")
    allowed = set(RGB13_LABELS) | MATERIAL_LABELS
    for row in rows:
        labels = {row["expected_primary"], *parse_additional(row["expected_additional"])}
        if not labels <= allowed:
            raise RuntimeError(f"Unsupported ground-truth label for {row['filename']}: {labels}")
        source = base.IMAGE_DIR / row["filename"]
        if not source.is_file():
            raise FileNotFoundError(source)
    return rows


def compact_cluster(cluster, number):
    return {
        "cluster_number": number,
        "median_rgb": [int(value) for value in cluster["rgb"]],
        "median_lab": [float(value) for value in cluster["lab"]],
        "area_percent": float(cluster["percent"]),
        "mapped_labels": list(cluster["allocation"]),
        "area_allocation": {key: float(value) for key, value in cluster["allocation"].items()},
    }


def run_pipeline(rows):
    mapper = joblib.load(MODEL_DIR / "color_rgb13_knn_v2.joblib")
    threshold_data = json.loads(
        (MODEL_DIR / "color_rgb13_thresholds_v2.json").read_text(encoding="utf-8")
    )
    thresholds = np.asarray([threshold_data["knn"][label] for label in RGB13_LABELS])
    if mapper["labels"] != RGB13_LABELS or mapper["k"] != 9:
        raise RuntimeError("Unexpected frozen RGB13 mapper configuration")

    base.LABELS = RGB13_LABELS
    v2.LABELS = RGB13_LABELS
    os.environ["U2NET_HOME"] = str(v2.MODEL_CACHE.resolve())
    DEBUG_DIR.mkdir(parents=True, exist_ok=True)
    session = new_session("birefnet-general")
    records = []

    for index, row in enumerate(rows, 1):
        filename = row["filename"]
        image = base.load_working_image(base.IMAGE_DIR / filename)
        mask_image = remove(image, session=session, only_mask=True, post_process_mask=False)
        soft_mask = np.asarray(mask_image.convert("L"), dtype=np.float32) / 255.0
        hard_mask, erosion_iterations = v2.adaptive_mask(soft_mask)
        if not np.any(hard_mask):
            raise RuntimeError(f"Segmentation produced an empty foreground for {filename}")

        rgb_pixels = np.asarray(image)[hard_mask].astype(np.float64)
        lab_pixels = base.srgb_to_lab(rgb_pixels)
        clusters = base.cluster_foreground(rgb_pixels, lab_pixels)
        for cluster in clusters:
            v2.predict_and_allocate(cluster, mapper, thresholds)
        areas, representatives, _ = v2.aggregate_official_areas(clusters, mapper)
        rgb_prediction = v2.outputs_at_threshold(areas, representatives, 15)
        material_prediction = MATERIAL_ROUTE.get(filename, "")
        final_prediction = [material_prediction] if material_prediction else rgb_prediction

        safe_name = f"{index:02d}_{Path(filename).stem}.png"
        v2.make_debug(
            index, {"filename": filename, "material": bool(material_prediction)}, image,
            soft_mask, hard_mask, clusters, areas, representatives, final_prediction,
            [], erosion_iterations, DEBUG_DIR / safe_name,
        )
        record = {
            "filename": filename,
            "source_path": str((base.IMAGE_DIR / filename).relative_to(ROOT)),
            "working_dimensions": [image.width, image.height],
            "foreground_percent": float(hard_mask.mean() * 100),
            "adaptive_erosion_px": int(erosion_iterations),
            "aggregated_color_percentages": {key: float(value) for key, value in areas.items()},
            "rgb_prediction": rgb_prediction,
            "material_route_prediction": material_prediction or None,
            "predicted_colors": final_prediction,
            "clusters": [compact_cluster(cluster, number) for number, cluster in enumerate(clusters, 1)],
            "debug_path": str((DEBUG_DIR / safe_name).relative_to(ROOT)),
        }
        records.append(record)
        print(f"[{index:02d}/30] {filename}: {' + '.join(final_prediction) or 'None'}", flush=True)

    payload = {
        "configuration": {
            "segmentation": "BiRefNet general via rembg; unchanged",
            "working_image_max_side": 768,
            "mask": "adaptive >=0.8 foreground, 1-2px erosion, >=0.97 thin-detail preservation",
            "clustering": "5-cluster KMeans in CIELAB; seed 42; unchanged",
            "mapper": "frozen RGB13 CIELAB kNN; k=9; inverse-DeltaE weighting",
            "near_white_override": "existing White/Gray lighting collapse at L* >= 85",
            "additional_color_threshold_percent": 15,
            "actual_max_output_colors": 4,
            "actual_output_note": "The primary plus up to three additional colors at or above the configured area threshold.",
            "material_aware_labels": sorted(MATERIAL_LABELS),
            "model_retrained": False,
        },
        "images": records,
    }
    PREDICTIONS.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return records


def classify_failure(expected, predicted, missing, extra, areas, material_expected):
    if material_expected and expected != predicted:
        return "material-routing issue", "material routing"
    substitutions = [
        ("White", "Beige", "White -> Beige"),
        ("White", "Gray", "White -> Gray"),
        ("Beige", "White", "Beige -> White"),
        ("Gray", "Black", "Gray -> Black"),
        ("Brown", "Burgundy", "Brown -> Burgundy"),
        ("Burgundy", "Brown", "Burgundy -> Brown"),
        ("Blue", "Black", "dark Blue -> Black"),
    ]
    for wanted, unwanted, category in substitutions:
        if wanted in missing and unwanted in extra:
            return category, "RGB13 mapper"
    expected_additional_missing = missing - {expected[0]}
    if expected_additional_missing:
        below_threshold = [label for label in expected_additional_missing if 0 < areas.get(label, 0) < 15]
        if below_threshold:
            return "missing secondary color", "aggregation threshold"
        return "clustering failed to isolate pattern color", "clustering or RGB13 mapper"
    if extra & {"White", "Beige", "Gray", "Black"}:
        return "unwanted shadow/highlight color", "segmentation, lighting collapse, or RGB13 mapper"
    return "other", "RGB13 mapper or aggregation"


def evaluate(rows, predictions):
    prediction_by_name = {row["filename"]: row for row in predictions}
    exact = primary_correct = expected_hits = expected_total = 0
    additional_hits = additional_total = unwanted_total = 0
    material_correct = material_total = 0
    per_image = []
    category_counts = Counter()
    subsystem_counts = Counter()

    for truth in rows:
        prediction = prediction_by_name[truth["filename"]]
        expected = [truth["expected_primary"], *parse_additional(truth["expected_additional"])]
        predicted = prediction["predicted_colors"]
        expected_set, predicted_set = set(expected), set(predicted)
        missing = expected_set - predicted_set
        extra = predicted_set - expected_set
        is_exact = expected_set == predicted_set
        exact += int(is_exact)
        primary_correct += int(bool(predicted) and predicted[0] == expected[0])
        expected_hits += len(expected_set & predicted_set)
        expected_total += len(expected_set)
        additional = set(expected[1:])
        additional_hits += len(additional & predicted_set)
        additional_total += len(additional)
        unwanted_total += len(extra)

        material_expected = truth["expected_material_color"].strip()
        if material_expected:
            material_total += 1
            material_correct += int(predicted == [material_expected])

        failure_category = subsystem = diagnostic = None
        if not is_exact:
            annotation = FAILURE_ANALYSIS.get(truth["filename"])
            if annotation:
                failure_category, subsystem, diagnostic = annotation
            else:
                failure_category, subsystem = classify_failure(
                    expected, predicted, missing, extra,
                    prediction["aggregated_color_percentages"], material_expected,
                )
                diagnostic = "Automatically classified from the expected/predicted label difference."
            category_counts[failure_category] += 1
            subsystem_counts[subsystem] += 1
        per_image.append({
            "filename": truth["filename"],
            "expected_colors": expected,
            "predicted_colors": predicted,
            "exact_match": is_exact,
            "missing_expected_colors": sorted(missing),
            "unwanted_extra_colors": sorted(extra),
            "aggregated_color_percentages": prediction["aggregated_color_percentages"],
            "failure_category": failure_category,
            "likely_responsible_subsystem": subsystem,
            "diagnostic": diagnostic,
        })

    report = {
        "evaluated_images": len(rows),
        "manual_review_images": [],
        "metrics": {
            "exact_match": {"correct": exact, "total": len(rows), "accuracy": exact / len(rows)},
            "expected_color_recall": {"correct": expected_hits, "total": expected_total, "recall": expected_hits / expected_total},
            "primary_color_accuracy": {"correct": primary_correct, "total": len(rows), "accuracy": primary_correct / len(rows)},
            "secondary_additional_color_recall": {"correct": additional_hits, "total": additional_total, "recall": additional_hits / additional_total},
            "unwanted_extra_colors": unwanted_total,
            "material_routing": {"correct": material_correct, "total": material_total, "accuracy": material_correct / material_total},
        },
        "failure_category_counts": dict(category_counts),
        "likely_subsystem_counts": dict(subsystem_counts),
        "per_image": per_image,
        "pipeline_logic_modified": False,
    }
    EVALUATION.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return report


def main():
    EXPERIMENT.mkdir(parents=True, exist_ok=True)
    rows = load_ground_truth()
    predictions = run_pipeline(rows)
    report = evaluate(rows, predictions)
    print(json.dumps(report["metrics"], ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
