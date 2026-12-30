# Digital Closet ML Artifacts

The Digital Closet repository tracks source code, model contracts, canonical labels, and frozen ground-truth definitions. Large trained model binaries and image datasets are intentionally kept outside normal Git history and must be handed off separately to teammates who need them.

**Artifact source:** TBD — shared project storage

Hashes and sizes below describe the current local artifact snapshot. After receiving an artifact, copy it to the exact repository-relative path and verify its SHA-256 hash before use.

## Runtime Model Artifacts

These are the only local-only model binaries required by the local category/color server. The app itself does not use them.

| Destination path | Purpose | Required at runtime | Current loader | Tracked by Git | Current size | Current SHA-256 | If missing |
| --- | --- | --- | --- | --- | ---: | --- | --- |
| `ml/models/category_model.keras` | Frozen broad-category classifier used by `/api/category-prediction` | Yes | `ml/scripts/serve_category_model.py` via `tf.keras.models.load_model()` | No; ignored as a `*.keras` binary | 9,762,712 bytes (about 9.31 MiB) | `D66411ACC99C4C44EE4499B3B2199C107F8390D8F3E13EC266758DF5EF2DB057` | Backend startup fails before either endpoint is served. |
| `ml/models/color/rgb13_v2/color_rgb13_knn_v2.joblib` | Frozen RGB13 CIELAB kNN mapper used by the canonical color pipeline and `/api/color-prediction` | Yes for color prediction | `ml/scripts/color_prediction_service.py` via `joblib.load()`; instantiated lazily by `ml/scripts/serve_category_model.py` | No; ignored as a `*.joblib` binary | 72,401 bytes (about 70.70 KiB) | `BC0C2E61707BD072477FA15B52DFBDD0A7EAA85C50575C7B4F2BBD9159571C70` | Backend and category prediction can start, but the first color request fails and the color endpoint returns an error. |

The class-name and threshold contracts used with these binaries are small and tracked in Git:

- `ml/models/class_names.json`
- `ml/models/color/rgb13_v2/color_rgb13_class_names_v2.json`
- `ml/models/color/rgb13_v2/color_rgb13_thresholds_v2.json`

Do not replace a model binary without keeping it compatible with its tracked contract.

## Dataset Artifacts

| Local-only path | Purpose | Required to run the app | Required for ML development/evaluation | Current local snapshot | Git status |
| --- | --- | --- | --- | --- | --- |
| `ml/dataset/raw/images/` | Internet/catalog image corpus used for category and type dataset preparation, training, and inspection | No | Yes for category/type training or dataset-layout validation | 2,564 files; 440,571,248 bytes (about 420.16 MiB) | Ignored; hand off separately |
| `ml/dataset/test/images/` | Personal wardrobe images used by category evaluation, color benchmarks, safety cohorts, and held-out testing | No | Yes for evaluations or experiments that reference these images | 440 files; 596,092,956 bytes (about 568.48 MiB) | Ignored; hand off separately and preserve holdout semantics |

Canonical labels and ground-truth definitions remain tracked in Git, including:

- `ml/dataset/raw/digital_closet_master_category_type_FINAL.xlsx`
- `ml/dataset/test/wardrobe_category_type_current.xlsx`
- `ml/dataset/test/wardrobe_item_colors_285.xlsx`
- Frozen split and ground-truth files under `ml/dataset/colors/` and `ml/experiments/`

The tracked workbook or ground-truth label is authoritative. Physical image folder placement is an organization and validation aid, not a substitute for the canonical label.

A teammate who is working only on the React application does not need either image collection. A teammate continuing ML training, evaluation, or benchmark reproduction must obtain the appropriate images separately from the project owner or shared project storage.

### Optional / Experimental Model Artifacts

The following local binaries are present in the current workspace but are **not loaded by the deployed backend**. They are useful only when continuing their corresponding historical or experimental model work.

