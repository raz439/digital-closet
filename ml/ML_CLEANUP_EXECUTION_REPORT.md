# ML Cleanup Execution Report

Executed 2026-11-04. Sole authority: `ml/ML_CLEANUP_AUDIT.md` and the user's explicit cleanup instructions.

## Summary

| Operation | Count |
| --- | ---: |
| Deleted files | 11 |
| Deleted empty folders | 12 |
| Archived files | 16 |
| Archived source folders | 7 |
| Existing documentation files updated | 3 |
| Protected files changed | 0 |

Seven archived source directories were relocated via three top-level model-bundle renames. New grouping directories are not counted as archived source folders.

## Deleted items

Only explicit DELETE_CANDIDATE rows were removed. Every directory's descendants were checked against the audit, then the directory was verified empty immediately before rmdir. No recursive deletion was used. Both placeholder parents contained substantive files.

### Files

- `ml/dataset/raw/.gitkeep`
- `ml/dataset/raw/images/Shoes/Ballet Flats/desktop.ini`
- `ml/dataset/raw/images/Shoes/Heels/desktop.ini`
- `ml/dataset/raw/images/Shoes/Other/desktop.ini`
- `ml/dataset/raw/images/Shoes/Sandals/desktop.ini`
- `ml/dataset/raw/images/Shoes/desktop.ini`
- `ml/models/.gitkeep`
- `ml/scripts/__pycache__/color_prediction_service.cpython-312.pyc`
- `ml/scripts/__pycache__/run_color_extraction_10.cpython-312.pyc`
- `ml/scripts/__pycache__/run_color_extraction_10_v2.cpython-312.pyc`
- `ml/scripts/__pycache__/serve_category_model.cpython-312.pyc`

### Empty folders

- `ml/dataset/colors/targeted_collection/blue_white_gray_controls/`
- `ml/dataset/colors/targeted_collection/dark_blue/`
- `ml/dataset/colors/targeted_collection/dark_brown/`
- `ml/dataset/colors/targeted_collection/dark_gray/`
- `ml/dataset/colors/targeted_collection/pale_yellow/`
- `ml/dataset/colors/targeted_collection/yellow_green/`
- `ml/dataset/colors/targeted_collection/`
- `ml/experiments/category_external_80/baseline/`
- `ml/experiments/category_external_80/v2/`
- `ml/experiments/color_benchmark_30/`
- `ml/experiments/color_extraction_10_v2/`
- `ml/scripts/__pycache__/`

## Archived items

Only ARCHIVE files moved. All retain identical SHA-256, byte size and modification timestamp. No file was overwritten.

| Original path | Archive path |
| --- | --- |
| `ml/category_mapping_audit.csv` | `ml/archive/historical_reports/category_mapping_audit.csv` |
| `ml/experiments/color_extraction_10/color_extraction_10_report.csv` | `ml/archive/historical_reports/color_extraction_10/color_extraction_10_report.csv` |
| `ml/models/category_v2/category_model_v2.keras` | `ml/archive/category_v2/models/category_v2/category_model_v2.keras` |
| `ml/models/color/color_rgb14_knn_baseline.joblib` | `ml/archive/color_rgb14/color_rgb14_knn_baseline.joblib` |
| `ml/models/color/color_rgb14_thresholds.json` | `ml/archive/color_rgb14/color_rgb14_thresholds.json` |
| `ml/models/type/accessories/class_names.json` | `ml/archive/type_models/models/type/accessories/class_names.json` |
| `ml/models/type/accessories/model.keras` | `ml/archive/type_models/models/type/accessories/model.keras` |
| `ml/models/type_v2/bottoms/class_names_v2.json` | `ml/archive/type_models/models/type_v2/bottoms/class_names_v2.json` |
| `ml/models/type_v2/bottoms/model_v2.keras` | `ml/archive/type_models/models/type_v2/bottoms/model_v2.keras` |
| `ml/models/type_v2/dresses-jumpsuits/class_names_v2.json` | `ml/archive/type_models/models/type_v2/dresses-jumpsuits/class_names_v2.json` |
| `ml/models/type_v2/dresses-jumpsuits/model_v2.keras` | `ml/archive/type_models/models/type_v2/dresses-jumpsuits/model_v2.keras` |
| `ml/models/type_v2/tops/class_names_v2.json` | `ml/archive/type_models/models/type_v2/tops/class_names_v2.json` |
| `ml/models/type_v2/tops/model_v2.keras` | `ml/archive/type_models/models/type_v2/tops/model_v2.keras` |
| `ml/scripts/train_category_v2.py` | `ml/archive/category_v2/scripts/train_category_v2.py` |
| `ml/scripts/train_type_baselines.py` | `ml/archive/type_models/scripts/train_type_baselines.py` |
| `ml/scripts/train_type_v2.py` | `ml/archive/type_models/scripts/train_type_v2.py` |

