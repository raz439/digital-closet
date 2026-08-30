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

The preparation script expects:

```text
ml/dataset/raw/digital_closet_master_category_type.xlsx
ml/dataset/raw/images/
```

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

1. Put `digital_closet_master_category_type.xlsx` and the original retail/catalog `images/` folder in `ml/dataset/raw/`.
2. Keep the real wardrobe test images only in `ml/dataset/test/`; they must remain held out.
3. Run:

```bash
python ml/scripts/prepare_dataset.py
```

4. Train the starter model:

```bash
python ml/scripts/train.py
```

5. Test one image:

```bash
python ml/scripts/predict.py path/to/image.jpg
```

## Local App Inference

The app uses the frozen-backbone baseline model at:

```text
ml/models/category_model.keras
```

It does not use `category_model_finetuned.keras`. Start the local inference service from the project root:

```bash
python ml/scripts/serve_category_model.py
```

With the project's Windows virtual environment, run:

```powershell
ml\.venv\Scripts\python.exe ml/scripts/serve_category_model.py
```

In a second terminal, start the React app:

```bash
npm run dev
```

Vite proxies `POST /api/category-prediction` to the inference service at `127.0.0.1:8000`. The service accepts JSON containing the current compressed JPEG data URL:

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

Malformed requests and unreadable images return a non-2xx response with a JSON `error` string. The model service binds to localhost only and must be running for category suggestions; the app's local color suggestions continue to work if it is unavailable.

## App Safety

Predictions from this model should be treated as suggestions only. The React app should not auto-save model predictions without user review and confirmation.

No paid APIs, OpenAI API, Firebase, Supabase, external databases, or scraping are required for this workspace.
