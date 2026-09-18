"""Run the fixed 10-image garment color extraction experiment."""

import csv
import json
import os
from pathlib import Path

import joblib
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps
from rembg import new_session, remove
from scipy.ndimage import binary_erosion, label as component_labels
from sklearn.cluster import KMeans


ROOT = Path(__file__).resolve().parents[1]
IMAGE_DIR = ROOT / "dataset" / "test" / "images"
MODEL_DIR = ROOT / "models" / "color"
OUTPUT = ROOT / "experiments" / "color_extraction_10"
DEBUG_DIR = OUTPUT / "debug"
MODEL_CACHE = OUTPUT / "_model_cache"
CSV_PATH = OUTPUT / "color_extraction_10_report.csv"
LABELS = ["White", "Cream", "Beige", "Brown", "Black", "Gray", "Blue", "Green", "Yellow", "Orange", "Red", "Pink", "Purple", "Burgundy"]
SEED = 42

SELECTION = [
    {"filename": "טי שירט לבנה.jpg", "role": "white/light on light background", "material": False},
    {"filename": "מכנסי בד פשתן לבן.png", "role": "white/light on light background", "material": False},
    {"filename": "גופיית ריב שחורה.jpeg", "role": "dark garment", "material": False},
    {"filename": "מעיל פוף שחור .png", "role": "dark garment", "material": False},
    {"filename": "קרדיגן אדום.avif", "role": "easy solid color", "material": False},
    {"filename": "גופיית בטן ירוקה.avif", "role": "easy solid color", "material": False},
    {"filename": "גופיית משבצות תכלת לבן.jpg", "role": "substantial two-color garment", "material": False},
    {"filename": "טופ עם הדפס כחול ירוק.webp", "role": "substantial two-color garment", "material": False},
    {"filename": "טי שירט אוברסייז פסים שחור לבן.png", "role": "print/stripe garment", "material": False},
    {"filename": "ג'ינס די98 בהיר.png", "role": "Blue garment (denim fabric) diagnostic", "material": False},
]


def srgb_to_lab(rgb):
    x = np.asarray(rgb, dtype=np.float64) / 255.0
    x = np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)
    xyz = x @ np.array([[0.4124564, 0.2126729, 0.0193339], [0.3575761, 0.7151522, 0.1191920], [0.1804375, 0.0721750, 0.9503041]])
    xyz = xyz / np.array([0.95047, 1.0, 1.08883])
    delta = 6 / 29
    f = np.where(xyz > delta**3, np.cbrt(xyz), xyz / (3 * delta**2) + 4 / 29)
    return np.stack([116*f[..., 1]-16, 500*(f[..., 0]-f[..., 1]), 200*(f[..., 1]-f[..., 2])], axis=-1)


def load_working_image(path, max_side=768):
    with Image.open(path) as source:
        image = ImageOps.exif_transpose(source).convert("RGB")
    scale = min(1.0, max_side / max(image.size))
    if scale < 1:
        image = image.resize((round(image.width*scale), round(image.height*scale)), Image.Resampling.LANCZOS)
    return image


def largest_component(mask):
    components, count = component_labels(mask)
    if count == 0:
        return mask
    sizes = np.bincount(components.ravel())
    sizes[0] = 0
    return components == sizes.argmax()


def knn_scores(lab, model):
    distance = np.sqrt(((model["train_lab"] - lab) ** 2).sum(axis=1))
    indices = np.argpartition(distance, model["k"]-1)[:model["k"]]
    weights = 1.0 / np.maximum(distance[indices], 1e-6)
    return (model["train_targets"][indices] * weights[:, None]).sum(axis=0) / weights.sum()


def mapped_label(lab, model, thresholds):
    scores = knn_scores(lab, model)
    selected = [label for label, score, threshold in zip(LABELS, scores, thresholds) if score >= threshold]
    return " + ".join(selected) if selected else "Unmapped", scores


