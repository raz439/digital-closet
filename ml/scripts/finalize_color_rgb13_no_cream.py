"""Apply approved RGB13 taxonomy mappings and regenerate the grouped split."""

import csv
import json
import math
import random
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree


SEED = 42
ROOT = Path(__file__).resolve().parents[1]
COLOR_DIR = ROOT / "dataset" / "colors"
OUTPUT_FULL_CSV = COLOR_DIR / "color_shades_final_cleaned_1341_v2_no_cream.csv"
OUTPUT_READY = COLOR_DIR / "color_shades_rgb13_training_ready_v2.csv"
OUTPUT_SPLIT = COLOR_DIR / "color_rgb13_split_v2.csv"
OUTPUT_LABELS = COLOR_DIR / "color_rgb13_class_names_v2.json"
PHOTOGRAPHED_SOURCE_PREFIX = "wardrobe_photo:"

RGB13_LABELS = [
    "White", "Beige", "Brown", "Black", "Gray", "Blue", "Green",
    "Yellow", "Orange", "Red", "Pink", "Purple", "Burgundy",
]
APPROVED_DENIM_REASSIGNMENTS = {
    ("Denim", "#1560BD"): "Blue",
    ("Denim Blue", "#2243B6"): "Blue",
}


def canonical_rgb(hex_value):
    value = hex_value.strip().lstrip("#")
    return np.array([int(value[i:i+2], 16) for i in (0, 2, 4)], dtype=np.float64)


def srgb_to_lab(rgb):
    x = rgb / 255.0
    x = np.where(x <= 0.04045, x/12.92, ((x+0.055)/1.055)**2.4)
    xyz = x @ np.array([
        [0.4124564, 0.2126729, 0.0193339],
        [0.3575761, 0.7151522, 0.1191920],
        [0.1804375, 0.0721750, 0.9503041],
    ])
    xyz /= np.array([0.95047, 1.0, 1.08883])
    delta = 6/29
    f = np.where(xyz > delta**3, np.cbrt(xyz), xyz/(3*delta**2)+4/29)
    return np.array([116*f[1]-16, 500*(f[0]-f[1]), 200*(f[1]-f[2])])


def parse_labels(value):
    return tuple(part.strip() for part in value.split("+") if part.strip())


def apply_approved_denim_reassignments(rows, label_column):
    changed = []
    output = []
    for row in rows:
        result = dict(row)
        key = (row["shade_name"], row["hex"].upper())
        if key in APPROVED_DENIM_REASSIGNMENTS:
            current = parse_labels(row[label_column])
            if current not in {("Denim",), ("Blue",)}:
                raise RuntimeError(f"Approved Denim row has unexpected label {current}: {key}")
            result[label_column] = APPROVED_DENIM_REASSIGNMENTS[key]
            if result.get("proposed_official_labels") == "Denim":
                result["proposed_official_labels"] = APPROVED_DENIM_REASSIGNMENTS[key]
            changed.append(key)
        output.append(result)
    if set(changed) != set(APPROVED_DENIM_REASSIGNMENTS):
        raise RuntimeError(f"Approved mapping mismatch: changed {changed}")
    return output


def write_csv(path, fields, rows):
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields, lineterminator="\n")
        writer.writeheader(); writer.writerows(rows)


def extend_frozen_split(rows):
    with OUTPUT_SPLIT.open("r", encoding="utf-8-sig", newline="") as handle:
        existing_rows = list(csv.DictReader(handle))
    if len(existing_rows) not in {1331, 1335, 1336, 1338, 1341, 1342, 1343}:
        raise RuntimeError(f"Unexpected frozen split size: {len(existing_rows)}")

    def key(row):
        return (
            row["shade_name"], row["hex"].upper(), row["rgb"],
            row["final_official_labels"],
        )

    existing = {key(row): (row["color_group_id"], row["split"]) for row in existing_rows}
    if len(existing) != len(existing_rows):
        raise RuntimeError("Duplicate row identities in frozen split")

    existing_photo_group_numbers = [
        int(row["color_group_id"].removeprefix("photo_train_"))
        for row in existing_rows
        if row["color_group_id"].startswith("photo_train_")
    ]
    next_photo_group_number = max(existing_photo_group_numbers, default=0) + 1
    split_rows = []
    added_photo_rows = 0
    for row in rows:
        identity = key(row)
        if identity in existing:
            group_id, split = existing[identity]
        elif row["source"].startswith(PHOTOGRAPHED_SOURCE_PREFIX):
            added_photo_rows += 1
            group_id = f"photo_train_{next_photo_group_number + added_photo_rows - 1:04d}"
            split = "train"
        else:
            raise RuntimeError(f"Non-photographed row missing from frozen split: {identity}")
        split_rows.append({
            "shade_name": row["shade_name"], "hex": row["hex"], "rgb": row["rgb"],
            "final_official_labels": row["final_official_labels"],
            "color_group_id": group_id, "split": split,
        })
    expected_new_rows = len(rows) - len(existing_rows)
    if added_photo_rows != expected_new_rows:
        raise RuntimeError(
            f"Expected {expected_new_rows} new photographed rows, found {added_photo_rows}"
        )
    return split_rows, added_photo_rows


