"""Evaluate the frozen RGB13 mapper in the unchanged 30-image garment pipeline."""

import csv
import json
import os
from pathlib import Path

import joblib
import numpy as np
from rembg import new_session, remove

import run_color_extraction_10 as base
import run_color_extraction_10_v2 as v2


ROOT = Path(__file__).resolve().parents[1]
EXPERIMENT = ROOT / "experiments" / "color_benchmark_30"
GT_FILES = [
    ROOT / "experiments" / "color_extraction_10_v2" / "color_ground_truth_10.csv",
    EXPERIMENT / "color_ground_truth_20_new.csv",
]
MODEL_DIR = ROOT / "models" / "color" / "rgb13_v2"
REPORT_PATH = EXPERIMENT / "color_benchmark_30_rgb13_evaluation.json"
COMPARISON_PATH = EXPERIMENT / "color_benchmark_30_rgb13_comparison.csv"
CACHE_PATH = EXPERIMENT / "color_benchmark_30_rgb13_pipeline_checkpoint.json"
ORIGINAL_DETAILS = ROOT / "experiments" / "color_extraction_10_v2" / "color_extraction_10_v2_cluster_details.json"
RGB13_LABELS = ["White", "Beige", "Brown", "Black", "Gray", "Blue", "Green", "Yellow", "Orange", "Red", "Pink", "Purple", "Burgundy"]
MATERIALS = {"Denim", "Gold", "Silver"}


def truth_rows():
    rows = []
    for path in GT_FILES:
        with path.open(encoding="utf-8-sig", newline="") as handle:
            rows.extend(dict(row) for row in csv.DictReader(handle))
    if len(rows) != 30 or len({row["filename"] for row in rows}) != 30:
        raise RuntimeError("Expected exactly 30 unique benchmark annotations")
    return rows


def truth_set(row):
    return {x.strip() for x in (row["expected_primary"], row["expected_secondary"]) if x.strip()}


def is_true(value):
    return value.strip().lower() == "true"


def material_label(row):
    explicit = row["expected_material_color"].strip().title()
    if explicit in MATERIALS:
        return explicit
    matches = truth_set(row) & MATERIALS
    return next(iter(matches)) if matches else ""


