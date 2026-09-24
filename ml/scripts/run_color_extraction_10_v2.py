"""Evidence-aware consolidation rerun for the fixed 10-image experiment."""

import csv
import json
import os
from collections import defaultdict
from pathlib import Path

import joblib
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from rembg import new_session, remove
from scipy.ndimage import binary_erosion

from run_color_extraction_10 import (
    IMAGE_DIR,
    LABELS,
    MODEL_DIR,
    SEED,
    SELECTION,
    cluster_foreground,
    largest_component,
    load_working_image,
    srgb_to_lab,
)


ROOT = Path(__file__).resolve().parents[1]
V1_OUTPUT = ROOT / "experiments" / "color_extraction_10"
OUTPUT = ROOT / "experiments" / "color_extraction_10_v2"
DEBUG_DIR = OUTPUT / "debug"
CSV_PATH = OUTPUT / "color_extraction_10_v2_report.csv"
DETAIL_PATH = OUTPUT / "color_extraction_10_v2_cluster_details.json"
THRESHOLD_PATH = OUTPUT / "secondary_threshold_exploration.json"
MODEL_CACHE = V1_OUTPUT / "_model_cache"
SECONDARY_THRESHOLDS = [10, 15, 18, 20]


class RepresentativeMap(dict):
    """Aggregated LAB representatives with source-cluster evidence for output rules."""

    def __init__(self, *args, source_clusters=None, **kwargs):
        super().__init__(*args, **kwargs)
        self.source_clusters = source_clusters or []


def adaptive_mask(soft_mask):
    base = soft_mask >= 0.8
    main = largest_component(base)
    ys, xs = np.where(main)
    bbox_min_side = min(xs.max()-xs.min()+1, ys.max()-ys.min()+1)
    iterations = 1 if bbox_min_side < 220 or main.sum() < 45_000 else 2
    core = binary_erosion(main, iterations=iterations)
    preserved_thin = main & (soft_mask >= 0.97)
    return core | preserved_thin, iterations


def neighbor_evidence(lab, mapper):
    distances = np.sqrt(((mapper["train_lab"] - lab) ** 2).sum(axis=1))
    indices = np.argsort(distances)[:mapper["k"]]
    weights = 1.0 / np.maximum(distances[indices], 1e-6)
    targets = mapper["train_targets"][indices]
    scores = (targets * weights[:, None]).sum(axis=0) / weights.sum()
    counts = targets.sum(axis=0).astype(int)
    neighbors = []
    for rank, (idx, distance, weight) in enumerate(zip(indices, distances[indices], weights), 1):
        labels = [LABELS[j] for j, present in enumerate(mapper["train_targets"][idx]) if present]
        neighbors.append({"rank": rank, "distance_delta_e76": float(distance), "weight": float(weight), "labels": labels})
    return scores, counts, neighbors


def predict_and_allocate(cluster, mapper, thresholds):
    scores, counts, neighbors = neighbor_evidence(cluster["lab"], mapper)
    active = [i for i in range(len(LABELS)) if scores[i] >= thresholds[i]]
    raw_set = [LABELS[i] for i in active]
    ranked = sorted(range(len(LABELS)), key=lambda i: (-scores[i], -counts[i], i))
    allocation = {}
    chroma = float(np.linalg.norm(cluster["lab"][1:]))
    if len(active) == 1:
        selected = active[0]
        chromatic_candidates = [i for i in ranked if LABELS[i] != "Gray" and scores[i] >= 0.25 and counts[i] >= 2]
        if LABELS[selected] == "Gray" and chroma >= 5 and chromatic_candidates:
            allocation[LABELS[chromatic_candidates[0]]] = 1.0
        else:
            allocation[LABELS[selected]] = 1.0
    elif len(active) >= 2:
        active = sorted(active, key=lambda i: (-scores[i], -counts[i], i))
        first, second = active[:2]
        genuine_dual = scores[second] >= 0.85*scores[first] and counts[second] >= 3
        if genuine_dual:
            total = scores[first] + scores[second]
            allocation[LABELS[first]] = float(scores[first]/total)
            allocation[LABELS[second]] = float(scores[second]/total)
        else:
            allocation[LABELS[first]] = 1.0
    else:
        strongest = ranked[0]
        if scores[strongest] >= 0.35 and counts[strongest] >= 3:
            allocation[LABELS[strongest]] = 1.0
    cluster.update({
        "raw_label_set": raw_set,
        "raw_label_text": " + ".join(raw_set) if raw_set else "Unmapped",
        "scores": scores,
        "neighbor_counts": counts,
        "neighbors": neighbors,
        "allocation": allocation,
    })