### Source folders relocated

- `ml/models/category_v2/`
- `ml/models/type/`
- `ml/models/type/accessories/`
- `ml/models/type_v2/`
- `ml/models/type_v2/bottoms/`
- `ml/models/type_v2/dresses-jumpsuits/`
- `ml/models/type_v2/tops/`

### Final archive structure

```text
ml/archive/
  category_v2/
  category_v2/models/
  category_v2/models/category_v2/
  category_v2/models/category_v2/category_model_v2.keras
  category_v2/scripts/
  category_v2/scripts/train_category_v2.py
  color_rgb14/
  color_rgb14/color_rgb14_knn_baseline.joblib
  color_rgb14/color_rgb14_thresholds.json
  historical_reports/
  historical_reports/category_mapping_audit.csv
  historical_reports/color_extraction_10/
  historical_reports/color_extraction_10/color_extraction_10_report.csv
  type_models/
  type_models/models/
  type_models/models/type/
  type_models/models/type/accessories/
  type_models/models/type/accessories/class_names.json
  type_models/models/type/accessories/model.keras
  type_models/models/type_v2/
  type_models/models/type_v2/bottoms/
  type_models/models/type_v2/bottoms/class_names_v2.json
  type_models/models/type_v2/bottoms/model_v2.keras
  type_models/models/type_v2/dresses-jumpsuits/
  type_models/models/type_v2/dresses-jumpsuits/class_names_v2.json
  type_models/models/type_v2/dresses-jumpsuits/model_v2.keras
  type_models/models/type_v2/tops/
  type_models/models/type_v2/tops/class_names_v2.json
  type_models/models/type_v2/tops/model_v2.keras
  type_models/scripts/
  type_models/scripts/train_type_baselines.py
  type_models/scripts/train_type_v2.py
```

### Bundle relationships and replay limitations

- Category V2 weights and trainer retain models/category_v2/ and scripts/ relationships within the category_v2 bundle. The V2 class-order sidecar was already absent. Baseline class_names.json was not moved or paired with V2.
- Type trainers remain beside one another under type_models/scripts/, preserving their local import relationship. Each Type model retains its matching class-name JSON beside its binary.
- Archived trainers still derive ROOT from their new script paths. Their dataset paths, missing historical test workbooks and the category V2 cascade's references to the separately archived Type models require deliberate original-path restoration and revalidation. No code was edited; do not execute archived trainers in place.
- RGB14 model and thresholds are together under color_rgb14/. The current RGB13 trainer's dependency ml/models/color/color_rgb14_validation_report.json remains unchanged at its original path.
- Both live extraction helper modules remain under ml/scripts/. Their historical standalone entrypoints still reference the old RGB14 model/threshold and report paths. Standalone replay requires deliberate restoration of those assets. Active imported helpers do not load archived assets.
- ml/experiments/color_extraction_10/ remains present and empty as the configured runtime-cache parent. No cache/model download occurred.
- Repository-wide search found retained historical references in archived trainers, the standalone extraction entrypoints, the original audit, project-files.txt and existing .gitignore exceptions. These were preserved rather than editing code, provenance or Git policy. Authorized docs now show the new paths.
- Archived binaries remain subject to existing Git ignore rules; local archive presence does not make them versioned.

