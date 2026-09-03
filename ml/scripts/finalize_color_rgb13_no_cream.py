"""Apply approved Cream removals and regenerate the leakage-safe RGB13 split."""

import csv
import json
import math
import random
import shutil
import tempfile
import zipfile
from collections import Counter, defaultdict
from pathlib import Path
from xml.etree import ElementTree as ET

import numpy as np
from scipy.spatial import cKDTree


SEED = 42
ROOT = Path(__file__).resolve().parents[1]
COLOR_DIR = ROOT / "dataset" / "colors"
SOURCE_XLSX = COLOR_DIR / "color_shades_final_cleaned_1341.xlsx"
SOURCE_READY = COLOR_DIR / "color_shades_rgb14_training_ready.csv"
OUTPUT_XLSX = COLOR_DIR / "color_shades_final_cleaned_1341_v2_no_cream.xlsx"
OUTPUT_FULL_CSV = COLOR_DIR / "color_shades_final_cleaned_1341_v2_no_cream.csv"
OUTPUT_READY = COLOR_DIR / "color_shades_rgb13_training_ready_v2.csv"
OUTPUT_SPLIT = COLOR_DIR / "color_rgb13_split_v2.csv"
OUTPUT_LABELS = COLOR_DIR / "color_rgb13_class_names_v2.json"
OUTPUT_AUDIT = COLOR_DIR / "color_rgb13_split_audit_v2.json"

RGB13_LABELS = [
    "White", "Beige", "Brown", "Black", "Gray", "Blue", "Green",
    "Yellow", "Orange", "Red", "Pink", "Purple", "Burgundy",
]
APPROVED = {
    ("Alabaster", "#F2F0E6"): "White",
    ("Cornsilk", "#FFF8DC"): "White",
    ("Cosmic latte", "#FFF8E7"): "White",
    ("Cream", "#FFFDD0"): "Beige",
    ("Dark vanilla", "#D1BEA8"): "Beige",
    ("Eggshell", "#F0EAD6"): "Beige",
    ("Ivory", "#FFFFF0"): "White",
    ("Mint cream", "#F5FFFA"): "White + Green",
    ("Old lace", "#FDF5E6"): "White",
}
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
MAIN_NS = NS["m"]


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


def load_xlsx_rows():
    with zipfile.ZipFile(SOURCE_XLSX) as archive:
        shared_root = ET.fromstring(archive.read("xl/sharedStrings.xml"))
        shared = ["".join(t.text or "" for t in si.iter(f"{{{MAIN_NS}}}t")) for si in shared_root]
        sheet = ET.fromstring(archive.read("xl/worksheets/sheet1.xml"))
    raw_rows = []
    for row in sheet.findall(".//m:sheetData/m:row", NS):
        values = {}
        for cell in row.findall("m:c", NS):
            reference = cell.attrib["r"]
            column = "".join(ch for ch in reference if ch.isalpha())
            value_node = cell.find("m:v", NS)
            value = "" if value_node is None else value_node.text or ""
            if cell.attrib.get("t") == "s" and value:
                value = shared[int(value)]
            values[column] = value
        raw_rows.append(values)
    headers = [raw_rows[0].get(chr(ord("A")+i), "") for i in range(13)]
    rows = []
    for raw in raw_rows[1:]:
        rows.append({header: raw.get(chr(ord("A")+i), "") for i, header in enumerate(headers)})
    return headers, rows


def add_shared_string(shared_root, shared_map, text):
    if text in shared_map:
        return shared_map[text]
    item = ET.SubElement(shared_root, f"{{{MAIN_NS}}}si")
    node = ET.SubElement(item, f"{{{MAIN_NS}}}t")
    node.text = text
    index = len(shared_root)-1
    shared_map[text] = index
    shared_root.set("uniqueCount", str(len(shared_root)))
    shared_root.set("count", str(max(int(shared_root.get("count", len(shared_root)-1))+1, len(shared_root))))
    return index


def set_shared_cell(sheet, reference, shared_index):
    cell = sheet.find(f".//m:c[@r='{reference}']", NS)
    if cell is None:
        raise RuntimeError(f"Missing cell {reference}")
    cell.set("t", "s")
    value = cell.find("m:v", NS)
    if value is None:
        value = ET.SubElement(cell, f"{{{MAIN_NS}}}v")
    value.text = str(shared_index)


def create_versioned_xlsx():
    with zipfile.ZipFile(SOURCE_XLSX) as source:
        shared_root = ET.fromstring(source.read("xl/sharedStrings.xml"))
        shared_values = ["".join(t.text or "" for t in si.iter(f"{{{MAIN_NS}}}t")) for si in shared_root]
        shared_map = {value: i for i, value in enumerate(shared_values)}
        sheet1 = ET.fromstring(source.read("xl/worksheets/sheet1.xml"))
        sheet2 = ET.fromstring(source.read("xl/worksheets/sheet2.xml"))

        changed = 0
        for row in sheet1.findall(".//m:sheetData/m:row", NS)[1:]:
            values = {}
            cells = {}
            for cell in row.findall("m:c", NS):
                column = "".join(ch for ch in cell.attrib["r"] if ch.isalpha())
                cells[column] = cell
                value_node = cell.find("m:v", NS)
                value = "" if value_node is None else value_node.text or ""
                if cell.attrib.get("t") == "s" and value:
                    value = shared_values[int(value)]
                values[column] = value
            key = (values.get("A", ""), values.get("B", "").upper())
            if key in APPROVED:
                replacement = APPROVED[key]
                index = add_shared_string(shared_root, shared_map, replacement)
                cell = cells["E"]
                cell.set("t", "s")
                cell.find("m:v", NS).text = str(index)
                changed += 1
        if changed != 9:
            raise RuntimeError(f"Expected 9 XLSX changes, applied {changed}")

        label_index = add_shared_string(shared_root, shared_map, "RGB-only 13-label training rows")
        set_shared_cell(sheet2, "A7", label_index)
        count_cell = sheet2.find(".//m:c[@r='B5']", NS)
        count_cell.find("m:v", NS).text = "44"

        replacements = {
            "xl/sharedStrings.xml": ET.tostring(shared_root, encoding="utf-8", xml_declaration=True),
            "xl/worksheets/sheet1.xml": ET.tostring(sheet1, encoding="utf-8", xml_declaration=True),
            "xl/worksheets/sheet2.xml": ET.tostring(sheet2, encoding="utf-8", xml_declaration=True),
        }
        with zipfile.ZipFile(OUTPUT_XLSX, "w") as destination:
            for info in source.infolist():
                destination.writestr(info, replacements.get(info.filename, source.read(info.filename)))