def cluster_foreground(rgb_pixels, lab_pixels):
    rng = np.random.default_rng(SEED)
    fit_indices = rng.choice(len(lab_pixels), min(100_000, len(lab_pixels)), replace=False)
    model = KMeans(n_clusters=5, random_state=SEED, n_init=20).fit(lab_pixels[fit_indices])
    assignments = model.predict(lab_pixels)
    clusters = []
    for cluster_id in range(5):
        member = assignments == cluster_id
        median_rgb = np.median(rgb_pixels[member], axis=0).round().astype(int)
        median_lab = np.median(lab_pixels[member], axis=0)
        clusters.append({
            "id": cluster_id,
            "rgb": median_rgb,
            "lab": median_lab,
            "percent": float(member.mean() * 100),
            "member": member,
        })
    return sorted(clusters, key=lambda cluster: cluster["percent"], reverse=True)


def merge_clusters(clusters, mapper, thresholds, rgb_pixels, lab_pixels):
    for cluster in clusters:
        cluster["label"], cluster["scores"] = mapped_label(cluster["lab"], mapper, thresholds)
    parent = list(range(len(clusters)))
    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x
    def union(a, b):
        a, b = find(a), find(b)
        if a != b:
            parent[b] = a
    for i in range(len(clusters)):
        for j in range(i+1, len(clusters)):
            delta_e = float(np.linalg.norm(clusters[i]["lab"] - clusters[j]["lab"]))
            if clusters[i]["label"] == clusters[j]["label"] or delta_e <= 8:
                union(i, j)
    merged = []
    for root in sorted({find(i) for i in range(len(clusters))}):
        members = [i for i in range(len(clusters)) if find(i) == root]
        pixel_mask = np.logical_or.reduce([clusters[i]["member"] for i in members])
        median_rgb = np.median(rgb_pixels[pixel_mask], axis=0).round().astype(int)
        median_lab = np.median(lab_pixels[pixel_mask], axis=0)
        label, scores = mapped_label(median_lab, mapper, thresholds)
        merged.append({"rgb": median_rgb, "lab": median_lab, "percent": float(pixel_mask.mean()*100), "label": label, "scores": scores})
    return sorted(merged, key=lambda item: item["percent"], reverse=True)


