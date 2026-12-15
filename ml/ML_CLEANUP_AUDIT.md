# 1. Executive Summary

Audit date: 2026-11-04 (Asia/Jerusalem). Analysis only: no cleanup, inference, training, dataset regeneration, code changes or cache generation.
Reviewed **5,787 files and 93 descendant folders**, plus the ml/ container. Raw images (5,280) and personal/evaluation images (440) were inventoried as cohorts, not individually relabeled. Every non-image file and every directory has exactly one classification. The new report is excluded from its own pre-audit inventory.

Current stack: React/Vite -> localhost Python stdlib HTTP service -> baseline TensorFlow/Keras category classifier and RGB13 CIELAB kNN color mapper. Color foreground masking uses rembg/BiRefNet for opaque inputs. No Type models are connected to the app.

Main cleanup opportunities: archive dormant category/Type experiments and legacy RGB14 binary/thresholds; remove bytecode, Windows folder metadata and optional empty scaffolding later. Do NOT archive the two 10-image extraction scripts: they contain live imported color helpers. Do NOT discard the RGB14 validation report: the current RGB13 trainer still reads it.
Existing ARCHIVE files total 48,742,601 bytes; DELETE_CANDIDATE files total only 118,856 bytes. No source image or active model binary is a deletion candidate.

Main handoff risks: authoritative metadata/layout conflicts; missing historical test and frozen-evaluation inputs; incomplete baseline reproducibility; unpinned dependencies; undocumented segmentation-weight handoff; no production API routing in Vite preview.

Counts below expand image cohorts for file counts. Folder classifications are containers, not inherited blanket judgments; table-entry totals include cohort rows.

| Classification | Existing files | Folders including ml/ | Classification table entries |
|---|---:|---:|---:|
| KEEP_CURRENT | 14 | 5 | 19 |
| KEEP_REPRODUCIBILITY | 5739 | 69 | 96 |
| ARCHIVE | 16 | 8 | 24 |
| DELETE_CANDIDATE | 11 | 12 | 23 |
| CHECK_MANUALLY | 7 | 0 | 2 |

# 2. Active Runtime

## Configured runtime and load paths

| Capability | Active artifact | Loader / behavior |
|---|---|---|
| Category | ml/models/category_model.keras and ml/models/class_names.json | serve_category_model.py:16–17,46–47; eagerly loaded at startup |
| Color | ml/models/color/rgb13_v2/color_rgb13_knn_v2.joblib, color_rgb13_class_names_v2.json, color_rgb13_thresholds_v2.json | color_prediction_service.py:23–26,209; lazily instantiated by first color request |
| Segmentation | rembg birefnet-general weights; configured cache ml/experiments/color_extraction_10/_model_cache/ | color_prediction_service._foreground_mask; absent local cache; opaque inputs may trigger download |
| Type | NONE | Only category/color endpoints exist; no frontend Type client or backend Type loader |

Category order is Accessories, Bags, Bottoms, Dresses & Jumpsuits, Jackets & Coats, Knitwear & Sweatshirts, Shoes, Tops. RGB13 mapper labels are White, Beige, Brown, Black, Gray, Blue, Green, Yellow, Orange, Red, Pink, Purple, Burgundy. Gold/Silver are separate evidence-based material routes, not RGB13 model classes.

Verified runtime artifact hashes match ARTIFACTS.md:
- Category: d66411acc99c4c44ee4499b3b2199c107f8390d8f3e13ec266758df5ef2db057 (9,762,712 bytes).
- Color mapper: bc0c2e61707bd072477fa15b52dfbdd0a7eaa85c50575c7b4f2bbd9159571c70 (72,401 bytes).

Startup: npm start -> npm run dev:all -> concurrently dev:frontend (Vite, port 5173) and dev:backend (node scripts/start-ml-backend.mjs). The launcher requires .venv-type-v2/Scripts/python.exe on Windows and runs ml/scripts/serve_category_model.py, binding 127.0.0.1:8000. npm run dev alone runs frontend only. build and preview do not start Python.

Frontend: src/lib/categoryPrediction.ts posts /api/category-prediction (90-second timeout), called by src/components/UploadModal.tsx. src/lib/colorPrediction.ts posts /api/color-prediction (45-second timeout), called by UploadModal.tsx and EditItemModal.tsx. vite.config.ts supplies server.proxy mappings to localhost:8000; preview has headers only, no proxy. src/lib/imageClassifier.ts is a browser-pixel heuristic with empty category/subCategory defaults, not a Type-model runtime.

Runtime helper chain: serve_category_model -> color_prediction_service -> run_color_extraction_10 + run_color_extraction_10_v2. Historical standalone entrypoints load RGB14, but imported current helper calls use the RGB13 mapper and explicitly bind RGB13 label globals. Do not infer runtime model choice from old module constants alone.

Verification boundary: no TCP listener on port 8000 was observed with netstat. Windows process introspection was access-denied. Runtime findings verify configured code/startup paths, not a live inference or remote production deployment. No service or model was started. No repository evidence establishes a separate hosted production model.

# 3. File-by-File Classification

All paths are repository-relative. Folder rows describe containers; child-file classifications override them. KEEP_REPRODUCIBILITY includes frozen evaluation/provenance even where tooling is currently broken. A standalone CLI or manual holdout is not an orphan merely because it has no imports.