class UnionFind:
    def __init__(self, n):
        self.parent = list(range(n))
    def find(self, x):
        while self.parent[x] != x:
            self.parent[x] = self.parent[self.parent[x]]
            x = self.parent[x]
        return x
    def union(self, a, b):
        a, b = self.find(a), self.find(b)
        if a != b:
            self.parent[b] = a


def build_groups(rows):
    labs = np.asarray([srgb_to_lab(canonical_rgb(row["hex"])) for row in rows])
    union_find = UnionFind(len(rows))
    for a, b in cKDTree(labs).query_pairs(r=2.0):
        union_find.union(a, b)
    components = defaultdict(list)
    for i in range(len(rows)):
        components[union_find.find(i)].append(i)
    ordered = sorted(components.values(), key=lambda indices: min(indices))
    return ordered, labs


def assign_grouped_split(rows, groups):
    split_names = ["train", "validation", "test"]
    target_rows = np.array([932, 200, 199], dtype=float)
    label_totals = Counter(label for row in rows for label in parse_labels(row["final_official_labels"]))
    combo_totals = Counter(" + ".join(parse_labels(row["final_official_labels"])) for row in rows if len(parse_labels(row["final_official_labels"])) == 2)
    common_combos = sorted(combo for combo, count in combo_totals.items() if count >= 2)
    features = [f"label:{label}" for label in RGB13_LABELS] + [f"combo:{combo}" for combo in common_combos]
    feature_index = {feature: i for i, feature in enumerate(features)}
    group_vectors = []
    for indices in groups:
        vector = np.zeros(len(features), dtype=float)
        for i in indices:
            labels = parse_labels(rows[i]["final_official_labels"])
            for label in labels:
                vector[feature_index[f"label:{label}"]] += 1
            combo = " + ".join(labels)
            if len(labels) == 2 and combo in common_combos:
                vector[feature_index[f"combo:{combo}"]] += 1
        group_vectors.append(vector)
    total_features = np.sum(group_vectors, axis=0)
    ratios = target_rows/target_rows.sum()
    target_features = ratios[:, None]*total_features[None, :]
    rng = random.Random(SEED)
    rarity = []
    for group_id, (indices, vector) in enumerate(zip(groups, group_vectors)):
        active = np.where(vector > 0)[0]
        score = max((vector[j]/max(total_features[j], 1) for j in active), default=0)
        rarity.append((group_id, score, len(indices), rng.random()))
    order = [item[0] for item in sorted(rarity, key=lambda x: (-x[1], -x[2], x[3]))]

    row_counts = np.zeros(3, dtype=float)
    feature_counts = np.zeros((3, len(features)), dtype=float)
    assignment = np.full(len(groups), -1, dtype=int)

    def objective(rows_count, features_count):
        row_error = np.sum(((rows_count-target_rows)/np.maximum(target_rows, 1))**2)*20
        feature_error = np.sum(((features_count-target_features)/np.maximum(target_features, 1))**2)
        overshoot = np.sum((np.maximum(rows_count-target_rows, 0)/np.maximum(target_rows, 1))**2)*100
        return float(row_error+feature_error+overshoot)

    for group_id in order:
        best = None
        for split_id in range(3):
            candidate_rows = row_counts.copy(); candidate_features = feature_counts.copy()
            candidate_rows[split_id] += len(groups[group_id])
            candidate_features[split_id] += group_vectors[group_id]
            key = (objective(candidate_rows, candidate_features), rng.random())
            if best is None or key < best[0]:
                best = (key, split_id)
        split_id = best[1]
        assignment[group_id] = split_id
        row_counts[split_id] += len(groups[group_id])
        feature_counts[split_id] += group_vectors[group_id]

    # Deterministic local moves improve row and label balance without splitting groups.
    for _ in range(12):
        improved = False
        current = objective(row_counts, feature_counts)
        for group_id in rng.sample(range(len(groups)), len(groups)):
            source = assignment[group_id]
            for destination in rng.sample([x for x in range(3) if x != source], 2):
                candidate_rows = row_counts.copy(); candidate_features = feature_counts.copy()
                candidate_rows[source] -= len(groups[group_id]); candidate_rows[destination] += len(groups[group_id])
                candidate_features[source] -= group_vectors[group_id]; candidate_features[destination] += group_vectors[group_id]
                value = objective(candidate_rows, candidate_features)
                if value + 1e-10 < current:
                    assignment[group_id] = destination
                    row_counts, feature_counts, current = candidate_rows, candidate_features, value
                    improved = True; break
            if improved:
                break
        if not improved:
            break
    return assignment, split_names, common_combos