def run_pipeline(rows):
    mapper = joblib.load(MODEL_DIR / "color_rgb13_knn_v2.joblib")
    threshold_data = json.loads((MODEL_DIR / "color_rgb13_thresholds_v2.json").read_text(encoding="utf-8"))
    thresholds = np.asarray([threshold_data["knn"][label] for label in RGB13_LABELS])
    if mapper["labels"] != RGB13_LABELS or mapper["k"] != 9:
        raise RuntimeError("Unexpected frozen RGB13 mapper configuration")
    # The existing pipeline helpers use a module-level class order. Change only that
    # order so every segmentation, clustering, allocation, and 15% rule stays intact.
    base.LABELS = RGB13_LABELS
    v2.LABELS = RGB13_LABELS
    os.environ["U2NET_HOME"] = str(v2.MODEL_CACHE.resolve())
    cached = json.loads(CACHE_PATH.read_text(encoding="utf-8")) if CACHE_PATH.exists() else {}
    original_details = {
        item["filename"]: item for item in json.loads(ORIGINAL_DETAILS.read_text(encoding="utf-8"))
    }
    session = None
    predictions = {}
    for index, row in enumerate(rows, 1):
        filename = row["filename"]
        if filename in cached:
            predictions[filename] = cached[filename]
            print(f"[{index:02d}/30] {filename}: {' + '.join(cached[filename]) or 'None'} [checkpoint]", flush=True)
            continue
        if filename in original_details:
            # These are the preserved raw five clusters from the exact prior V2 run;
            # reusing them keeps segmentation/clustering byte-for-byte unchanged.
            clusters = [{
                "lab": np.asarray(item["median_lab"], dtype=np.float64),
                "rgb": np.asarray(item["median_rgb"], dtype=np.int32),
                "percent": float(item["area_percent"]),
            } for item in original_details[filename]["raw_clusters"]]
        else:
            if session is None:
                session = new_session("birefnet-general")
            image = base.load_working_image(base.IMAGE_DIR / filename)
            mask_image = remove(image, session=session, only_mask=True, post_process_mask=False)
            soft_mask = np.asarray(mask_image.convert("L"), dtype=np.float32) / 255.0
            hard_mask, _ = v2.adaptive_mask(soft_mask)
            rgb_pixels = np.asarray(image)[hard_mask].astype(np.float64)
            lab_pixels = base.srgb_to_lab(rgb_pixels)
            clusters = base.cluster_foreground(rgb_pixels, lab_pixels)
        for cluster in clusters:
            v2.predict_and_allocate(cluster, mapper, thresholds)
        areas, representatives, _ = v2.aggregate_official_areas(clusters, mapper)
        final = v2.outputs_at_threshold(areas, representatives, 15)
        predictions[filename] = final
        cached[filename] = final
        CACHE_PATH.write_text(json.dumps(cached, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"[{index:02d}/30] {filename}: {' + '.join(final) or 'None'}", flush=True)
    return predictions


def boundary_summary(per_image, labels):
    subset = [row for row in per_image if not row["material_aware"] and set(row["expected_colors"]) & set(labels)]
    return {
        "labels": labels, "rows": len(subset),
        "rgb14_exact": sum(row["rgb14_exact"] for row in subset),
        "rgb13_exact": sum(row["rgb13_exact"] for row in subset),
        "changed_rows": sum(row["prediction_changed"] for row in subset),
    }


def main():
    rows = truth_rows()
    cream_rows = [{"filename": r["filename"], "expected_colors": sorted(truth_set(r))} for r in rows if "Cream" in truth_set(r)]
    predictions = run_pipeline(rows)
    per_image, comparisons = [], []
    material_correct = primary_correct = secondary_correct = 0
    material_total = primary_total = secondary_total = 0
    exact_total = exact_nonmaterial = nonmaterial_total = 0
    for row in rows:
        expected = truth_set(row)
        rgb14 = {x for x in (row["predicted_primary"].strip(), row["predicted_secondary"].strip()) if x}
        rgb13_list = predictions[row["filename"]]
        rgb13 = set(rgb13_list)
        mat = material_label(row)
        material_aware = bool(mat)
        routed = is_true(row["requires_material_detection_predicted"])
        if material_aware:
            material_total += 1
            rgb14_exact = routed
            rgb13_exact = routed
            material_correct += int(routed)
        else:
            nonmaterial_total += 1
            rgb14_exact = rgb14 == expected
            rgb13_exact = rgb13 == expected
            exact_nonmaterial += int(rgb13_exact)
            primary_total += 1
            primary_correct += int(row["expected_primary"].strip() in rgb13)
            secondary = row["expected_secondary"].strip()
            if secondary:
                secondary_total += 1
                secondary_correct += int(secondary in rgb13)
        exact_total += int(rgb13_exact)
        changed = rgb13 != rgb14
        old_distance = len(expected ^ rgb14) if not material_aware else 0
        new_distance = len(expected ^ rgb13) if not material_aware else 0
        if not changed:
            outcome = "unchanged"
        elif rgb13_exact and not rgb14_exact:
            outcome = "helped"
        elif rgb14_exact and not rgb13_exact:
            outcome = "hurt"
        elif new_distance < old_distance:
            outcome = "helped"
        elif new_distance > old_distance:
            outcome = "hurt"
        else:
            outcome = "neutral"
        removed = sorted(rgb14 - rgb13)
        added = sorted(rgb13 - rgb14)
        reason = "Frozen RGB13 neighbor votes/thresholds changed cluster label allocation"
        if "Cream" in removed:
            reason = "Cream is absent from RGB13; the same light clusters were reassigned by White/Beige/Gray evidence"
        elif removed or added:
            reason += f" (removed {removed or 'none'}; added {added or 'none'})"
        record = {
            "filename": row["filename"], "expected_colors": sorted(expected),
            "rgb14_prediction": sorted(rgb14), "rgb13_prediction": rgb13_list,
            "rgb14_exact": bool(rgb14_exact), "rgb13_exact": bool(rgb13_exact),
            "prediction_changed": changed, "change_effect": outcome,
            "likely_reason": reason, "material_aware": material_aware,
        }
        per_image.append(record)
        if changed:
            comparisons.append(record)

    metrics = {
        "exact_overall": {"correct": exact_total, "total": 30, "accuracy": exact_total / 30},
        "exact_non_material": {"correct": exact_nonmaterial, "total": nonmaterial_total, "accuracy": exact_nonmaterial / nonmaterial_total},
        "primary_non_material": {"correct": primary_correct, "total": primary_total, "accuracy": primary_correct / primary_total},
        "secondary_recall": {"correct": secondary_correct, "total": secondary_total, "recall": secondary_correct / secondary_total},
        "material_routing": {"correct": material_correct, "total": material_total, "accuracy": material_correct / material_total},
    }
    rgb14_reference = {
        "exact_overall": 0.6333333333333333, "exact_non_material": 0.5925925925925926,
        "primary_non_material": 0.7777777777777778, "secondary_recall": 0.4444444444444444,
        "material_routing": 1.0,
    }
    boundaries = {
        "White_Beige_former_Cream": boundary_summary(per_image, ["White", "Beige", "Cream"]),
        "Blue_Purple_Gray": boundary_summary(per_image, ["Blue", "Purple", "Gray"]),
        "Green_Brown_Gray": boundary_summary(per_image, ["Green", "Brown", "Gray"]),
        "Red_Burgundy_Pink": boundary_summary(per_image, ["Red", "Burgundy", "Pink"]),
    }
    report = {
        "configuration": {
            "mapper": "RGB13 CIELAB kNN", "k": 9, "weighting": "1/DeltaE",
            "retrained": False, "thresholds_recalibrated": False,
            "segmentation_modified": False, "clustering_modified": False,
            "secondary_threshold_modified": False, "benchmark_labels_modified": False,
        },
        "cream_ground_truth_rows_reported_before_evaluation": cream_rows,
        "cream_ground_truth_rows_silently_converted": False,
        "metrics": metrics, "rgb14_reference": rgb14_reference,
        "metric_deltas": {
            "exact_overall": metrics["exact_overall"]["accuracy"] - rgb14_reference["exact_overall"],
            "exact_non_material": metrics["exact_non_material"]["accuracy"] - rgb14_reference["exact_non_material"],
            "primary_non_material": metrics["primary_non_material"]["accuracy"] - rgb14_reference["primary_non_material"],
            "secondary_recall": metrics["secondary_recall"]["recall"] - rgb14_reference["secondary_recall"],
            "material_routing": metrics["material_routing"]["accuracy"] - rgb14_reference["material_routing"],
        },
        "boundary_comparison": boundaries,
        "changed_prediction_count": len(comparisons), "changed_predictions": comparisons,
        "per_image": per_image,
    }
    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    fields = ["filename", "expected_colors", "rgb14_prediction", "rgb13_prediction", "rgb14_exact", "rgb13_exact", "change_effect", "likely_reason"]
    with COMPARISON_PATH.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        for row in comparisons:
            writer.writerow({key: " + ".join(row[key]) if isinstance(row[key], list) else row[key] for key in fields})
    print(json.dumps({"cream_rows": cream_rows, "metrics": metrics, "boundaries": boundaries, "changed": len(comparisons)}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
