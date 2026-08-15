# Digital Wardrobe ML Workspace

This `ml/` folder is separate from the React/Vite/TypeScript wardrobe app. It is a starter workspace for a future local clothing image classifier and does not change the app UI.

## First Goal

The first model should classify only broad wardrobe categories:

- Tops
- Bottoms
- Dresses
- Shoes
- Bags
- Jackets & Coats
- Knitwear
- Accessories

It should not try to predict detailed tags such as sleeve length, fit, pattern, item length, or style until there is reliable training data for those labels.

## Recommended First Dataset

Use the free Kaggle Fashion Product Images Small dataset as the first experiment dataset.

Place the raw downloaded dataset files inside:

```text
ml/dataset/raw/
```

The starter scripts expect:

```text
ml/dataset/raw/styles.csv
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

1. Download the Kaggle dataset manually.
2. Put `styles.csv` and the `images/` folder in `ml/dataset/raw/`.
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

## App Safety

Predictions from this model should be treated as suggestions only. The React app should not auto-save model predictions without user review and confirmation.

No paid APIs, OpenAI API, Firebase, Supabase, external databases, or scraping are required for this workspace.