def main():
    with OUTPUT_FULL_CSV.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle); headers = reader.fieldnames; full_rows = list(reader)
    if len(full_rows) != 1353:
        raise RuntimeError(f"Expected 1353 full rows, found {len(full_rows)}")
    updated_full = apply_approved_denim_reassignments(full_rows, "final_official_labels")
    write_csv(OUTPUT_FULL_CSV, headers, updated_full)

    updated_ready = [
        dict(row) for row in updated_full
        if set(parse_labels(row["final_official_labels"])) <= set(RGB13_LABELS)
    ]
    if len(updated_ready) != 1343:
        raise RuntimeError(f"Expected 1343 RGB rows, found {len(updated_ready)}")
    write_csv(OUTPUT_READY, headers, updated_ready)

    for row in updated_ready:
        labels = set(parse_labels(row["final_official_labels"]))
        if "Cream" in labels or not labels <= set(RGB13_LABELS):
            raise RuntimeError(f"Invalid RGB13 labels for {row['shade_name']}: {labels}")
    rgb_labels = defaultdict(set)
    for row in updated_ready:
        rgb_labels[tuple(canonical_rgb(row["hex"]).astype(int))].add(row["final_official_labels"])
    conflicts = {rgb: values for rgb, values in rgb_labels.items() if len(values) > 1}
    if conflicts:
        raise RuntimeError(f"Exact RGB conflicts remain: {conflicts}")

    split_names = ["train", "validation", "test"]
    combo_totals = Counter(
        " + ".join(parse_labels(row["final_official_labels"]))
        for row in updated_ready if len(parse_labels(row["final_official_labels"])) == 2
    )
    common_combos = sorted(combo for combo, count in combo_totals.items() if count >= 2)
    split_rows, added_photo_rows = extend_frozen_split(updated_ready)
    split_fields = ["shade_name", "hex", "rgb", "final_official_labels", "color_group_id", "split"]
    write_csv(OUTPUT_SPLIT, split_fields, split_rows)
    OUTPUT_LABELS.write_text(json.dumps(RGB13_LABELS, indent=2)+"\n", encoding="utf-8")

    split_counts = Counter(row["split"] for row in split_rows)
    if split_counts != Counter({"train": 943, "validation": 201, "test": 199}):
        raise RuntimeError(f"Unexpected extended frozen split counts: {split_counts}")
    label_counts = {split: Counter() for split in split_names}
    combo_counts = {split: Counter() for split in split_names}
    for row in split_rows:
        labels = parse_labels(row["final_official_labels"])
        label_counts[row["split"]].update(labels)
        if len(labels) == 2:
            combo_counts[row["split"]].update([" + ".join(labels)])
    group_splits = defaultdict(set); rgb_splits = defaultdict(set)
    for row in split_rows:
        group_splits[row["color_group_id"]].add(row["split"])
        rgb_splits[tuple(canonical_rgb(row["hex"]).astype(int))].add(row["split"])
    group_sizes = Counter(row["color_group_id"] for row in split_rows)
    multi_groups = sum(size > 1 for size in group_sizes.values())
    audit = {
        "version": "rgb13_v2_no_cream_no_denim_color", "seed": SEED,
        "source_full_mapping_rows": len(updated_full), "rgb_training_ready_rows": len(updated_ready),
        "approved_denim_reassignments_applied": 2,
        "approved_photographed_rows": 12,
        "photographed_rows_added_to_split_this_run": added_photo_rows,
        "rgb13_labels": RGB13_LABELS,
        "grouping": {"color_space": "CIELAB", "distance": "DeltaE76", "connected_component_threshold": 2.0,
                     "total_groups": len(group_sizes), "multi_row_groups": multi_groups,
                     "largest_group_size": max(group_sizes.values())},
        "split_method": {"frozen_existing_assignments": True, "new_photographed_rows": "train only",
                         "balance_features": "existing grouped split preserved without reshuffling",
                         "common_dual_label_combinations": common_combos},
        "split_row_counts": dict(split_counts),
        "per_label_counts": {split: dict(label_counts[split]) for split in split_names},
        "dual_label_counts": {split: {"rows": sum(combo_counts[split].values()), "combinations": dict(combo_counts[split])} for split in split_names},
        "verification": {
            "cream_in_full_final_labels": sum("Cream" in parse_labels(row["final_official_labels"]) for row in updated_full),
            "cream_in_rgb13_final_labels": sum("Cream" in parse_labels(row["final_official_labels"]) for row in updated_ready),
            "denim_in_full_final_labels": sum("Denim" in parse_labels(row["final_official_labels"]) for row in updated_full),
            "denim_in_rgb13_final_labels": sum("Denim" in parse_labels(row["final_official_labels"]) for row in updated_ready),
            "invalid_rgb13_label_rows": sum(not set(parse_labels(row["final_official_labels"])) <= set(RGB13_LABELS) for row in updated_ready),
            "exact_rgb_conflict_groups": len(conflicts),
            "groups_crossing_splits": sum(len(values) > 1 for values in group_splits.values()),
            "exact_rgb_values_crossing_splits": sum(len(values) > 1 for values in rgb_splits.values()),
            "rows_missing_split": sum(not row["split"] for row in split_rows),
            "split_rows_total": len(split_rows),
        },
        "outputs": [path.name for path in [OUTPUT_FULL_CSV, OUTPUT_READY, OUTPUT_SPLIT, OUTPUT_LABELS]],
    }
    print(json.dumps(audit, indent=2))


if __name__ == "__main__":
    main()
