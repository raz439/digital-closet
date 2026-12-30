# Digital Closet ML Workspace

## ML Overview

The `ml/` workspace holds the models the team trained, and the experiments behind them:

- Broad eight-class wardrobe category prediction
- Canonical RGB13 color prediction, with separate Gold/Silver routing where supported
- A local Python HTTP server for both

The app no longer uses these models. The vision model on the university's Ollama server now gives the category, colors and details (`backend/app/stages/attributes.py`). The models stay here as a record, and to compare against if the team decides it needs its own model.

The one part of `ml/` the app runs is [`garment_extraction/`](garment_extraction/README.md), a separate service that cuts every garment out of one photo, on our GPU or in a hosted mode without one. The backend calls it with `SEGMENTATION_STAGE=service`.

## Local Prediction Server

The server that ran the category and color models is:

```text
ml/scripts/serve_category_model.py
```

It serves:

```text
POST /api/category-prediction
POST /api/color-prediction
```

It needs these model files:

| Capability | Runtime artifact | Loaded by |
| --- | --- | --- |
| Category prediction | `ml/models/category_model.keras` | `ml/scripts/serve_category_model.py` |
| RGB13 color prediction | `ml/models/color/rgb13_v2/color_rgb13_knn_v2.joblib` | `ml/scripts/color_prediction_service.py` |

These trained binaries are local-only and intentionally ignored by Git. Their required paths, hashes, sizes, installation steps, and missing-file behavior are documented in [`ARTIFACTS.md`](ARTIFACTS.md).