def make_debug(index, selection, image, soft_mask, hard_mask, clusters, final_labels, output_path):
    rgb = np.asarray(image)
    isolated = rgb.copy()
    isolated[~hard_mask] = 230
    canvas = Image.new("RGB", (1500, 920), "white")
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.load_default(size=18)
    title_font = ImageFont.load_default(size=24)
    panel_size = (460, 540)
    panels = [
        (image.copy(), "Original"),
        (Image.fromarray((soft_mask*255).astype(np.uint8)).convert("RGB"), "BiRefNet soft mask"),
        (Image.fromarray(isolated), "Accepted foreground: alpha >= 0.8, eroded 3 px"),
    ]
    for i, (panel, title) in enumerate(panels):
        panel.thumbnail(panel_size, Image.Resampling.LANCZOS)
        x = 20 + i*493 + (panel_size[0]-panel.width)//2
        y = 55 + (panel_size[1]-panel.height)//2
        canvas.paste(panel, (x, y))
        draw.text((20+i*493, 25), title, fill="black", font=font)
    draw.text((20, 610), f"{index:02d}. {selection['filename']}", fill="black", font=title_font)
    for i, cluster in enumerate(clusters):
        x = 20 + i*220
        rgb_value = tuple(map(int, cluster["rgb"]))
        draw.rectangle((x, 675, x+195, 765), fill=rgb_value, outline="black", width=2)
        draw.text((x, 775), f"{cluster['percent']:.1f}% | {cluster['label']}", fill="black", font=font)
        draw.text((x, 800), str(rgb_value), fill="black", font=font)
    draw.text((1140, 650), f"Role: {selection['role']}", fill="black", font=font)
    draw.text((1140, 700), "Final colors:", fill="black", font=font)
    draw.text((1140, 730), " + ".join(final_labels) if final_labels else "None", fill="black", font=font)
    draw.text((1140, 790), f"Material detection: {str(selection['material']).lower()}", fill="black", font=font)
    canvas.save(output_path)


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    DEBUG_DIR.mkdir(parents=True, exist_ok=True)
    MODEL_CACHE.mkdir(parents=True, exist_ok=True)
    os.environ["U2NET_HOME"] = str(MODEL_CACHE.resolve())
    missing = [item["filename"] for item in SELECTION if not (IMAGE_DIR / item["filename"]).is_file()]
    if missing:
        raise FileNotFoundError("Missing selected images: " + ", ".join(missing))
    mapper = joblib.load(MODEL_DIR / "color_rgb14_knn_baseline.joblib")
    threshold_data = json.loads((MODEL_DIR / "color_rgb14_thresholds.json").read_text(encoding="utf-8"))
    thresholds = np.array([threshold_data["knn"][label] for label in LABELS])
    if mapper["k"] != 9 or mapper["labels"] != LABELS:
        raise RuntimeError("Frozen RGB mapper configuration mismatch")
    session = new_session("birefnet-general")
    records = []
    for index, selection in enumerate(SELECTION, 1):
        image = load_working_image(IMAGE_DIR / selection["filename"])
        mask_image = remove(image, session=session, only_mask=True, post_process_mask=False)
        soft_mask = np.asarray(mask_image.convert("L"), dtype=np.float32) / 255.0
        hard_mask = binary_erosion(soft_mask >= 0.8, iterations=3)
        hard_mask = largest_component(hard_mask)
        if hard_mask.sum() < 100:
            raise RuntimeError(f"Insufficient foreground for {selection['filename']}")
        rgb_array = np.asarray(image)
        rgb_pixels = rgb_array[hard_mask].astype(np.float64)
        lab_pixels = srgb_to_lab(rgb_pixels)
        clusters = cluster_foreground(rgb_pixels, lab_pixels)
        merged = merge_clusters(clusters, mapper, thresholds, rgb_pixels, lab_pixels)
        final_labels = [merged[0]["label"]]
        if len(merged) > 1 and merged[1]["percent"] >= 18:
            final_labels.append(merged[1]["label"])
        final_labels = [label for i, label in enumerate(final_labels) if label != "Unmapped" and label not in final_labels[:i]]
        safe_name = f"{index:02d}_{Path(selection['filename']).stem}.png"
        make_debug(index, selection, image, soft_mask, hard_mask, clusters, final_labels, DEBUG_DIR / safe_name)
        record = {
            "filename": selection["filename"],
            "predicted_primary": final_labels[0] if final_labels else "",
            "predicted_secondary": final_labels[1] if len(final_labels) > 1 else "",
            "requires_material_detection": str(selection["material"]).lower(),
        }
        for cluster_index, cluster in enumerate(clusters, 1):
            record[f"cluster_{cluster_index}_rgb"] = ",".join(map(str, map(int, cluster["rgb"])))
            record[f"cluster_{cluster_index}_percent"] = round(cluster["percent"], 4)
            record[f"cluster_{cluster_index}_label"] = cluster["label"]
        records.append(record)
        print(f"[{index}/10] {selection['filename']}: {final_labels}", flush=True)
    fields = ["filename", "predicted_primary", "predicted_secondary", "requires_material_detection"]
    for i in range(1, 6):
        fields += [f"cluster_{i}_rgb", f"cluster_{i}_percent", f"cluster_{i}_label"]
    with CSV_PATH.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader(); writer.writerows(records)
    (OUTPUT / "selection_manifest.json").write_text(json.dumps(SELECTION, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"CSV: {CSV_PATH}")


if __name__ == "__main__":
    main()