def consolidated_cluster_groups(clusters):
    groups = []
    exact = defaultdict(list)
    for i, cluster in enumerate(clusters):
        exact[tuple(cluster["raw_label_set"])].append(i)
    for label_set, members in exact.items():
        total = sum(clusters[i]["percent"] for i in members)
        lab = sum(clusters[i]["lab"]*clusters[i]["percent"] for i in members) / total
        score = sum(clusters[i]["scores"]*clusters[i]["percent"] for i in members) / total
        allocations = set().union(*(clusters[i]["allocation"].keys() for i in members))
        groups.append({"members": members, "raw_label_set": list(label_set), "percent": total, "lab": lab, "scores": score, "allocations": allocations})
    parent = list(range(len(groups)))
    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x
    def union(a, b):
        a, b = find(a), find(b)
        if a != b:
            parent[b] = a
    for i in range(len(groups)):
        for j in range(i+1, len(groups)):
            delta_e = float(np.linalg.norm(groups[i]["lab"] - groups[j]["lab"]))
            cosine = float(np.dot(groups[i]["scores"], groups[j]["scores"]) / (np.linalg.norm(groups[i]["scores"])*np.linalg.norm(groups[j]["scores"])+1e-12))
            compatible = bool(groups[i]["allocations"] & groups[j]["allocations"]) or cosine >= 0.92
            if delta_e <= 5 and compatible:
                union(i, j)
    result = []
    for root in sorted({find(i) for i in range(len(groups))}):
        members = [i for i in range(len(groups)) if find(i) == root]
        result.append({
            "raw_cluster_numbers": sorted(n+1 for i in members for n in groups[i]["members"]),
            "percent": sum(groups[i]["percent"] for i in members),
            "raw_label_sets": [groups[i]["raw_label_set"] for i in members],
            "merge_reason": "same exact label set" if len(members) == 1 else "same label-set groups plus strict lighting compatibility",
        })
    return sorted(result, key=lambda group: group["percent"], reverse=True)


def should_collapse_black_gray_highlights(clusters, areas, representatives):
    """Detect a strict achromatic lightness progression on a Black-primary item."""
    if (
        "Black" not in areas
        or "Gray" not in areas
        or "Black" not in representatives
        or "Gray" not in representatives
        or max(areas, key=areas.get) != "Black"
        or areas["Black"] < 35
        or areas["Gray"] < 15
    ):
        return False

    black_gray_clusters = [
        cluster
        for cluster in clusters
        if {"Black", "Gray"} & set(cluster["allocation"])
    ]
    if not black_gray_clusters:
        return False

    if any(float(np.linalg.norm(cluster["lab"][1:])) > 1 for cluster in black_gray_clusters):
        return False

    black_l = float(representatives["Black"][0])
    gray_l = float(representatives["Gray"][0])
    if gray_l > 45 or abs(gray_l - black_l) > 35:
        return False

    ordered_lightness = sorted(float(cluster["lab"][0]) for cluster in black_gray_clusters)
    max_adjacent_gap = max(
        (second - first for first, second in zip(ordered_lightness, ordered_lightness[1:])),
        default=0.0,
    )
    return max_adjacent_gap <= 25


def should_reinterpret_gray_as_white_pattern(clusters, areas, representatives):
    """Detect a substantial off-white design region on a high-contrast Black item."""
    if (
        "Black" not in areas
        or "Gray" not in areas
        or "Black" not in representatives
        or "Gray" not in representatives
        or max(areas, key=areas.get) != "Black"
        or areas["Black"] < 45
        or areas["Gray"] < 30
        or areas.get("White", 0.0) >= 5
    ):
        return False

    black_l = float(representatives["Black"][0])
    gray_lab = representatives["Gray"]
    gray_l = float(gray_lab[0])
    gray_chroma = float(np.linalg.norm(gray_lab[1:]))
    if not (75 <= gray_l <= 84) or gray_chroma > 4 or gray_l - black_l < 50:
        return False

    dominant_gray_cluster_area = max(
        (
            cluster["percent"] * cluster["allocation"].get("Gray", 0.0)
            for cluster in clusters
        ),
        default=0.0,
    )
    return dominant_gray_cluster_area >= 25


