# ML Experiment Index

This directory contains frozen evaluation definitions, development datasets, retraining support, historical experiments, and regenerable outputs. A folder’s presence does not mean its model or results are deployed.

Manual ground-truth files and approved selection manifests are canonical experiment inputs. Predictions, evaluation summaries, checkpoints, caches, debug panels, and plots are normally generated/reproducible and should not be committed unless a task identifies a specific reproducibility need.

## Current Experiment Folders

| Folder | Classification | Purpose | Manual ground truth | Safe to modify? | Current code usage | Generated outputs |
| --- | --- | --- | --- | --- | --- | --- |
| `category_external_80/` | **FROZEN EVALUATION** | Prediction-blind external category evaluation using 80 personal-wardrobe items, balanced at 10 items per category. `selection_audit.json` records selection/externality provenance. | Yes: `ground_truth.csv` | **No.** Keep membership and labels frozen unless the team formally corrects an authoritative label. | No current runtime code reads it. It remains the canonical external category evaluation definition. | `baseline/` and `v2/` are output locations for predictions, errors, metrics, and confusion matrices; their empty directories were removed and may be recreated by an intentional evaluation run. These outputs are reproducible and normally should not be committed. |
| `category_retrain/` | **RETRAINING SUPPORT** | Proposed category retraining split: 1,706 training rows, 427 validation rows, split audit, and exclusions protecting the external holdout. | The manifests derive from authoritative category/type labels rather than adding separate manual ground truth. | Modify only as part of an approved retraining/split revision. Preserve external-holdout exclusions. | No current trainer consumes these manifests automatically. They are support inputs for future retraining work. | Training histories, models, plots, and predictions belong under generated/model outputs and should not normally be committed here. |
| `color_benchmark_30_current/` | **CURRENT / ACTIVE** | Tuned 30-image color regression benchmark used to verify the current canonical color pipeline. It is not an unbiased validation set. | Yes: `ground_truth.csv` | Do not casually change labels. Ground-truth changes require manual semantic review and team agreement. | Read and evaluated by `ml/scripts/evaluate_color_benchmark_30_current.py`. | `predictions.json`, `evaluation.json`, and `debug/` are generated and normally should not be committed. |
| `color_dev_set/` | **DEVELOPMENT SET** | Frozen 60-item color development set used for generalization analysis and approved tuning experiments. It may inform development; it is not a final holdout. | Yes: `ground_truth.csv`; `selection_audit.json` records selection provenance. | Experiments may tune against the set, but do not change membership or labels without an approved authoritative correction. | No current script references the folder directly; experiment scripts may use it explicitly during development work. | Predictions, evaluations, ablation tables, caches, and debug output are reproducible and normally should not be committed. |
| `color_final_holdout_50/` | **FROZEN EVALUATION** | Final 50-item color holdout selected prediction-blind for generalization evaluation. Its inspected results must not become tuning targets. | Yes: `ground_truth.csv`; `selection_audit.json` records selection and exclusions. | **No.** Do not tune on it, replace difficult items, or alter labels except for a formally reviewed authoritative correction. | No current runtime code reads it. It remains the canonical final color evaluation definition. | Predictions and evaluation summaries are generated and normally should not be committed. |
| `color_extraction_10/` | **HISTORICAL / LEGACY** | Original fixed 10-image color extraction experiment. The CSV is archived at `ml/archive/historical_reports/color_extraction_10/color_extraction_10_report.csv`; it is a generated historical baseline, not manual ground truth. This directory remains in place for the configured runtime model cache. | No | Avoid editing the retained report by hand. Regenerate only when deliberately reproducing the historical experiment. | `run_color_extraction_10_v2.py` still expects the CSV at its old location for the historical standalone comparison; deliberate replay requires restoring historical assets. Active color code imports helpers from the related script, but the report is not used by the website runtime. | Additional debug panels and caches are generated and should not normally be committed. |
| `color_extraction_10_v2/` | **HISTORICAL / LEGACY** | Output location for the evidence-aware rerun of the original 10-image experiment. The empty output folder was removed during the approved cleanup. | No current ground truth remains here. | Do not recreate or commit outputs unless intentionally reproducing the historical experiment. | `run_color_extraction_10_v2.py` still defines this output path. The active color service imports helper logic from that script, but it does not depend on this folder. | Reports, cluster details, threshold exploration, and debug panels are generated/reproducible. |
| `color_benchmark_30/` | **HISTORICAL / LEGACY** | Old RGB13 30-image benchmark output location. The empty output folder was removed; it has been superseded by `color_benchmark_30_current/`. | No current ground truth remains here. | Do not add new current results here. Use `color_benchmark_30_current/` for the active benchmark. | Referenced only by the historical `evaluate_color_benchmark_30_rgb13.py`, which is currently not runnable because its old inputs were removed. | All former reports, comparisons, checkpoints, and swatches were generated/reproducible and should not be recommitted. |

## Generated / Reproducible Outputs

The following are normally **GENERATED / REPRODUCIBLE**, even when written inside a current experiment folder:

- Prediction JSON/CSV files
- Evaluation and metric summaries
- Confusion matrices and plots
- Debug images and swatches
- Segmentation/model caches
- Pipeline checkpoints
- Ablation comparison tables generated from canonical inputs

Keep canonical ground truth, reviewed selection provenance, frozen manifests, and approved exclusions. Commit a generated output only when it provides a specific, agreed reproducibility artifact that cannot be represented adequately by the source inputs and documented conclusion.

## Experiment Rules

- Do not tune models, thresholds, or policies against final holdouts or external frozen evaluation sets.
- Do not overwrite frozen or manually reviewed ground truth.
- Keep generated outputs out of Git unless there is a specific documented reason to retain them.
- Record experiment methods, important metric changes, decisions, and conclusions in documentation or focused commits.
- Coordinate with the team before changing a canonical evaluation set, split, exclusion list, or selection manifest.
- Use the development set for approved tuning work; use active benchmarks for regression checks; reserve frozen evaluation sets for honest generalization measurement.

## Archive

`ml/archive/` holds historical, non-runtime experiments and reports, not active models. The original 10-image report is now under `ml/archive/historical_reports/color_extraction_10/`. Live extraction helper scripts and their configured cache directory remain in place. See [the execution report](../ML_CLEANUP_EXECUTION_REPORT.md) for archive mappings and historical replay limitations.