def apply_approved(rows, label_column):
    changed = []
    output = []
    for row in rows:
        result = dict(row)
        key = (row["shade_name"], row["hex"].upper())
        if key in APPROVED:
            if "Cream" not in parse_labels(row[label_column]):
                raise RuntimeError(f"Approved row lacks Cream before update: {key}")
            result[label_column] = APPROVED[key]
            changed.append(key)
        output.append(result)
    if set(changed) != set(APPROVED):
        raise RuntimeError(f"Approved mapping mismatch: changed {changed}")
    return output


def write_csv(path, fields, rows):
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields, lineterminator="\n")
        writer.writeheader(); writer.writerows(rows)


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
    target_rows = np.array([930, 199, 200], dtype=float)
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
    headers, full_rows = load_xlsx_rows()
    if len(full_rows) != 1341:
        raise RuntimeError(f"Expected 1341 full rows, found {len(full_rows)}")
    updated_full = apply_approved(full_rows, "final_official_labels")
    write_csv(OUTPUT_FULL_CSV, headers, updated_full)
    create_versioned_xlsx()

    with SOURCE_READY.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle); ready_fields = reader.fieldnames; ready_rows = list(reader)
    if len(ready_rows) != 1329:
        raise RuntimeError(f"Expected 1329 RGB rows, found {len(ready_rows)}")
    updated_ready = apply_approved(ready_rows, "final_official_labels")
    write_csv(OUTPUT_READY, ready_fields, updated_ready)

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

    groups, labs = build_groups(updated_ready)
    assignment, split_names, common_combos = assign_grouped_split(updated_ready, groups)
    row_group = {}
    for group_id, indices in enumerate(groups, 1):
        for index in indices:
            row_group[index] = (f"color_group_{group_id:04d}", split_names[assignment[group_id-1]])
    split_rows = []
    for i, row in enumerate(updated_ready):
        group_id, split = row_group[i]
        split_rows.append({
            "shade_name": row["shade_name"], "hex": row["hex"], "rgb": row["rgb"],
            "final_official_labels": row["final_official_labels"],
            "color_group_id": group_id, "split": split,
        })
    split_fields = ["shade_name", "hex", "rgb", "final_official_labels", "color_group_id", "split"]
    write_csv(OUTPUT_SPLIT, split_fields, split_rows)
    OUTPUT_LABELS.write_text(json.dumps(RGB13_LABELS, indent=2)+"\n", encoding="utf-8")

    split_counts = Counter(row["split"] for row in split_rows)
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
    multi_groups = sum(len(indices) > 1 for indices in groups)
    audit = {
        "version": "rgb13_v2_no_cream", "seed": SEED,
        "source_full_mapping_rows": len(updated_full), "rgb_training_ready_rows": len(updated_ready),
        "approved_cream_reassignments_applied": 9,
        "rgb13_labels": RGB13_LABELS,
        "grouping": {"color_space": "CIELAB", "distance": "DeltaE76", "connected_component_threshold": 2.0,
                     "total_groups": len(groups), "multi_row_groups": multi_groups,
                     "largest_group_size": max(map(len, groups))},
        "split_method": {"ratios": [0.70, 0.15, 0.15], "grouped": True,
                         "balance_features": "per-label counts plus dual-label combinations occurring at least twice",
                         "common_dual_label_combinations": common_combos},
        "split_row_counts": dict(split_counts),
        "per_label_counts": {split: dict(label_counts[split]) for split in split_names},
        "dual_label_counts": {split: {"rows": sum(combo_counts[split].values()), "combinations": dict(combo_counts[split])} for split in split_names},
        "verification": {
            "cream_in_full_final_labels": sum("Cream" in parse_labels(row["final_official_labels"]) for row in updated_full),
            "cream_in_rgb13_final_labels": sum("Cream" in parse_labels(row["final_official_labels"]) for row in updated_ready),
            "invalid_rgb13_label_rows": sum(not set(parse_labels(row["final_official_labels"])) <= set(RGB13_LABELS) for row in updated_ready),
            "exact_rgb_conflict_groups": len(conflicts),
            "groups_crossing_splits": sum(len(values) > 1 for values in group_splits.values()),
            "exact_rgb_values_crossing_splits": sum(len(values) > 1 for values in rgb_splits.values()),
            "rows_missing_split": sum(not row["split"] for row in split_rows),
            "split_rows_total": len(split_rows),
        },
        "outputs": [path.name for path in [OUTPUT_XLSX, OUTPUT_FULL_CSV, OUTPUT_READY, OUTPUT_SPLIT, OUTPUT_LABELS]],
    }
    OUTPUT_AUDIT.write_text(json.dumps(audit, indent=2)+"\n", encoding="utf-8")
    print(json.dumps(audit, indent=2))


if __name__ == "__main__":
    main()