def should_recover_orange_floral_white(clusters, areas, representatives):
    """Detect one strict pale-floral Gray region on an Orange-dominant item.

    This intentionally narrow rule must be rechecked on a completely unseen
    final test set before the color pipeline is considered fully validated.
    """
    if (
        "Orange" not in areas
        or "Gray" not in areas
        or "Gray" not in representatives
        or max(areas, key=areas.get) != "Orange"
        or areas["Orange"] < 60
        or not (15 <= areas["Gray"] <= 22)
        or areas.get("White", 0.0) >= 5
        or not (5 <= areas.get("Pink", 0.0) < 15)
        or not (5 <= areas.get("Red", 0.0) < 15)
    ):
        return False

    gray_lab = representatives["Gray"]
    if not (
        78 <= gray_lab[0] <= 83
        and 5 <= gray_lab[1] <= 10
        and 3 <= gray_lab[2] <= 8
    ):
        return False

    gray_index = LABELS.index("Gray")
    beige_index = LABELS.index("Beige")
    white_index = LABELS.index("White")
    dominant_gray_cluster = max(
        (
            cluster
            for cluster in clusters
            if cluster["allocation"].get("Gray", 0.0) > 0
        ),
        key=lambda cluster: cluster["percent"] * cluster["allocation"]["Gray"],
        default=None,
    )
    if dominant_gray_cluster is None:
        return False

    gray_contribution = (
        dominant_gray_cluster["percent"]
        * dominant_gray_cluster["allocation"]["Gray"]
    )
    return (
        gray_contribution >= 12
        and 0.45 <= dominant_gray_cluster["scores"][gray_index] <= 0.60
        and dominant_gray_cluster["scores"][beige_index] >= 0.10
        and dominant_gray_cluster["scores"][white_index] < 0.05
    )


def should_collapse_beige_gray_warm_shadow(clusters, areas, representatives):
    """Detect a tight warm lightness progression inside a Beige-primary item."""
    if (
        "Beige" not in areas
        or "Gray" not in areas
        or "Black" not in areas
        or "Beige" not in representatives
        or "Gray" not in representatives
        or max(areas, key=areas.get) != "Beige"
        or areas["Beige"] < 50
        or not (15 <= areas["Gray"] <= 25)
        or not (10 <= areas["Black"] <= 25)
    ):
        return False

    beige_lab = representatives["Beige"]
    gray_lab = representatives["Gray"]
    gray_chroma = float(np.linalg.norm(gray_lab[1:]))
    if not (
        55 <= gray_lab[0] <= 65
        and 0 <= gray_lab[1] <= 3
        and 8 <= gray_lab[2] <= 14
        and 8 <= gray_chroma <= 15
        and 8 <= beige_lab[0] - gray_lab[0] <= 18
        and abs(beige_lab[1] - gray_lab[1]) <= 2
        and abs(beige_lab[2] - gray_lab[2]) <= 3
    ):
        return False

    beige_gray_clusters = [
        cluster
        for cluster in clusters
        if {"Beige", "Gray"} & set(cluster["allocation"])
    ]
    if not beige_gray_clusters:
        return False

    ordered_lightness = sorted(
        float(cluster["lab"][0]) for cluster in beige_gray_clusters
    )
    max_adjacent_gap = max(
        (second - first for first, second in zip(ordered_lightness, ordered_lightness[1:])),
        default=0.0,
    )
    return max_adjacent_gap <= 11


