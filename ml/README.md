# Digital Wardrobe ML Workspace

This `ml/` folder is separate from the React/Vite/TypeScript wardrobe app. It is a starter workspace for a future local clothing image classifier and does not change the app UI.

## First Goal

The first model should classify only broad wardrobe categories:

- Tops
- Bottoms
- Dresses & Jumpsuits
- Shoes
- Bags
- Jackets & Coats
- Knitwear & Sweatshirts
- Accessories

It should not try to predict detailed tags such as sleeve length, fit, pattern, item length, or style until there is reliable training data for those labels.

## Verified Category Dataset

Place the verified category labels and original retail/catalog images inside:

```text
ml/dataset/raw/
```

The authoritative workbook remains the source of truth for labels. Raw images are
physically organized by the same category and type values as a validation and
inspection layer:

```text
ml/dataset/raw/digital_closet_master_category_type_FINAL.xlsx
ml/dataset/raw/images/<Category>/<Type>/<filename>
ml/dataset/raw/images/<unresolved-filename>
```

All labeled filenames must be unique across the recursive image tree. Preparation
and training scripts scan nested folders recursively, ignore unresolved files that
remain temporarily at the `images/` root, and fail fast if a labeled image is not
stored at the workbook-derived Category/Type path. Suggested review placements
under `_REVIEW`, and suggested files placed in Category/Type folders, are not
authoritative and do not enter training because dataset rows are joined from the
workbook. After manual confirmation, add the label to the workbook and ensure the
file is at its authoritative Category/Type path. The workbook should keep the
original filename, category, and type columns; a separate relative-path column is
unnecessary because the authoritative path is deterministically derived.

Processed train/validation image folders should be created inside:

```text
ml/dataset/processed/
```

The prepared dataset will look like:

```text
ml/dataset/processed/train/Tops/
ml/dataset/processed/val/Tops/
```

with equivalent folders for every category.

## Workflow

1. Maintain labels in `digital_closet_master_category_type_FINAL.xlsx` and store each labeled image at `images/<Category>/<Type>/<filename>`.
2. Keep unresolved files temporarily at the `images/` root. Training scripts ignore root-level files that are not authoritative workbook rows.
3. Keep the real wardrobe test images only in `ml/dataset/test/`; they must remain held out.
4. Run:

```bash
python ml/scripts/prepare_dataset.py
```

5. Train the starter model:

```bash
python ml/scripts/train.py
```

6. Test one image:

```bash
python ml/scripts/predict.py path/to/image.jpg
```

## Local App Inference

The app uses the frozen-backbone baseline model at:

```text
ml/models/category_model.keras
```

It does not use `category_model_finetuned.keras`. For normal local development,
start the React app and the Python inference service together from the project
root:

```bash
npm start
```

This command starts both processes with visible `FRONTEND` and `BACKEND` log
prefixes. It automatically uses the project's `.venv-type-v2` Python
environment, so no manual environment activation or second terminal is needed.
If the environment is missing or the backend exits with an error, the combined
command reports the failure and stops the frontend.

`npm run dev:all` remains available as the equivalent lower-level combined
command.

For isolated troubleshooting only, the processes can still be started
individually:

```powershell
npm run dev:backend
npm run dev:frontend
```

Vite proxies `POST /api/category-prediction` and `POST /api/color-prediction`
to the inference service at `127.0.0.1:8000`. Both endpoints accept JSON
containing a JPEG or PNG data URL:

```json
{
  "image": "data:image/jpeg;base64,..."
}
```

It returns the official class label and a confidence between 0 and 1:

```json
{
  "category": "Tops",
  "confidence": 0.94
}
```

Malformed requests and unreadable images return a non-2xx response with a JSON `error` string. The model service binds to localhost only and must be running for category or canonical color suggestions; manual tagging remains available if it is unavailable.

The color endpoint runs the frozen RGB13 CIELAB kNN mapper, calibrated
thresholds, and canonical aggregation/output rules. A processed transparent
PNG reuses its garment alpha mask; opaque fallback images use the existing
BiRefNet segmentation. It returns official website labels:

```json
{
  "colors": ["Blue", "White"]
}
```

Color predictions only prefill the existing form controls. They are never
saved without the user's normal review and save action, and a failed request
leaves manual color selection available.

## App Safety

Predictions from this model should be treated as suggestions only. The React app should not auto-save model predictions without user review and confirmation.

No paid APIs, OpenAI API, Firebase, Supabase, external databases, or scraping are required for this workspace.