| Path | Classification | Why | Referenced by / Used by | Suggested Action |
|---|---|---|---|---|
| ml/ | KEEP_CURRENT | Active mixed-purpose container; child rows override blanket classification. | Runtime/model/startup paths | Keep container; review children separately. |
| ml/.gitignore | KEEP_CURRENT | Active data/artifact tracking policy, not a dispensability list. | Git and handoff docs | Keep. |
| ml/ARTIFACTS.md | KEEP_CURRENT | Runtime paths and verified SHA-256 contract; data inventory stale and storage TBD. | Root README and developer artifact installation | Keep; update inventory/distribution later. |
| ml/README.md | KEEP_CURRENT | Current workspace setup and authoritative-input guide; some historical references stale. | Root README and team setup | Keep; update stale references separately. |
| ml/category_mapping_audit.csv | ARCHIVE | 170-row historical articleType/category mapping review, not current filename labels. | No active code consumer found; tracked historical provenance | Archive as mapping evidence. |
| ml/dataset/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/colors/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/colors/color_rgb13_class_names_v2.json | KEEP_REPRODUCIBILITY | Training class order; byte-identical runtime copy has separate path contract. | RGB13 trainer; finalizer | Keep both copies until consumers are deliberately refactored. |
| ml/dataset/colors/color_rgb13_split_v2.csv | KEEP_REPRODUCIBILITY | Frozen 1,343-row membership: 943 train / 201 validation / 199 test. | RGB13 trainer/evaluator/finalizer | Keep frozen assignments; do not casually regenerate. |
| ml/dataset/colors/color_shades_final_cleaned_1341_v2_no_cream.csv | KEEP_REPRODUCIBILITY | Canonical 1,353-row source despite historical 1341 name; material rows included. | RGB13 finalizer input/output | Keep; filename does not establish row count. |
| ml/dataset/colors/targeted_collection/ | DELETE_CANDIDATE | Empty collection scaffold; no image content or current script consumer. | Manual targeted_data_gaps plan | Optional removal; preserve CSV plan. |
| ml/dataset/colors/targeted_collection/blue_white_gray_controls/ | DELETE_CANDIDATE | Empty collection scaffold; no image content or current script consumer. | Manual targeted_data_gaps plan | Optional removal; preserve CSV plan. |
| ml/dataset/colors/targeted_collection/dark_blue/ | DELETE_CANDIDATE | Empty collection scaffold; no image content or current script consumer. | Manual targeted_data_gaps plan | Optional removal; preserve CSV plan. |
| ml/dataset/colors/targeted_collection/dark_brown/ | DELETE_CANDIDATE | Empty collection scaffold; no image content or current script consumer. | Manual targeted_data_gaps plan | Optional removal; preserve CSV plan. |
| ml/dataset/colors/targeted_collection/dark_gray/ | DELETE_CANDIDATE | Empty collection scaffold; no image content or current script consumer. | Manual targeted_data_gaps plan | Optional removal; preserve CSV plan. |
| ml/dataset/colors/targeted_collection/pale_yellow/ | DELETE_CANDIDATE | Empty collection scaffold; no image content or current script consumer. | Manual targeted_data_gaps plan | Optional removal; preserve CSV plan. |
| ml/dataset/colors/targeted_collection/yellow_green/ | DELETE_CANDIDATE | Empty collection scaffold; no image content or current script consumer. | Manual targeted_data_gaps plan | Optional removal; preserve CSV plan. |
| ml/dataset/colors/targeted_data_gaps.csv | KEEP_REPRODUCIBILITY | Six-row current collection plan, not training labels or runtime thresholds. | Human collection workflow; corresponding empty placeholders | Keep plan; empty collection directories optional. |
| ml/dataset/raw/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/.gitkeep | DELETE_CANDIDATE | Placeholder; parent already contains substantive tracked files. | Git directory scaffold | Optional removal candidate. |
| ml/dataset/raw/digital_closet_master_category_type_FINAL.xlsx | KEEP_REPRODUCIBILITY | Documented authoritative 2,133-row label workbook; matches split-audit source hash. | prepare_dataset; category/Type trainers; split audit | Preserve authority/history; reconcile folder conflicts manually later. |
| ml/dataset/raw/images/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 0. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/<Category>/<Type>/* [image cohort] | KEEP_REPRODUCIBILITY | 5274 labeled originals, grouped without per-image audit. | Master labels; category/Type training | Preserve source bytes; reconcile labels before training. |
| ml/dataset/raw/images/Accessories/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 0. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Accessories/Belt/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 170. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Accessories/Gloves & Socks/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 99. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Accessories/Hair Accessories/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 98. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Accessories/Hat/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 110. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Accessories/Jewelry/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 86. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Accessories/Other/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 0. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Accessories/Scarf/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 160. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Accessories/Sunglasses/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 81. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Accessories/Watch/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 84. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Bags/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 0. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Bags/Backpack/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 55. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Bags/Clutch/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 108. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Bags/Handbag ／ Shoulder Bag/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 106. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Bags/Other/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 2. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Bottoms/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 0. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Bottoms/Jeans/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 304. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Bottoms/Leggings/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 36. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Bottoms/Other/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 0. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Bottoms/Pants/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 193. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Bottoms/Skirt/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 250. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Bottoms/Sweatpants/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 64. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Dresses & Jumpsuits/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 0. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Dresses & Jumpsuits/Dress/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 227. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Dresses & Jumpsuits/Jumpsuit/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 213. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Dresses & Jumpsuits/Other/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 0. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Jackets & Coats/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 6. Six root images are unresolved, separately CHECK_MANUALLY. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Jackets & Coats/* [root image cohort] | CHECK_MANUALLY | 6 originals lack canonical Type-folder placement. | Human label review | Retain pending manual decision; no automatic classification/deletion. |
| ml/dataset/raw/images/Jackets & Coats/Blazer/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 224. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Jackets & Coats/Coat/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 218. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Jackets & Coats/Jacket/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 249. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Jackets & Coats/Other/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 16. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Knitwear & Sweatshirts/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 0. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Knitwear & Sweatshirts/Cardigan/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 345. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Knitwear & Sweatshirts/Hoodie/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 87. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Knitwear & Sweatshirts/Knit Vest/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 26. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Knitwear & Sweatshirts/Other/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 0. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Knitwear & Sweatshirts/Sweater/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 202. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Knitwear & Sweatshirts/Sweatshirt/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 151. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Shoes/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 0. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Shoes/Ballet Flats/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 131. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Shoes/Ballet Flats/desktop.ini | DELETE_CANDIDATE | Windows Explorer folder metadata, not image or labels. | Windows Explorer only | Delete candidate if folder presentation customizations not needed. |
| ml/dataset/raw/images/Shoes/Boots/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 178. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Shoes/Flip Flops/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 14. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Shoes/Heels/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 334. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Shoes/Heels/desktop.ini | DELETE_CANDIDATE | Windows Explorer folder metadata, not image or labels. | Windows Explorer only | Delete candidate if folder presentation customizations not needed. |
| ml/dataset/raw/images/Shoes/Loafers/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 62. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Shoes/Mules/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 61. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Shoes/Other/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 11. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Shoes/Other/desktop.ini | DELETE_CANDIDATE | Windows Explorer folder metadata, not image or labels. | Windows Explorer only | Delete candidate if folder presentation customizations not needed. |
| ml/dataset/raw/images/Shoes/Sandals/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 59. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Shoes/Sandals/desktop.ini | DELETE_CANDIDATE | Windows Explorer folder metadata, not image or labels. | Windows Explorer only | Delete candidate if folder presentation customizations not needed. |
| ml/dataset/raw/images/Shoes/Sneakers/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 50. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Shoes/desktop.ini | DELETE_CANDIDATE | Windows Explorer folder metadata, not image or labels. | Windows Explorer only | Delete candidate if folder presentation customizations not needed. |
| ml/dataset/raw/images/Tops/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 0. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Tops/Blouse/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 113. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Tops/Bodysuit/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 96. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Tops/Button-Up Shirt/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 23. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Tops/Halter Top/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 19. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Tops/Other/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 0. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Tops/Strapless/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 27. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Tops/T-Shirt/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 83. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/raw/images/Tops/Tank Top/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. Direct images: 49. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/test/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/test/images/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/dataset/test/images/* [image cohort] | KEEP_REPRODUCIBILITY | 440 personal evaluation originals, no individual relabeling. | Color and category evaluation ground truths | Preserve frozen set membership and sources. |
| ml/dataset/test/wardrobe_category_type_current.xlsx | KEEP_REPRODUCIBILITY | 437-row reviewed personal metadata; new sheet/columns differ from old TEST113. | category_external_80 selection; documentation | Keep; not a drop-in legacy test workbook replacement. |
| ml/dataset/test/wardrobe_item_colors_285.xlsx | KEEP_REPRODUCIBILITY | 285 reviewed Item/Color records, human labels not generated predictions. | ML README; color evaluation provenance | Keep; missing authoritative CSV derivation remains unresolved. |
| ml/experiments/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/experiments/README.md | KEEP_CURRENT | Current experiment/holdout index; mentions an absent historical evaluator. | ML README; team evaluation policy | Keep; fix missing-script wording separately. |
| ml/experiments/category_external_80/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/experiments/category_external_80/baseline/ | DELETE_CANDIDATE | Empty generated/historical output location. | Experiment docs and output constants | Optional empty-folder removal; no frozen labels removed. |
| ml/experiments/category_external_80/ground_truth.csv | KEEP_REPRODUCIBILITY | Frozen balanced 80-item category-only truth; one image missing. | Selection audit; exclusion manifest; experiment index | Keep membership; recover missing source without tuning holdout. |
| ml/experiments/category_external_80/selection_audit.json | KEEP_REPRODUCIBILITY | Prediction-blind externality provenance; source workbook hash matches. | External category truth and evaluation policy | Keep; historical externality audit is not validation against enlarged current corpus. |
| ml/experiments/category_external_80/v2/ | DELETE_CANDIDATE | Empty generated/historical output location. | Experiment docs and output constants | Optional empty-folder removal; no frozen labels removed. |
| ml/experiments/category_retrain/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/experiments/category_retrain/external_holdout_exclusions.csv | KEEP_REPRODUCIBILITY | 80 protected holdout exclusions; no active trainer consumes them. | Retrain split audit/manifests | Keep; absence of import does not make exclusions disposable. |
| ml/experiments/category_retrain/split_audit.json | KEEP_REPRODUCIBILITY | Frozen split recipe; current master hash matches, image inventory historical. | Train/val manifests; exclusions | Keep; current prep uses sklearn splitting instead. |
| ml/experiments/category_retrain/train_manifest.csv | KEEP_REPRODUCIBILITY | Proposed frozen 1,706-row train membership; 19 names currently absent. | split_audit; no automatic trainer consumer | Preserve historical recipe; not actual deployed baseline split. |
| ml/experiments/category_retrain/val_manifest.csv | KEEP_REPRODUCIBILITY | Proposed 427-row validation membership; two names absent. | split_audit; no automatic trainer consumer | Keep with train and exclusion manifests. |
| ml/experiments/color_benchmark_30/ | DELETE_CANDIDATE | Empty generated/historical output location. | Experiment docs and output constants | Optional empty-folder removal; no frozen labels removed. |
| ml/experiments/color_benchmark_30_current/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/experiments/color_benchmark_30_current/ground_truth.csv | KEEP_REPRODUCIBILITY | Approved 30-image tuned regression truth; one image missing. | evaluate_color_benchmark_30_current.load_ground_truth | Keep; small benchmark still valuable, not unbiased final evaluation. |
| ml/experiments/color_dev_set/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/experiments/color_dev_set/ground_truth.csv | KEEP_REPRODUCIBILITY | 60-item frozen development labels; one image missing. | selection_audit; experiment documentation | Keep; development role differs from final holdout. |
| ml/experiments/color_dev_set/selection_audit.json | KEEP_REPRODUCIBILITY | Selection/exclusion provenance; authoritative source CSV absent. | Development truth | Keep historical source hash and eligibility rationale. |
| ml/experiments/color_extraction_10/ | ARCHIVE | Historical CSV folder; runtime also points here for a currently absent cache. | Standalone V2 comparison; MODEL_CACHE | Archive CSV only; preserve configured runtime cache behavior. |
| ml/experiments/color_extraction_10/color_extraction_10_report.csv | ARCHIVE | Generated historical 10-image baseline, not manual ground truth; five source names missing. | run_color_extraction_10_v2.py:426 standalone comparison only | Archive history; active imported helpers do not read it. |
| ml/experiments/color_extraction_10_v2/ | DELETE_CANDIDATE | Empty generated/historical output location. | Experiment docs and output constants | Optional empty-folder removal; no frozen labels removed. |
| ml/experiments/color_final_holdout_50/ | KEEP_REPRODUCIBILITY | Canonical data/frozen evaluation/reproducibility container, not runtime asset. | Individual input consumers and experiment docs | Keep; no import is not proof of uselessness. |
| ml/experiments/color_final_holdout_50/ground_truth.csv | KEEP_REPRODUCIBILITY | 50-item final holdout truth; one image missing. | selection_audit; experiment index | Keep frozen; do not tune or silently replace hard cases. |
| ml/experiments/color_final_holdout_50/selection_audit.json | KEEP_REPRODUCIBILITY | Prediction-blind selection/exclusion provenance; source CSV absent. | Final holdout truth | Keep as reproducibility evidence. |
| ml/models/ | KEEP_CURRENT | Active mixed-purpose container; child rows override blanket classification. | Runtime/model/startup paths | Keep container; review children separately. |
| ml/models/.gitkeep | DELETE_CANDIDATE | Placeholder; parent already contains substantive tracked files. | Git directory scaffold | Optional removal candidate. |
| ml/models/category_model.keras | KEEP_CURRENT | Only category binary loaded by backend; documented hash matches. | serve_category_model.py:16,46; predict.py | Keep with baseline class_names.json. |
| ml/models/category_v2/ | ARCHIVE | Dormant model experiment container. | Historical trainers and ARTIFACTS | Archive coherent bundle, not individual sidecars. |
| ml/models/category_v2/category_model_v2.keras | ARCHIVE | Dormant V2 category binary; class-order sidecar absent. | train_category_v2.py; ARTIFACTS | Archive with trainer and recovered provenance; not deployed replacement. |
| ml/models/class_names.json | KEEP_CURRENT | Required alphabetical eight-category output order. | serve_category_model.py:17,47; predict.py; train.py output | Keep paired with baseline binary. |
| ml/models/color/ | KEEP_CURRENT | Active mixed-purpose container; child rows override blanket classification. | Runtime/model/startup paths | Keep container; review children separately. |
| ml/models/color/color_rgb14_knn_baseline.joblib | ARCHIVE | Legacy Cream-inclusive RGB14; superseded for app inference by RGB13. | Standalone main() in both extraction scripts | Archive with legacy thresholds; retain if historical CLI reproduction wanted. |
| ml/models/color/color_rgb14_thresholds.json | ARCHIVE | Legacy RGB14 calibration contract, not active RGB13 thresholds. | Historical extraction main() entrypoints | Archive with matching RGB14 model. |
| ml/models/color/color_rgb14_validation_report.json | KEEP_REPRODUCIBILITY | Historical report is still a required input for current RGB13 training comparison. | train_color_rgb13_knn_v2.py OLD_REPORT read | Keep at existing path; do not archive with other RGB14 artifacts yet. |
| ml/models/color/rgb13_v2/ | KEEP_CURRENT | Active mixed-purpose container; child rows override blanket classification. | Runtime/model/startup paths | Keep container; review children separately. |
| ml/models/color/rgb13_v2/color_rgb13_class_names_v2.json | KEEP_CURRENT | Validated runtime RGB13 class order; dataset copy has a separate consumer. | CanonicalColorPredictor.__init__; trainer output | Keep even though byte-identical to dataset JSON. |
| ml/models/color/rgb13_v2/color_rgb13_knn_v2.joblib | KEEP_CURRENT | Active frozen RGB13 CIELAB inverse-distance kNN, k=9; documented hash matches. | color_prediction_service.py:24,209; benchmark | Keep with both runtime RGB13 sidecars. |
| ml/models/color/rgb13_v2/color_rgb13_thresholds_v2.json | KEEP_CURRENT | Active validation-calibrated per-label thresholds. | CanonicalColorPredictor.__init__; benchmark | Keep paired with active mapper. |
| ml/models/type/ | ARCHIVE | Dormant model experiment container. | Historical trainers and ARTIFACTS | Archive coherent bundle, not individual sidecars. |
| ml/models/type/accessories/ | ARCHIVE | Dormant model experiment container. | Historical trainers and ARTIFACTS | Archive coherent bundle, not individual sidecars. |
| ml/models/type/accessories/class_names.json | ARCHIVE | Dormant partial Type binary/sidecar; legacy class lists. | Historical Type trainers; category V2 offline cascade | Archive model and matching class order together. |
| ml/models/type/accessories/model.keras | ARCHIVE | Dormant partial Type binary/sidecar; legacy class lists. | Historical Type trainers; category V2 offline cascade | Archive model and matching class order together. |
| ml/models/type_v2/ | ARCHIVE | Dormant model experiment container. | Historical trainers and ARTIFACTS | Archive coherent bundle, not individual sidecars. |
| ml/models/type_v2/bottoms/ | ARCHIVE | Dormant model experiment container. | Historical trainers and ARTIFACTS | Archive coherent bundle, not individual sidecars. |
| ml/models/type_v2/bottoms/class_names_v2.json | ARCHIVE | Dormant partial Type binary/sidecar; legacy class lists. | Historical Type trainers; category V2 offline cascade | Archive model and matching class order together. |
| ml/models/type_v2/bottoms/model_v2.keras | ARCHIVE | Dormant partial Type binary/sidecar; legacy class lists. | Historical Type trainers; category V2 offline cascade | Archive model and matching class order together. |
| ml/models/type_v2/dresses-jumpsuits/ | ARCHIVE | Dormant model experiment container. | Historical trainers and ARTIFACTS | Archive coherent bundle, not individual sidecars. |
| ml/models/type_v2/dresses-jumpsuits/class_names_v2.json | ARCHIVE | Dormant partial Type binary/sidecar; legacy class lists. | Historical Type trainers; category V2 offline cascade | Archive model and matching class order together. |
| ml/models/type_v2/dresses-jumpsuits/model_v2.keras | ARCHIVE | Dormant partial Type binary/sidecar; legacy class lists. | Historical Type trainers; category V2 offline cascade | Archive model and matching class order together. |
| ml/models/type_v2/tops/ | ARCHIVE | Dormant model experiment container. | Historical trainers and ARTIFACTS | Archive coherent bundle, not individual sidecars. |
| ml/models/type_v2/tops/class_names_v2.json | ARCHIVE | Dormant partial Type binary/sidecar; legacy class lists. | Historical Type trainers; category V2 offline cascade | Archive model and matching class order together. |
| ml/models/type_v2/tops/model_v2.keras | ARCHIVE | Dormant partial Type binary/sidecar; legacy class lists. | Historical Type trainers; category V2 offline cascade | Archive model and matching class order together. |
| ml/requirements.txt | KEEP_CURRENT | All observed direct Python packages represented; unpinned mixed runtime/dev dependencies. | README setup; startup environment | Keep; produce compatible locks later. |
| ml/scripts/ | KEEP_CURRENT | Active mixed-purpose container; child rows override blanket classification. | Runtime/model/startup paths | Keep container; review children separately. |
| ml/scripts/__pycache__/ | DELETE_CANDIDATE | Generated bytecode folder only. | Interpreter | Optional removal; keep source. |
| ml/scripts/__pycache__/color_prediction_service.cpython-312.pyc | DELETE_CANDIDATE | Generated CPython 3.12 bytecode; sources retained. | Python interpreter cache | Delete candidate; regenerable. |
| ml/scripts/__pycache__/run_color_extraction_10.cpython-312.pyc | DELETE_CANDIDATE | Generated CPython 3.12 bytecode; sources retained. | Python interpreter cache | Delete candidate; regenerable. |
| ml/scripts/__pycache__/run_color_extraction_10_v2.cpython-312.pyc | DELETE_CANDIDATE | Generated CPython 3.12 bytecode; sources retained. | Python interpreter cache | Delete candidate; regenerable. |
| ml/scripts/__pycache__/serve_category_model.cpython-312.pyc | DELETE_CANDIDATE | Generated CPython 3.12 bytecode; sources retained. | Python interpreter cache | Delete candidate; regenerable. |
| ml/scripts/color_prediction_service.py | KEEP_CURRENT | Active color wrapper, masking and evidence-based Gold/Silver route. | serve_category_model.get_color_predictor | Keep. |
| ml/scripts/evaluate_color_benchmark_30_current.py | KEEP_REPRODUCIBILITY | Current 30-item regression evaluator; not exact runtime parity for metallic routing. | Current benchmark truth; extraction helpers; RGB13 mapper | Keep; filename-specific material override must be distinguished from app detector. |
| ml/scripts/evaluate_color_rgb13_test_v2.py | CHECK_MANUALLY | Held-out evaluator rejects current split using old 932/196/201 assertion. | Current model/split; trainer helper imports | Retain pending reviewed contract update; not runnable unchanged. |
| ml/scripts/finalize_color_rgb13_no_cream.py | KEEP_REPRODUCIBILITY | Intentional source/split/contract finalizer; reads existing frozen membership. | Canonical color source and split; README | Keep; mutating workflow, not read-only setup validation. |
| ml/scripts/predict.py | KEEP_REPRODUCIBILITY | Single-image baseline CLI; not HTTP startup. | Baseline binary/class order; manual validation | Keep; unimported CLI is not an orphan. |
| ml/scripts/prepare_dataset.py | KEEP_REPRODUCIBILITY | Workbook-driven category preparation; blocked by current missing/layout mismatches. | ML README; train.py consumes processed output | Keep; reconcile approved metadata before execution. |
| ml/scripts/run_color_extraction_10.py | KEEP_CURRENT | Historical CLI but LIVE CIELAB/clustering helper library. | color_prediction_service:18; _v2; benchmark | Keep entire file; later isolate historical CLI in a reviewed refactor. |
| ml/scripts/run_color_extraction_10_v2.py | KEEP_CURRENT | Historical CLI but LIVE adaptive-mask/allocation/aggregation helper library. | color_prediction_service:19; benchmark; cache path | Keep entire file; not superseded by color service. |
| ml/scripts/serve_category_model.py | KEEP_CURRENT | Active stdlib HTTP category/color service. | package.json -> scripts/start-ml-backend.mjs | Keep. |
| ml/scripts/train.py | KEEP_REPRODUCIBILITY | Baseline category architecture/training workflow; saves to active artifact path. | Prepared train/val; ML README | Keep; future training overwrites runtime model, so preserve approved artifact first. |
| ml/scripts/train_category_v2.py | ARCHIVE | Dormant category alternative plus Type cascade evaluation; missing historical test inputs. | category_v2; three type_v2 models | Archive coherent experiment; no runtime consumer. |
| ml/scripts/train_color_rgb13_knn_v2.py | KEEP_REPRODUCIBILITY | Current RGB13 training/calibration and export workflow. | Frozen split, class order, old RGB14 validation report | Keep inputs; future execution overwrites active output paths. |
| ml/scripts/train_type_baselines.py | ARCHIVE | Historical Type trainer, stale taxonomy and absent TEST_113_labels.xlsx. | train_type_v2 imports/mutates it; type/accessories | Archive together with wrapper and model metadata. |
| ml/scripts/train_type_v2.py | ARCHIVE | Thin experimental wrapper, not independent service; absent TEST_113_category_type.xlsx. | train_type_baselines; Type V2 artifacts | Archive with baseline trainer; taxonomy contract requires updates before reuse. |

# 4. Recommended Final ML Structure

Future proposal only. No paths changed. Existing hard-coded paths must stay until all consumers are updated in a separate reviewed refactor. Historical bundles belong in versioned external archive storage; excluded below.

~~~text
ml/
  README.md, ARTIFACTS.md, requirements.txt, ML_CLEANUP_AUDIT.md
  dataset/
    raw/digital_closet_master_category_type_FINAL.xlsx
    raw/images/<Category>/<Type>/...
    colors/color_shades_final_cleaned_1341_v2_no_cream.csv
    colors/color_rgb13_split_v2.csv
    colors/color_rgb13_class_names_v2.json
    colors/targeted_data_gaps.csv
    test/wardrobe_category_type_current.xlsx
    test/wardrobe_item_colors_285.xlsx
    test/images/...
  models/
    category_model.keras, class_names.json
    color/rgb13_v2/{color_rgb13_knn_v2.joblib,color_rgb13_class_names_v2.json,color_rgb13_thresholds_v2.json}
    color/color_rgb14_validation_report.json  # required current trainer comparison input
  scripts/
    serve_category_model.py, color_prediction_service.py
    run_color_extraction_10.py, run_color_extraction_10_v2.py  # LIVE helpers: keep names for now
    prepare_dataset.py, train.py, predict.py
    finalize_color_rgb13_no_cream.py, train_color_rgb13_knn_v2.py
    evaluate_color_benchmark_30_current.py
    evaluate_color_rgb13_test_v2.py  # pending reviewed assertion repair
  experiments/
    README.md
    category_external_80/{ground_truth.csv,selection_audit.json}
    category_retrain/{train_manifest.csv,val_manifest.csv,split_audit.json,external_holdout_exclusions.csv}
    color_benchmark_30_current/ground_truth.csv
    color_dev_set/{ground_truth.csv,selection_audit.json}
    color_final_holdout_50/{ground_truth.csv,selection_audit.json}
~~~

Processed images, predictions, debug output and caches remain regenerable/ignored. Segmentation weights need an explicit pinned handoff/cache contract before treating downloads as disposable. A later refactor may split shared inference helpers from legacy CLI bodies; moving their files now breaks imports.

# 5. Safe Cleanup Plan

## Safe to delete immediately — candidates only; nothing deleted

- Four ml/scripts/__pycache__/*.pyc files and the cache directory: generated CPython 3.12 bytecode, sources present.
- Five desktop.ini files under raw Shoes: Windows presentation metadata, not ML inputs; custom Explorer presentation would be lost.
- Two .gitkeep placeholders: optional removal because parent directories contain other tracked files.
- Empty category_external_80/baseline and /v2, color_benchmark_30 and color_extraction_10_v2 output directories: scaffolding only.
- Seven empty targeted_collection container/subfolders: optional placeholders, preserve targeted_data_gaps.csv.
- No images, canonical labels, selection audits, active code or deployed models belong in this deletion set.

## Safe to archive

- models/category_v2, models/type, models/type_v2 with corresponding class metadata/trainers. Keep train_type_v2.py and imported train_type_baselines.py together. Recover missing category V2 class-order metadata before depending on that bundle.
- Legacy RGB14 binary plus thresholds; historical extraction CLI replay needs them, current imported helper calls do not. KEEP the RGB14 validation report at its current trainer input path.
- category_mapping_audit.csv and the historical 10-image report CSV. Preserve provenance; the latter is still read by the old V2 CLI comparison.

## Keep

- Active baseline category/RGB13 binaries and sidecars; backend; both 10-image helper scripts.
- Canonical metadata and color source/split/class contracts; original raw and personal/evaluation image collections.
- Frozen category and color ground truth, exclusions and selection audits. A small 30-item regression benchmark complements, rather than supersedes, the final holdout.
- Supported preparation/training/prediction/evaluation workflows; documentation; old RGB14 validation report needed by current training.

## Needs manual decision

- Resolve workbook versus current folder labels before training; do not automatically copy labels in either direction.
- Restore or formally retire missing historical and evaluation inputs; never silently change frozen membership.
- Repair or intentionally retire stale RGB13 test/legacy category-Type contracts; keep evidence meanwhile.
- Decide exact approved baseline training snapshot/environment and external artifact distribution.
- Manually classify the six category-root Jackets & Coats images; do not auto-train or delete.

# 6. Potential Problems Found

## Broken paths, label conflicts and missing assets

1. **Preparation blocked:** master workbook has 2,133 rows; 21 raw image names are missing and 601 present images do not match the workbook-required Category/Type path. validate_physical_layout raises before preparation writes. 3,168 current raw images have no filename row in this workbook and are not automatically training data. These checks compare metadata paths, not garment correctness.

| Example filename | Expected workbook path | Current path(s) |
|---|---|---|
| 00f3058f59a8948437a657c3d155d9f14b0249d0.avif | ml/dataset/raw/images/Bags/Shoulder Bag/00f3058f59a8948437a657c3d155d9f14b0249d0.avif | ml/dataset/raw/images/Bags/Handbag ／ Shoulder Bag/00f3058f59a8948437a657c3d155d9f14b0249d0.avif |
| 01e63b6e8064ae6311ed0089c483e55a81275c15.avif | ml/dataset/raw/images/Jackets & Coats/Coat/01e63b6e8064ae6311ed0089c483e55a81275c15.avif | ml/dataset/raw/images/Jackets & Coats/Other/01e63b6e8064ae6311ed0089c483e55a81275c15.avif |
| 02c196fd65cf092dca0eefe1c0896fd102e635ee.avif | ml/dataset/raw/images/Knitwear & Sweatshirts/Sweater/02c196fd65cf092dca0eefe1c0896fd102e635ee.avif | ml/dataset/raw/images/Knitwear & Sweatshirts/Knit Vest/02c196fd65cf092dca0eefe1c0896fd102e635ee.avif |
| 010fa9be2563509137506509d088e02de4923828.avif | ml/dataset/raw/images/Tops/Button-Up Shirt/010fa9be2563509137506509d088e02de4923828.avif | ml/dataset/raw/images/Tops/T-Shirt/010fa9be2563509137506509d088e02de4923828.avif |
| 00108022505-f1.jpg | ml/dataset/raw/images/Jackets & Coats/Denim Jacket/00108022505-f1.jpg | ml/dataset/raw/images/Jackets & Coats/Jacket/00108022505-f1.jpg |
| 00108022700-f1.jpg | ml/dataset/raw/images/Jackets & Coats/Denim Jacket/00108022700-f1.jpg | ml/dataset/raw/images/Jackets & Coats/Jacket/00108022700-f1.jpg |

All master-referenced missing raw filenames:

- 05039801712-e1.jpg
- 11508810808-f1.jpg
- 16055810400-000-e1.jpg
- 16206810800-000-ult21.jpg
- 16313710253-e1.jpg
- 4ef17b84eda4d4207c9eb040e7199feb.jpg
- 7294bbac49b09d521d2c79e9a2c348269e33c9c7.avif
- 859ce9a68a0e9b62dc244b8d0dcfb375.jpg
- a10645733bb93c35483a5971f814eb3fcd720022.avif
- b4b231c7a7b48ea73d5647f755592a98.jpg
- b8c053e0cadf1f5f3f45517bbe9cce6b8cab0710.avif
- d1ca0af735cf69df4ea6e6f78f116ad7115f3358.avif
- 03921011087-f1.jpg
- 03921011407-f1.jpg
- 03921011505-f1.jpg
- 03921011800-f1.jpg
- 05247049600-f1.jpg
- 05247242420-f1.jpg
- 05247730095-f1.jpg
- 05252072500-f1.jpg
- 07785759700-f1.jpg

2. dataset/processed is absent. It is a generated train/val output needed by train.py, not an orphan source. Re-creation is currently blocked by the metadata/layout conflicts.
3. Historical inputs dataset/test/TEST_113_labels.xlsx, TEST_113_category_type.xlsx and models/test_detailed_predictions.csv are absent. Current personal workbook uses Wardrobe Metadata with Item/Category/Type and 437 rows, rather than TEST Labels with filename/category/type and 113 rows. Simple path substitution is unsafe.
4. models/category_v2/class_names_v2.json is absent. V2 trainer defines Tops-first output order, whereas deployed baseline metadata is alphabetical. Never pair V2 weights with baseline class_names.json.
5. evaluate_color_rgb13_test_v2.py asserts 932 train / 196 validation / 201 test, but the actual frozen split and current trainer expect 943/201/199. Current full source has 1,353 rows and RGB13 split 1,343 despite historical 1341 filename. Missing color_shades_rgb13_training_ready_v2.csv is a regenerable finalizer output, not an input to the current trainer, which reads the split directly.
6. Missing evaluation images (preserve labels, recover source separately):

- ml/experiments/color_benchmark_30_current/ground_truth.csv: 1 missing: גופיית מחוך פרחונית בכחול ולבן.png.
- ml/experiments/color_dev_set/ground_truth.csv: 1 missing: חולצת טי שחורה עם צווארון V.png.
- ml/experiments/color_extraction_10/color_extraction_10_report.csv: 5 missing: טי שירט לבנה.jpg, מכנסי בד פשתן לבן.png, גופיית ריב שחורה.jpeg, מעיל פוף שחור .png, טופ עם הדפס כחול ירוק.webp.
- ml/experiments/color_final_holdout_50/ground_truth.csv: 1 missing: חולצת פרחים צבעונית עם טוויסט.png.

- category_external_80 additionally lacks קרדיגן ורוד מנגו.png (1 of 80).
- Category retrain manifests have 19 missing train filenames and 2 missing validation filenames. Current master hashes still match both category selection/split audits; current image inventory no longer matches their historical snapshot.
7. Color development/final-holdout selection audits reference absent dataset/test/wardrobe_item_colors_authoritative.csv (266-row source with recorded hash). The 285-row workbook is not proven to reproduce that CSV verbatim; retain both audit hashes and frozen CSV labels.
8. Pre-existing Git-tracked paths absent from the working tree (not restored or removed by this task):

- ml/dataset/raw/unlabeled_review_predictions.xlsx
- ml/dataset/test/orange_boundary_external/02574714670-f1.jpg
- ml/dataset/test/orange_boundary_external/07048313634-e1.jpg
- ml/dataset/test/orange_boundary_external/07979654615-f1.jpg
- ml/dataset/test/orange_boundary_external/16033810070-e1.jpg
- ml/dataset/test/orange_external/02180310615-e1.jpg
- ml/dataset/test/orange_external/07786961615-e1.jpg
- ml/dataset/test/orange_external/08727250615-e1.jpg
- ml/dataset/test/orange_external/13311810618-e1.jpg

## Runtime/evaluation parity, overlap and supersession

- Current 30-image evaluator uses filename-keyed MATERIAL_ROUTE to force three Gold/Silver predictions. Actual runtime uses detect_metallic_material based on image reflection evidence. The evaluator remains useful RGB13 regression evidence but does not test the website metallic detector end to end.
- Extraction scripts are overlapping historical entrypoints but indispensable live libraries. Type V2 is a wrapper that mutates/imports the baseline trainer. Category V2 uses Type models only in an offline cascade evaluation. These are dependencies, not interchangeable copies.
- Partial Type models use old taxonomy: Bottoms contains Shorts and omits Sweatpants; Tops omits Halter Top; Accessories contains only Belt, Scarf, Hat, Sunglasses, Jewelry. No Type artifact is a current app label contract. Do not deploy merely because its name says V2.
- RGB13 class-name JSON files are byte-identical but intentionally serve distinct dataset/training and runtime paths; retain both until a deliberate refactor.
- No current trainer consumes category_retrain train/val manifests. prepare_dataset performs sklearn stratified splitting instead. Those manifests are proposed/historical reproducibility assets, not evidence that deployed weights were trained on them.
- The original generated 10-image CSV has historical comparison value only; five source filenames are missing. It is not manual truth and does not replace the current 30-item regression, 60-item development or 50-item final-holdout labels.

## Reproducibility / deployment gaps

- Baseline Keras metadata records Keras 3.15.1 and save date 2026-08-21. V2 artifacts record 2026-08-24. Seeds/architecture survive in scripts, but a complete immutable baseline training-image snapshot, original split membership, locked environment and saved histories/evaluation metrics are absent. Current source is necessary but cannot guarantee bit-for-bit reproduction of deployed weights.
- RGB13 frozen membership and calibration sidecars preserve stronger mapper reproducibility. Keep the historical RGB14 validation report because the current training export reads it for descriptive comparison.
- BiRefNet cache is absent at the configured ml location. rembg may download birefnet-general on first opaque-image request. The two documented runtime binaries do not cover this weight dependency; handoff needs version/checksum/access and license information. Existing alpha cutouts can avoid fallback segmentation.
- ARTIFACTS runtime model hashes match, but dataset inventory is stale: documented raw 2,564 files / 440,571,248 bytes versus 5,280 current raw image files / 1,084,810,402 bytes, plus five desktop.ini files. Current 440 personal images total 594,355,175 bytes, also different from documented bytes. Artifact distribution still says TBD shared project storage.
- Git intentionally excludes trained binaries, raw images and personal images. A code checkout alone cannot run ML or reproduce evaluation; preserve external handoff assets.
- npm build is frontend-only. Vite preview does not proxy API paths, Python binds localhost, and no production reverse-proxy/service/artifact-install configuration was established from current development commands.

## Dependencies, documentation and unknown purpose

- AST inspection of all 14 Python sources found direct dependencies numpy, Pillow, scikit-learn, TensorFlow, joblib, scipy, rembg, pandas, openpyxl, matplotlib; all appear in requirements.txt. No clearly missing direct package was established. ONNX Runtime is transitive through rembg[cpu], not an omitted direct source import.
- Requirements are entirely unpinned and mix runtime/dev workflows. Startup environment exists. Installed metadata: numpy 2.5.2; Pillow 12.3.0; scikit-learn 1.9.0; TensorFlow 2.21.0; joblib 1.5.3; scipy 1.18.1; rembg 2.0.81; pandas 3.0.5; openpyxl 3.1.5; matplotlib 3.11.1; ONNX Runtime 1.29.0. This is observed metadata, not a tested compatibility lock or successful model-inference test.
- Root README warns about missing requirements, but current direct imports are covered. ML/experiment READMEs discuss evaluate_color_benchmark_30_rgb13.py although that script is absent, not merely broken in place.
- No general category external/colour dev/final-holdout evaluation CLI or canonical workbook-to-authoritative-color-CSV derivation was established. Preserve manually reviewed inputs and selection provenance even without direct imports.
- ml/reports, ml/duplicate_review, prior raw visual-audit mappings/reports and the previous duplicate report are not present in this current working-tree snapshot. They cannot be classified as existing cleanup candidates; nothing was resurrected. No substantive file is recommended for deletion merely because no reference was found.

## Safety verification

Only ml/ML_CLEANUP_AUDIT.md was created. All pre-existing ml file paths, sizes and modification times were compared before/after generation; SHA-256 additionally checked every non-image file. Images were not decoded or relabeled. Searches, workbook/CSV reads, Keras ZIP metadata and installed-package metadata inspection were read-only. Git safe.directory was supplied per command without changing configuration. No service, training script, model inference, compile/cache-generation command or cleanup was executed.
