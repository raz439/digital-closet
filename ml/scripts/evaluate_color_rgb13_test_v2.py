"""Final held-out test evaluation for the frozen RGB13 CIELAB kNN model."""

import csv
import json
from pathlib import Path

import joblib
import numpy as np
from sklearn.metrics import accuracy_score, hamming_loss, precision_recall_fscore_support

from train_color_rgb13_knn_v2 import hex_rgb, srgb_to_lab, target_vector


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "dataset" / "colors" / "color_rgb13_split_v2.csv"
MODEL_DIR = ROOT / "models" / "color" / "rgb13_v2"
MODEL_PATH = MODEL_DIR / "color_rgb13_knn_v2.joblib"
THRESHOLD_PATH = MODEL_DIR / "color_rgb13_thresholds_v2.json"
REPORT_PATH = MODEL_DIR / "color_rgb13_test_report_v2.json"
RGB14_REFERENCE = {
    "exact_match_accuracy": 0.735,
    "micro_f1": 0.8056,
    "macro_f1": 0.6702,
    "hamming_loss": 0.02964,
}


def load_test(labels):
    labs, targets, metadata = [], [], []
    split_counts = {"train": 0, "validation": 0, "test": 0}
    with SOURCE.open(encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            split = row["split"]
            split_counts[split] += 1
            if split != "test":
                continue
            labs.append(srgb_to_lab(hex_rgb(row["hex"])))
            targets.append(target_vector(row["final_official_labels"], labels))
            metadata.append({"shade_name": row["shade_name"], "hex": row["hex"]})
    if split_counts != {"train": 932, "validation": 196, "test": 201}:
        raise RuntimeError(f"Unexpected split counts: {split_counts}")
    return np.asarray(labs), np.asarray(targets), metadata, split_counts


def predict_scores(model, query_lab):
    k = model["k"]
    distances = np.sqrt(((query_lab[:, None, :] - model["train_lab"][None, :, :]) ** 2).sum(axis=2))
    indices = np.argpartition(distances, k - 1, axis=1)[:, :k]
    selected_distances = np.take_along_axis(distances, indices, axis=1)
    weights = 1.0 / np.maximum(selected_distances, 1e-6)
    return (model["train_targets"][indices] * weights[:, :, None]).sum(axis=1) / weights.sum(axis=1, keepdims=True)


def label_list(vector, labels):
    return [label for label, active in zip(labels, vector) if active]


def main():
    model = joblib.load(MODEL_PATH)
    labels = model["labels"]
    thresholds_data = json.loads(THRESHOLD_PATH.read_text(encoding="utf-8"))
    thresholds = np.asarray([thresholds_data["knn"][label] for label in labels])
    if model["k"] != 9 or model["weighting"] != "inverse distance 1/DeltaE":
        raise RuntimeError("Frozen model configuration is not the expected k=9 inverse-distance baseline")
    if thresholds_data.get("calibration_split") != "validation":
        raise RuntimeError("Threshold artifact is not validation-calibrated")

    test_lab, y_true, metadata, split_counts = load_test(labels)
    scores = predict_scores(model, test_lab)
    y_pred = (scores >= thresholds).astype(np.int32)
    micro = precision_recall_fscore_support(y_true, y_pred, average="micro", zero_division=0)
    macro = precision_recall_fscore_support(y_true, y_pred, average="macro", zero_division=0)
    per = precision_recall_fscore_support(y_true, y_pred, average=None, zero_division=0)
    metrics = {
        "exact_match_accuracy": float(accuracy_score(y_true, y_pred)),
        "micro": {"precision": float(micro[0]), "recall": float(micro[1]), "f1": float(micro[2])},
        "macro": {"precision": float(macro[0]), "recall": float(macro[1]), "f1": float(macro[2])},
        "hamming_loss": float(hamming_loss(y_true, y_pred)),
        "per_label": {},
    }
    for j, label in enumerate(labels):
        metrics["per_label"][label] = {
            "precision": float(per[0][j]), "recall": float(per[1][j]),
            "f1": float(per[2][j]), "support": int(per[3][j]),
            "threshold": float(thresholds[j]),
        }
    for name, mask in {"single_label": y_true.sum(axis=1) == 1, "dual_label": y_true.sum(axis=1) == 2}.items():
        values = precision_recall_fscore_support(y_true[mask], y_pred[mask], average="micro", zero_division=0)
        metrics[name] = {
            "rows": int(mask.sum()), "exact_match_accuracy": float(accuracy_score(y_true[mask], y_pred[mask])),
            "micro_precision": float(values[0]), "micro_recall": float(values[1]),
            "micro_f1": float(values[2]), "hamming_loss": float(hamming_loss(y_true[mask], y_pred[mask])),
        }

    white, beige = labels.index("White"), labels.index("Beige")
    boundary_mask = y_true[:, [white, beige]].sum(axis=1) > 0
    boundary_errors = []
    direct_confusions = {"true_white_predicted_beige_without_white": 0, "true_beige_predicted_white_without_beige": 0}
    for i in np.where(boundary_mask & np.any(y_true != y_pred, axis=1))[0]:
        true_labels = label_list(y_true[i], labels)
        predicted_labels = label_list(y_pred[i], labels)
        if y_true[i, white] and y_pred[i, beige] and not y_pred[i, white]:
            direct_confusions["true_white_predicted_beige_without_white"] += 1
        if y_true[i, beige] and y_pred[i, white] and not y_pred[i, beige]:
            direct_confusions["true_beige_predicted_white_without_beige"] += 1
        boundary_errors.append({
            **metadata[i], "true_labels": true_labels, "predicted_labels": predicted_labels,
            "white_score": float(scores[i, white]), "beige_score": float(scores[i, beige]),
        })
    boundary = {
        "rows": int(boundary_mask.sum()),
        "exact_match_accuracy": float(accuracy_score(y_true[boundary_mask], y_pred[boundary_mask])),
        "error_count": len(boundary_errors), "direct_confusions": direct_confusions,
        "errors": boundary_errors,
    }
    comparison = {
        "rgb14_reference": RGB14_REFERENCE,
        "rgb13": {
            "exact_match_accuracy": metrics["exact_match_accuracy"], "micro_f1": metrics["micro"]["f1"],
            "macro_f1": metrics["macro"]["f1"], "hamming_loss": metrics["hamming_loss"],
        },
        "delta": {
            "exact_match_accuracy": metrics["exact_match_accuracy"] - RGB14_REFERENCE["exact_match_accuracy"],
            "micro_f1": metrics["micro"]["f1"] - RGB14_REFERENCE["micro_f1"],
            "macro_f1": metrics["macro"]["f1"] - RGB14_REFERENCE["macro_f1"],
            "hamming_loss": metrics["hamming_loss"] - RGB14_REFERENCE["hamming_loss"],
        },
        "note": "The RGB13 split was regenerated, so this is an across-split descriptive comparison rather than paired predictions.",
    }
    report = {
        "source": str(SOURCE.relative_to(ROOT)), "model": str(MODEL_PATH.relative_to(ROOT)),
        "evaluation_split": "test", "test_rows": len(y_true), "split_counts": split_counts,
        "retrained": False, "thresholds_recalibrated": False, "split_modified": False,
        "garment_benchmark_used": False, "configuration": {"k": 9, "distance": "CIELAB DeltaE76", "weighting": "1/DeltaE"},
        "metrics": metrics, "white_beige_boundary": boundary, "comparison_to_rgb14": comparison,
    }
    REPORT_PATH.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