## Documentation updated

- `ml/README.md`
- `ml/ARTIFACTS.md`
- `ml/experiments/README.md`

Changes were limited to relocated paths, removed empty output placeholders and small archive/replay notes. Unrelated documentation was not rewritten. This execution report is the only new documentation file.

## Verification performed

- Recorded SHA-256, size and modification timestamp for 5862 files before cleanup: all ml/ files, all src/ and root scripts/ files, and root JSON/Markdown/TypeScript/JavaScript configuration/documentation files.
- Checked every deletion/archive source against its explicit audit classification and baseline SHA-256. No unaudited descendant was moved within a model bundle.
- Re-hashed afterward: 5832 protected files unchanged, including raw/evaluation images, active models/runtime code, labels/workbooks, color datasets, splits, manifests, targeted_data_gaps.csv, the original audit and CHECK_MANUALLY files.
- Exact post-cleanup inventory matches the original minus 11 approved deletions, substituting 16 archived paths and allowing only three authorized documentation edits. This report was then created.
- Raw images: 5280 before / 5280 after. Evaluation images under ml/dataset/test/: 440 before / 440 after. SHA-256, bytes and modification timestamps are unchanged for every image.
- Statically evaluated server/service model-path constants and the current RGB13 trainer's OLD_REPORT. All six asset paths resolve; JSON contracts parse:
  - `ml/models/category_model.keras`
  - `ml/models/class_names.json`
  - `ml/models/color/rgb13_v2/color_rgb13_knn_v2.joblib`
  - `ml/models/color/rgb13_v2/color_rgb13_thresholds_v2.json`
  - `ml/models/color/rgb13_v2/color_rgb13_class_names_v2.json`
  - `ml/models/color/color_rgb14_validation_report.json`
- In-memory syntax compilation passed for all 14 retained/archived Python scripts without writing bytecode.
- Both run_color_extraction_10 helper modules resolve from their original directory through Python's static module finder. Imported local symbols exist. Project modules were not executed/imported.
- Verification was static, not an end-to-end runtime test. No model load, inference, server startup, downloads, training, evaluation or data generation occurred. Frontend checks were unnecessary because no app code changed.

## Skipped or preserved items

No unexpected content or missing eligible candidate was found; no eligible requested file move/deletion was skipped. The ARCHIVE directory ml/experiments/color_extraction_10/ was intentionally preserved under the explicit runtime-cache exception; only its historical CSV moved.
No KEEP_CURRENT, KEEP_REPRODUCIBILITY or CHECK_MANUALLY file changed, except the three documentation updates expressly authorized by the user.

## Git status summary

Pre-existing application edits, taxonomy helpers/regression scripts, untracked audit/project-files.txt and deleted legacy evaluation/workbook files were preserved. No reset, staging, commit or persistent Git-configuration change was performed.

New Git status entries observed before writing this report:

```text
 M ml/ARTIFACTS.md
 M ml/README.md
 D ml/category_mapping_audit.csv
 D ml/dataset/raw/.gitkeep
 M ml/experiments/README.md
 D ml/experiments/color_extraction_10/color_extraction_10_report.csv
 D ml/models/.gitkeep
 D ml/models/color/color_rgb14_thresholds.json
 D ml/models/type/accessories/class_names.json
 D ml/models/type_v2/bottoms/class_names_v2.json
 D ml/models/type_v2/dresses-jumpsuits/class_names_v2.json
 D ml/models/type_v2/tops/class_names_v2.json
 D ml/scripts/train_category_v2.py
 D ml/scripts/train_type_baselines.py
 D ml/scripts/train_type_v2.py
?? ml/archive/
```

This report additionally creates ml/ML_CLEANUP_EXECUTION_REPORT.md. Empty directories and ignored caches/metadata/model binaries may not appear in Git status; filesystem and SHA-256 checks cover them.

## Final confirmation

No image, active model, runtime code, taxonomy, training code content, model content, dataset label or CHECK_MANUALLY item was modified. Only the enumerated approved candidates and authorized documentation were affected.