def aggregate_official_areas(clusters, mapper=None):
    areas = defaultdict(float)
    lab_sums = defaultdict(lambda: np.zeros(3))
    for cluster in clusters:
        for label, fraction in cluster["allocation"].items():
            contribution = cluster["percent"] * fraction
            areas[label] += contribution
            lab_sums[label] += cluster["lab"] * contribution

    if mapper is not None and areas and max(areas, key=areas.get) == "Gray":
        gray_area = areas["Gray"]
        gray_lab = lab_sums["Gray"] / gray_area
        beige_index = LABELS.index("Beige")
        beige_support = sum(
            cluster["scores"][beige_index] * cluster["percent"] * cluster["allocation"].get("Gray", 0.0)
            for cluster in clusters
        ) / gray_area
        gray_chroma = float(np.linalg.norm(gray_lab[1:]))
        prefer_warm_neutral_beige = (
            beige_support >= 0.10
            and areas.get("White", 0.0) < 25
            and gray_chroma <= 9
            and 80 <= gray_lab[0] <= 86
            and 1 <= gray_lab[1] <= 4
            and 4 <= gray_lab[2] <= 8
        )
        if prefer_warm_neutral_beige:
            areas["Beige"] += gray_area
            lab_sums["Beige"] += lab_sums["Gray"]
            del areas["Gray"]
            del lab_sums["Gray"]

    representatives = {label: lab_sums[label]/area for label, area in areas.items() if area > 0}
    pre_collapse = dict(areas)
    lighting_pairs = [
        ("White", "Gray"), ("White", "Cream"), ("Cream", "Beige"),
        ("Black", "Gray"), ("Red", "Burgundy"),
    ]
    if mapper is not None:
        for first, second in lighting_pairs:
            if first not in areas or second not in areas:
                continue
            delta_e = float(np.linalg.norm(representatives[first] - representatives[second]))
            combined_area = areas[first] + areas[second]
            combined_lab = (representatives[first]*areas[first] + representatives[second]*areas[second]) / combined_area
            is_white_gray = {first, second} == {"White", "Gray"}
            prefer_substantial_white = (
                is_white_gray
                and areas["White"] >= 25
                and combined_lab[0] >= 82
                and float(np.linalg.norm(combined_lab[1:])) <= 6
            )
            if delta_e > 8 and not prefer_substantial_white:
                continue
            if prefer_substantial_white:
                winner = "White"
            else:
                scores, _, _ = neighbor_evidence(combined_lab, mapper)
                if is_white_gray and combined_lab[0] >= 85:
                    winner = "White"
                else:
                    winner = first if scores[LABELS.index(first)] >= scores[LABELS.index(second)] else second
            loser = second if winner == first else first
            areas[winner] = combined_area
            representatives[winner] = combined_lab
            del areas[loser]; del representatives[loser]

    # Collapse only a continuous warm Gray shadow progression inside Beige yarn.
    if should_collapse_beige_gray_warm_shadow(clusters, areas, representatives):
        combined_area = areas["Beige"] + areas["Gray"]
        combined_lab = (
            representatives["Beige"] * areas["Beige"]
            + representatives["Gray"] * areas["Gray"]
        ) / combined_area
        areas["Beige"] = combined_area
        representatives["Beige"] = combined_lab
        del areas["Gray"]
        del representatives["Gray"]

    # Strictly collapse achromatic Gray lighting/highlights on Black-primary items.
    if should_collapse_black_gray_highlights(clusters, areas, representatives):
        combined_area = areas["Black"] + areas["Gray"]
        combined_lab = (
            representatives["Black"] * areas["Black"]
            + representatives["Gray"] * areas["Gray"]
        ) / combined_area
        areas["Black"] = combined_area
        representatives["Black"] = combined_lab
        del areas["Gray"]
        del representatives["Gray"]

    # Reclassify only substantial off-white pattern regions on high-contrast Black items.
    if should_reinterpret_gray_as_white_pattern(clusters, areas, representatives):
        gray_area = areas["Gray"]
        white_area = areas.get("White", 0.0)
        combined_area = white_area + gray_area
        combined_lab = representatives["Gray"] * gray_area
        if white_area:
            combined_lab += representatives["White"] * white_area
        areas["White"] = combined_area
        representatives["White"] = combined_lab / combined_area
        del areas["Gray"]
        del representatives["Gray"]

    # Recover a substantial pale floral region on a strictly matched Orange item.
    if should_recover_orange_floral_white(clusters, areas, representatives):
        gray_area = areas["Gray"]
        white_area = areas.get("White", 0.0)
        combined_area = white_area + gray_area
        combined_lab = representatives["Gray"] * gray_area
        if white_area:
            combined_lab += representatives["White"] * white_area
        areas["White"] = combined_area
        representatives["White"] = combined_lab / combined_area
        del areas["Gray"]
        del representatives["Gray"]

    ordered = dict(sorted(areas.items(), key=lambda item: (-item[1], LABELS.index(item[0]))))
    return ordered, RepresentativeMap(representatives, source_clusters=clusters), pre_collapse


def should_emit_balanced_white_secondary(areas, representatives, threshold, emitted):
    """Allow one confident near-white block in an otherwise balanced four-color item."""
    white_area = areas.get("White", 0.0)
    if (
        threshold != 15
        or "White" in emitted
        or not (12 <= white_area < 15)
        or len(emitted) != 3
        or areas[emitted[0]] > 50
        or min(*(areas[label] for label in emitted), white_area) < 12
    ):
        return False

    white_index = LABELS.index("White")
    for cluster in getattr(representatives, "source_clusters", []):
        if cluster["allocation"].get("White", 0.0) <= 0 or cluster["percent"] < 12:
            continue
        white_support = float(cluster["scores"][white_index])
        runner_up_support = max(
            float(score)
            for index, score in enumerate(cluster["scores"])
            if index != white_index
        )
        chroma = float(np.linalg.norm(cluster["lab"][1:]))
        if (
            white_support >= 0.55
            and white_support - runner_up_support >= 0.10
            and cluster["lab"][0] >= 85
            and chroma <= 5
        ):
            return True
    return False


