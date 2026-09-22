"""Train the fixed RGB13 CIELAB kNN baseline using train/validation only."""

import csv
import json
from pathlib import Path

import joblib
import numpy as np
from sklearn.metrics import accuracy_score, hamming_loss, precision_recall_fscore_support


SEED = 42
K = 9
ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "dataset" / "colors" / "color_rgb13_split_v2.csv"
CLASS_NAMES = ROOT / "dataset" / "colors" / "color_rgb13_class_names_v2.json"
OUTPUT = ROOT / "models" / "color" / "rgb13_v2"
OLD_REPORT = ROOT / "models" / "color" / "color_rgb14_validation_report.json"


def hex_rgb(value):
    value = value.strip().lstrip("#")
    return np.array([int(value[i:i + 2], 16) for i in (0, 2, 4)], dtype=np.float64)


def srgb_to_lab(rgb):
    x = rgb / 255.0
    x = np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)
    xyz = x @ np.array([
        [0.4124564, 0.2126729, 0.0193339],
        [0.3575761, 0.7151522, 0.1191920],
        [0.1804375, 0.0721750, 0.9503041],
    ])
    xyz /= np.array([0.95047, 1.0, 1.08883])
    delta = 6 / 29
    f = np.where(xyz > delta**3, np.cbrt(xyz), xyz / (3 * delta**2) + 4 / 29)
    return np.array([116*f[1] - 16, 500*(f[0] - f[1]), 200*(f[1] - f[2])])


def target_vector(text, labels):
    selected = {part.strip() for part in text.split("+")}
    if not selected or not selected <= set(labels):
        raise ValueError(f"Unsupported labels: {text}")
    return np.array([label in selected for label in labels], dtype=np.float32)