See [Setup](#setup) for how to start it.

## ML Folder Structure

```text
ml/
├── dataset/       Canonical labels, frozen splits, and local image collections
├── experiments/   Frozen evaluation definitions, development sets, and generated outputs
├── garment_extraction/  Service: one photo in, cut-out garments out
├── models/        Tracked model contracts plus local-only trained binaries
├── scripts/       Runtime, preparation, training, evaluation, and historical scripts
├── ARTIFACTS.md   Local model and dataset handoff contract
├── README.md      This workspace guide
└── requirements.txt
```

### `dataset/`

- `raw/` contains authoritative category/type metadata and the local training-image tree.
- `colors/` contains the canonical color source, RGB13 taxonomy contract, frozen split, and targeted collection plan.
- `test/` contains authoritative personal-wardrobe metadata and local-only evaluation images.

### `experiments/`

Contains frozen ground truth, selection provenance, development sets, holdouts, retraining manifests, and regenerable evaluation outputs. An experiment directory does not automatically mean its model or result is deployed.

### `models/`

Contains tracked class-name/threshold contracts and the expected locations of ignored trained binaries. Only the baseline category model and RGB13 color mapper are currently loaded by the app backend.

### `scripts/`

Contains the active backend, reusable color inference wrapper, current data/model workflows, and some historical experiment entrypoints. Check the script-status section below before reusing an older training or evaluation script.

## Canonical Data Sources

Workbook and ground-truth labels are authoritative. Physical image folder placement helps inspection and validation but does not replace the canonical label.

### Category and type

| Purpose | Authoritative source |
| --- | --- |
| Internet/catalog category and type labels | `ml/dataset/raw/digital_closet_master_category_type_FINAL.xlsx` |
| Current personal-wardrobe category/type metadata | `ml/dataset/test/wardrobe_category_type_current.xlsx` |
| External 80-item category evaluation ground truth | `ml/experiments/category_external_80/ground_truth.csv` |

The raw training images are stored locally under `ml/dataset/raw/images/<Category>/<Type>/`. Training joins images to the authoritative workbook; unreviewed or suggested folder placement is not an authoritative label.

### Color

| Purpose | Authoritative source |
| --- | --- |
| Canonical color training source | `ml/dataset/colors/color_shades_final_cleaned_1341_v2_no_cream.csv` |
| Frozen RGB13 train/validation/test split | `ml/dataset/colors/color_rgb13_split_v2.csv` |
| RGB13 class order | `ml/dataset/colors/color_rgb13_class_names_v2.json` |
| Reviewed wardrobe color labels | `ml/dataset/test/wardrobe_item_colors_285.xlsx` |

### Current color evaluation sets

| Set | Ground truth | Intended role |
| --- | --- | --- |
| Tuned 30-image benchmark | `ml/experiments/color_benchmark_30_current/ground_truth.csv` | Regression benchmark; not an unbiased tuning set |
| Development set | `ml/experiments/color_dev_set/ground_truth.csv` | Generalization analysis and approved development experiments |
| Final holdout | `ml/experiments/color_final_holdout_50/ground_truth.csv` | Frozen evaluation set; do not tune against it |

## Experiments

Treat experiment files according to their role:

- **Current benchmark/dev/holdout sets** preserve ground truth and selection provenance. Generated predictions, debug panels, caches, and evaluation summaries can normally be regenerated.
- **Category retraining manifests** under `ml/experiments/category_retrain/` preserve the proposed train/validation membership, split audit, and external-holdout exclusions. The current training scripts do not yet consume these manifests automatically.
- **Historical experiments** such as the original 10-image color extraction runs document earlier development stages. Their names do not imply deployment status.
- **Generated outputs** are generally ignored by Git unless they contain approved manual ground truth or another explicitly retained dependency.

Do not modify a frozen holdout, external evaluation set, or canonical ground-truth file without coordinating with the team. Record each experiment's method and conclusions, but do not commit every generated prediction table, cache, or debug image.

## Models

### Used by the local prediction server

- `ml/models/category_model.keras` — broad category classifier
- `ml/models/color/rgb13_v2/color_rgb13_knn_v2.joblib` — canonical RGB13 color mapper

The corresponding tracked contracts include:

- `ml/models/class_names.json`
- `ml/models/color/rgb13_v2/color_rgb13_class_names_v2.json`
- `ml/models/color/rgb13_v2/color_rgb13_thresholds_v2.json`

### Experimental or dormant

- `ml/archive/category_v2/models/category_v2/` contains a dormant category V2 experiment that no server loads.
- `ml/archive/type_models/models/type/` and `ml/archive/type_models/models/type_v2/` contain partial type-classifier experiments and no server loads them.

### Legacy RGB14

The legacy RGB14 model and thresholds now live under `ml/archive/color_rgb14/`. The local prediction server uses RGB13 instead. `ml/models/color/color_rgb14_validation_report.json` remains in place because the current RGB13 trainer reads it. Legacy artifacts should not be substituted for the RGB13 mapper.

## Training and Evaluation Scripts

### Current runtime and supported workflow

| Script | Current role |
| --- | --- |
| `serve_category_model.py` | Local category/color HTTP server; the app doesn't use it |
| `color_prediction_service.py` | Canonical RGB13 image-to-color inference wrapper |
| `prepare_dataset.py` | Prepares category train/validation folders from the authoritative workbook and raw images |
| `train.py` | Trains the baseline category-model architecture from prepared data |
| `predict.py` | Runs the baseline category model on one image |
| `finalize_color_rgb13_no_cream.py` | Maintains the approved RGB13 source/split contract; use only for intentional dataset finalization |
| `train_color_rgb13_knn_v2.py` | Trains and calibrates the RGB13 kNN mapper from the frozen split |
| `evaluate_color_benchmark_30_current.py` | Regenerates predictions/evaluation for the current 30-image color benchmark |

`run_color_extraction_10.py` and `run_color_extraction_10_v2.py` originated as historical experiments, but the active color service still imports clustering and canonical aggregation helpers from them. Their standalone experiment entrypoints are not the normal current evaluation workflow.

### Historical or requiring contract updates

| Script | Status |
| --- | --- |
| `evaluate_color_rgb13_test_v2.py` | Historical evaluator with old hard-coded split counts; update before reuse |
| `ml/archive/category_v2/scripts/train_category_v2.py` | Dormant V2 trainer referencing historical test inputs that are no longer present |
| `ml/archive/type_models/scripts/train_type_baselines.py` | Type experiment requiring historical test-label contract updates before reuse |
| `ml/archive/type_models/scripts/train_type_v2.py` | Type V2 experiment requiring historical test-label contract updates before reuse |

Do not assume that a script is current solely because its filename contains `v2` or `final`.

## Archive

`ml/archive/` contains historical, non-runtime experiments and must not be treated as active models. Category V2, Type-model bundles, legacy RGB14 model/thresholds, and historical reports were moved there without changing their bytes. See [ML_CLEANUP_EXECUTION_REPORT.md](ML_CLEANUP_EXECUTION_REPORT.md) for original-to-archive paths and replay limitations.

Archived trainers retain their original path assumptions; do not run them in place. The live `run_color_extraction_10*.py` helpers remain under `ml/scripts/`, but their historical standalone entrypoints still expect the archived RGB14 assets and comparison CSV at their old locations. The runtime cache directory `ml/experiments/color_extraction_10/` remains in place.

## Setup

You need Python 3.12. Create the environment at the repository root. It is separate from the backend's `backend/.venv/`; do not share their dependencies.

Windows PowerShell, where `python` must be Python 3.12:

```powershell
python -m venv .venv-type-v2
.\.venv-type-v2\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r ml\requirements.txt
```

macOS/Linux:

```sh
python3.12 -m venv .venv-type-v2
source .venv-type-v2/bin/activate
python -m pip install --upgrade pip
pip install -r ml/requirements.txt
```

[`requirements.txt`](requirements.txt) does not pin versions.

To start the local prediction server on port 8001, put the model files in place ([`ARTIFACTS.md`](ARTIFACTS.md)) and run, in the same environment:

```sh
python ml/scripts/serve_category_model.py
```

## Local-Only Data

The following are intentionally excluded from normal Git history:

- `ml/dataset/raw/images/`
- `ml/dataset/test/images/`
- Prepared/reproducible image datasets
- `.keras`, `.joblib`, and other large model binaries
- Python virtual environments such as `.venv-type-v2/`
- Model caches, generated predictions, debug images, and evaluation output

Canonical workbooks, manual labels, frozen split definitions, model metadata, and ground-truth files remain tracked. Teammates working on ML need a separate authorized handoff of the relevant images and model binaries.

## Current Known Gaps

- Some historical filenames still use `v2`, `current`, `final`, or experiment-specific names that do not by themselves indicate deployment status.
- The active color service still imports shared helpers from historically named 10-image extraction scripts.
- Older category/type training scripts reference historical test contracts and need updates before they can be reused safely.
- Category retraining manifests exist, but no current trainer consumes them automatically.
- Model and image artifact distribution remains external to Git: **TBD — shared project storage**.
- Python dependency reproducibility is being improved; verify the current environment before long training or evaluation runs.