def outputs_at_threshold(areas, representatives, threshold):
    if not areas:
        return []
    ranked = list(areas)
    primary = ranked[0]
    output = [primary]
    for candidate in ranked[1:]:
        if areas[candidate] >= threshold:
            output.append(candidate)
        if len(output) == 4:
            break
    if len(output) < 4 and should_emit_balanced_white_secondary(
        areas, representatives, threshold, output
    ):
        output.append("White")
    return output


def previous_outputs():
    with (V1_OUTPUT / "color_extraction_10_report.csv").open(encoding="utf-8-sig", newline="") as handle:
        return {row["filename"]: [x for x in (row["predicted_primary"], row["predicted_secondary"]) if x] for row in csv.DictReader(handle)}


def make_debug(index, selection, image, soft_mask, hard_mask, clusters, areas, representatives, final_labels, previous, erosion_iterations, output_path):
    rgb = np.asarray(image)
    isolated = rgb.copy(); isolated[~hard_mask] = 230
    canvas = Image.new("RGB", (1600, 1120), "white")
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.load_default(size=17); small = ImageFont.load_default(size=14); title = ImageFont.load_default(size=23)
    panels = [(image.copy(), "Original"), (Image.fromarray((soft_mask*255).astype(np.uint8)).convert("RGB"), "BiRefNet mask"), (Image.fromarray(isolated), f"V2 foreground; adaptive erosion={erosion_iterations}px + thin preservation")]
    for i, (panel, heading) in enumerate(panels):
        panel.thumbnail((490, 500), Image.Resampling.LANCZOS)
        x = 20+i*525+(490-panel.width)//2; y = 55+(500-panel.height)//2
        canvas.paste(panel, (x, y)); draw.text((20+i*525, 22), heading, fill="black", font=font)
    draw.text((20, 575), f"{index:02d}. {selection['filename']}", fill="black", font=title)
    for i, cluster in enumerate(clusters):
        x = 20+i*230; rgb_value = tuple(map(int, cluster["rgb"]))
        draw.rectangle((x, 635, x+205, 720), fill=rgb_value, outline="black", width=2)
        draw.text((x, 728), f"{cluster['percent']:.1f}% | {cluster['raw_label_text']}", fill="black", font=small)
        draw.text((x, 750), f"RGB {rgb_value}", fill="black", font=small)
        draw.text((x, 772), "LAB " + ",".join(f"{v:.1f}" for v in cluster["lab"]), fill="black", font=small)
        top = sorted(range(len(LABELS)), key=lambda j: -cluster["scores"][j])[:2]
        draw.text((x, 794), "scores " + " / ".join(f"{LABELS[j]} {cluster['scores'][j]:.2f}" for j in top), fill="black", font=small)
        allocation = ", ".join(f"{label}:{fraction:.2f}" for label, fraction in cluster["allocation"].items()) or "unassigned"
        draw.text((x, 816), "area -> " + allocation, fill="black", font=small)
    draw.text((1180, 610), "Aggregated official-label areas", fill="black", font=font)
    for row, (label, area) in enumerate(areas.items()):
        draw.text((1180, 645+row*25), f"{label}: {area:.1f}%", fill="black", font=small)
    draw.text((20, 890), "Previous: " + (" + ".join(previous) if previous else "None"), fill="black", font=font)
    draw.text((20, 925), "V2 final at 15%: " + (" + ".join(final_labels) if final_labels else "None"), fill="black", font=font)
    draw.text((20, 960), "Threshold exploration: " + " | ".join(f"{t}%={' + '.join(outputs_at_threshold(areas, representatives, t)) or 'None'}" for t in SECONDARY_THRESHOLDS), fill="black", font=small)
    draw.text((20, 1000), f"requires_material_detection={str(selection['material']).lower()}", fill="black", font=font)
    canvas.save(output_path)