def load_train_validation(labels):
    data = {"train": [[], []], "validation": [[], []]}
    split_counts = {"train": 0, "validation": 0, "test": 0}
    with SOURCE.open(encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            split = row["split"]
            if split not in split_counts:
                raise ValueError(f"Unknown split: {split}")
            split_counts[split] += 1
            if split == "test":
                continue  # Do not parse test features or labels.
            rgb = hex_rgb(row["hex"])
            data[split][0].append(srgb_to_lab(rgb))
            data[split][1].append(target_vector(row["final_official_labels"], labels))
    if split_counts != {"train": 942, "validation": 201, "test": 199}:
        raise RuntimeError(f"Unexpected split counts: {split_counts}")
    return {
        split: (np.asarray(values[0]), np.asarray(values[1]))
        for split, values in data.items()
    }, split_counts


def probabilities(train_lab, train_y, query_lab):
    distance = np.sqrt(((query_lab[:, None, :] - train_lab[None, :, :]) ** 2).sum(axis=2))
    indices = np.argpartition(distance, K - 1, axis=1)[:, :K]
    selected_distance = np.take_along_axis(distance, indices, axis=1)
    weights = 1.0 / np.maximum(selected_distance, 1e-6)
    return (train_y[indices] * weights[:, :, None]).sum(axis=1) / weights.sum(axis=1, keepdims=True)


def calibrate_thresholds(y_true, scores):
    thresholds = []
    for j in range(y_true.shape[1]):
        prevalence = float(y_true[:, j].mean())
        max_rate = min(0.50, max(prevalence * 3.0, prevalence + 0.05))
        best = None
        for threshold in np.arange(0.05, 0.951, 0.01):
            pred = scores[:, j] >= threshold
            rate = float(pred.mean())
            if rate > max_rate + 1e-12:
                continue
            p, r, f1, _ = precision_recall_fscore_support(
                y_true[:, j], pred, average="binary", zero_division=0
            )
            candidate = (float(f1), float(p), float(r), -abs(rate - prevalence), float(threshold))
            if best is None or candidate > best:
                best = candidate
        thresholds.append(best[-1] if best else 0.95)
    return np.asarray(thresholds)


def metrics(y_true, scores, thresholds, labels):
    pred = (scores >= thresholds).astype(np.int32)
    micro = precision_recall_fscore_support(y_true, pred, average="micro", zero_division=0)
    macro = precision_recall_fscore_support(y_true, pred, average="macro", zero_division=0)
    per = precision_recall_fscore_support(y_true, pred, average=None, zero_division=0)
    result = {
        "exact_match_accuracy": float(accuracy_score(y_true, pred)),
        "micro": {"precision": float(micro[0]), "recall": float(micro[1]), "f1": float(micro[2])},
        "macro": {"precision": float(macro[0]), "recall": float(macro[1]), "f1": float(macro[2])},
        "hamming_loss": float(hamming_loss(y_true, pred)),
        "per_label": {},
    }
    for j, label in enumerate(labels):
        result["per_label"][label] = {
            "precision": float(per[0][j]), "recall": float(per[1][j]),
            "f1": float(per[2][j]), "support": int(per[3][j]),
            "threshold": float(thresholds[j]),
        }
    for name, mask in {"single_label": y_true.sum(axis=1) == 1, "dual_label": y_true.sum(axis=1) == 2}.items():
        subset = precision_recall_fscore_support(y_true[mask], pred[mask], average="micro", zero_division=0)
        result[name] = {
            "rows": int(mask.sum()), "exact_match_accuracy": float(accuracy_score(y_true[mask], pred[mask])),
            "micro_precision": float(subset[0]), "micro_recall": float(subset[1]),
            "micro_f1": float(subset[2]), "hamming_loss": float(hamming_loss(y_true[mask], pred[mask])),
        }
    wb = [labels.index("White"), labels.index("Beige")]
    mask = y_true[:, wb].sum(axis=1) > 0
    result["white_beige_boundary"] = {
        "rows": int(mask.sum()),
        "exact_match_accuracy": float(accuracy_score(y_true[mask], pred[mask])),
        "errors": int(np.any(y_true[mask] != pred[mask], axis=1).sum()),
    }
    return result


def main():
    labels = json.loads(CLASS_NAMES.read_text(encoding="utf-8"))
    expected = ["White", "Beige", "Brown", "Black", "Gray", "Blue", "Green", "Yellow", "Orange", "Red", "Pink", "Purple", "Burgundy"]
    if labels != expected:
        raise RuntimeError(f"Unexpected class order: {labels}")
    data, split_counts = load_train_validation(labels)
    train_lab, train_y = data["train"]
    validation_lab, validation_y = data["validation"]
    scores = probabilities(train_lab, train_y, validation_lab)
    thresholds = calibrate_thresholds(validation_y, scores)
    validation = metrics(validation_y, scores, thresholds, labels)

    old = json.loads(OLD_REPORT.read_text(encoding="utf-8"))["knn"]["validation"]
    comparison = {
        "note": "Validation cohorts differ because the leakage-safe split was regenerated; deltas are descriptive, not paired.",
        "rgb14": {
            "macro_f1": old["macro"]["f1"],
            "White": old["per_label"]["White"],
            "Cream": old["per_label"]["Cream"],
            "Beige": old["per_label"]["Beige"],
        },
        "rgb13": {
            "macro_f1": validation["macro"]["f1"],
            "White": validation["per_label"]["White"],
            "Beige": validation["per_label"]["Beige"],
            "white_beige_boundary": validation["white_beige_boundary"],
        },
        "delta": {
            "macro_f1": validation["macro"]["f1"] - old["macro"]["f1"],
            "White_f1": validation["per_label"]["White"]["f1"] - old["per_label"]["White"]["f1"],
            "Beige_f1": validation["per_label"]["Beige"]["f1"] - old["per_label"]["Beige"]["f1"],
        },
    }

    OUTPUT.mkdir(parents=True, exist_ok=True)
    artifact = {
        "labels": labels, "k": K, "train_lab": train_lab, "train_targets": train_y,
        "thresholds": thresholds, "distance": "CIELAB DeltaE76",
        "weighting": "inverse distance 1/DeltaE", "seed": SEED,
    }
    joblib.dump(artifact, OUTPUT / "color_rgb13_knn_v2.joblib")
    (OUTPUT / "color_rgb13_thresholds_v2.json").write_text(json.dumps({
        "knn": dict(zip(labels, map(float, thresholds))), "calibration_split": "validation",
        "test_used": False, "k": K, "weighting": "1/DeltaE",
    }, indent=2) + "\n", encoding="utf-8")
    (OUTPUT / "color_rgb13_class_names_v2.json").write_text(json.dumps(labels, indent=2) + "\n", encoding="utf-8")
    report = {
        "seed": SEED, "source": str(SOURCE.relative_to(ROOT)), "split_counts_only": split_counts,
        "test_features_or_labels_inspected": False, "garment_benchmark_used": False,
        "configuration": {"color_space": "CIELAB", "k": K, "weighting": "1/DeltaE", "hyperparameters_tuned": False},
        "labels": labels, "validation": validation, "comparison_to_rgb14": comparison,
    }
    (OUTPUT / "color_rgb13_validation_report_v2.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