| Path | Status/purpose | Size | SHA-256 |
| --- | --- | ---: | --- |
| `ml/archive/category_v2/models/category_v2/category_model_v2.keras` | Dormant category V2 experiment; not deployed | 9,762,715 bytes | `91D800B6225FCCCA42188F685D2351E8A28178325D014344BBF607E297DA191D` |
| `ml/archive/color_rgb14/color_rgb14_knn_baseline.joblib` | Legacy RGB14/Cream-era color baseline; current runtime uses RGB13 | 75,121 bytes | `5A11E52901067D68C58034B491223D7BF39FC2DC0752AD3197B3B579628CDCF4` |
| `ml/archive/type_models/models/type/accessories/model.keras` | Experimental Accessories type classifier; not exposed by the backend | 9,716,592 bytes | `984819E0B0406C9F36D44D3204D41ABAF9D3262B2D3AB7F979B4FF6A01CEE33E` |
| `ml/archive/type_models/models/type_v2/bottoms/model_v2.keras` | Experimental Bottoms type classifier; not exposed by the backend | 9,716,588 bytes | `AA617E141B8B3CA0B8E443D3C05F61844459037466BA03A912FD2B7E98E592FE` |
| `ml/archive/type_models/models/type_v2/dresses-jumpsuits/model_v2.keras` | Experimental Dresses & Jumpsuits type classifier; not exposed by the backend | 9,670,482 bytes | `082495CC88EDFD4587156185D5D8FD163B5C94E87D32A169519E4E94DB07EA28` |
| `ml/archive/type_models/models/type_v2/tops/model_v2.keras` | Experimental Tops type classifier; not exposed by the backend | 9,747,329 bytes | `2147D97BF0CC8ADAD77ADA1B2D2FB7B5C7EA3C80D1410FD67E2420FE70AE572E` |

These artifacts and their experimental trainers are archived under `ml/archive/`, which contains historical, non-runtime experiments. Do not distribute or describe them as deployed models. Their associated scripts and historical inputs require path restoration and revalidation before further training or evaluation. The legacy RGB14 thresholds are also archived; `ml/models/color/color_rgb14_validation_report.json` remains at its original path for the current RGB13 trainer.

## Installation

1. Obtain the two required runtime model files from the project owner or shared project storage.
2. From the repository root, create the destination directories if they do not already exist:

   ```powershell
   New-Item -ItemType Directory -Force .\ml\models | Out-Null
   New-Item -ItemType Directory -Force .\ml\models\color\rgb13_v2 | Out-Null
   ```

3. Copy each received artifact to its exact destination:

   ```text
   ml/models/category_model.keras
   ml/models/color/rgb13_v2/color_rgb13_knn_v2.joblib
   ```

4. Verify both files and their hashes before starting the server (see [Setup](README.md#setup)).

Do not rename the files or place them in a different model directory. Current backend paths are explicit.

## Verification

Run these commands from the repository root in Windows PowerShell.

Confirm that both required model files exist:

```powershell
Test-Path .\ml\models\category_model.keras
Test-Path .\ml\models\color\rgb13_v2\color_rgb13_knn_v2.joblib
```

Both commands should return `True`.

Compute SHA-256 hashes:

```powershell
Get-FileHash .\ml\models\category_model.keras -Algorithm SHA256
Get-FileHash .\ml\models\color\rgb13_v2\color_rgb13_knn_v2.joblib -Algorithm SHA256
```

Optionally verify file sizes:

```powershell
Get-Item `
  .\ml\models\category_model.keras, `
  .\ml\models\color\rgb13_v2\color_rgb13_knn_v2.joblib |
  Select-Object FullName, Length
```

If a hash differs, do not silently replace the documented artifact. Confirm with the project owner whether a new approved model version is being distributed, and update its contract and artifact documentation together.

## Git Policy

- Trained model binaries and large image datasets must remain outside normal Git history.
- Model metadata, class-name contracts, thresholds, canonical workbooks, manual labels, frozen splits, and ground-truth definitions remain in Git.
- Do not use `git add -f` to force `.keras`, `.joblib`, raw image datasets, or holdout image collections into Git.
- Do not commit virtual environments, model caches, generated predictions, debug panels, or reproducible processed datasets.
- Coordinate any canonical workbook or frozen ground-truth change with the team before committing it.
- When a deployed artifact changes, record its exact path, purpose, size, SHA-256 hash, compatible contract files, and evaluation decision.

## Artifact Source

**Current distribution location:** TBD — shared project storage

No public download URL is currently defined. Obtain authorized artifacts directly from the project owner or the team’s agreed shared project storage.