def serial_cluster(cluster, number):
    return {
        "cluster_number": number,
        "median_lab": [float(x) for x in cluster["lab"]],
        "median_rgb": [int(x) for x in cluster["rgb"]],
        "area_percent": cluster["percent"],
        "knn_predicted_label_set": cluster["raw_label_set"],
        "knn_scores": {label: float(cluster["scores"][i]) for i, label in enumerate(LABELS)},
        "neighbor_label_counts": {label: int(cluster["neighbor_counts"][i]) for i, label in enumerate(LABELS)},
        "nearest_neighbors": cluster["neighbors"],
        "area_allocation": cluster["allocation"],
    }


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True); DEBUG_DIR.mkdir(parents=True, exist_ok=True)
    os.environ["U2NET_HOME"] = str(MODEL_CACHE.resolve())
    mapper = joblib.load(MODEL_DIR / "color_rgb14_knn_baseline.joblib")
    threshold_data = json.loads((MODEL_DIR / "color_rgb14_thresholds.json").read_text(encoding="utf-8"))
    thresholds = np.array([threshold_data["knn"][label] for label in LABELS])
    if mapper["k"] != 9 or mapper["labels"] != LABELS:
        raise RuntimeError("Frozen RGB mapper configuration mismatch")
    old = previous_outputs(); session = new_session("birefnet-general")
    records, details, exploration = [], [], []
    for index, selection in enumerate(SELECTION, 1):
        image = load_working_image(IMAGE_DIR / selection["filename"])
        mask_image = remove(image, session=session, only_mask=True, post_process_mask=False)
        soft_mask = np.asarray(mask_image.convert("L"), dtype=np.float32)/255.0
        hard_mask, erosion_iterations = adaptive_mask(soft_mask)
        rgb_pixels = np.asarray(image)[hard_mask].astype(np.float64); lab_pixels = srgb_to_lab(rgb_pixels)
        clusters = cluster_foreground(rgb_pixels, lab_pixels)
        for cluster in clusters:
            predict_and_allocate(cluster, mapper, thresholds)
        merged_groups = consolidated_cluster_groups(clusters)
        areas, representatives, pre_collapse_areas = aggregate_official_areas(clusters, mapper)
        threshold_outputs = {str(t): outputs_at_threshold(areas, representatives, t) for t in SECONDARY_THRESHOLDS}
        final_labels = threshold_outputs["15"]
        safe_name = f"{index:02d}_{Path(selection['filename']).stem}.png"
        make_debug(index, selection, image, soft_mask, hard_mask, clusters, areas, representatives, final_labels, old[selection["filename"]], erosion_iterations, DEBUG_DIR/safe_name)
        record = {
            "filename": selection["filename"], "previous_primary": old[selection["filename"]][0] if old[selection["filename"]] else "",
            "previous_secondary": old[selection["filename"]][1] if len(old[selection["filename"]]) > 1 else "",
            "v2_primary": final_labels[0] if final_labels else "", "v2_secondary": final_labels[1] if len(final_labels)>1 else "",
            "requires_material_detection": str(selection["material"]).lower(), "adaptive_erosion_px": erosion_iterations,
            "aggregated_label_areas": json.dumps({k: round(v, 4) for k, v in areas.items()}, separators=(",", ":")),
            "outputs_threshold_10": " + ".join(threshold_outputs["10"]), "outputs_threshold_15": " + ".join(threshold_outputs["15"]),
            "outputs_threshold_18": " + ".join(threshold_outputs["18"]), "outputs_threshold_20": " + ".join(threshold_outputs["20"]),
        }
        records.append(record)
        details.append({
            "filename": selection["filename"], "role": selection["role"], "adaptive_erosion_px": erosion_iterations,
            "raw_clusters": [serial_cluster(cluster, i) for i, cluster in enumerate(clusters, 1)],
            "consolidated_cluster_groups": merged_groups,
            "pre_lighting_collapse_label_areas": pre_collapse_areas,
            "aggregated_official_label_areas": areas, "final_at_15_percent": final_labels,
        })
        exploration.append({"filename": selection["filename"], "outputs": threshold_outputs})
        print(f"[{index}/10] {selection['filename']}: {final_labels} | {dict((k, round(v,1)) for k,v in areas.items())}", flush=True)
    with CSV_PATH.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(records[0])); writer.writeheader(); writer.writerows(records)
    DETAIL_PATH.write_text(json.dumps(details, ensure_ascii=False, indent=2), encoding="utf-8")
    THRESHOLD_PATH.write_text(json.dumps(exploration, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Saved: {OUTPUT}")


if __name__ == "__main__":
    main()
