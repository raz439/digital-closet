# Digital Closet

## Project Overview

Digital Closet is a personal digital wardrobe application inspired by *Clueless*-style wardrobe tools and fashion catalog interfaces. It is designed to make a real wardrobe easier to browse, organize, and style.

Current features include:

- Wardrobe and closet management
- Adding, editing, and deleting clothing items
- Browser-side image processing and background removal
- Clothing tags, categories, colors, and filtering
- Manual outfit building and saved looks
- Outfit recommendations and anchored “Style With AI” suggestions
- Local ML-backed category and color suggestions during item upload

ML predictions are suggestions only. Users can review and change generated tags before saving an item.

## Current Architecture

- **Frontend:** React, Vite, and TypeScript under `frontend/`
- **Item and outfit metadata:** Browser `localStorage`
- **Wardrobe images:** Browser IndexedDB
- **Image processing:** Runs primarily in the browser, including compression, cutout processing, and background removal
- **ML inference:** A local Python service provides category and color prediction endpoints
- **Development orchestration:** `scripts/start-ml-backend.mjs` starts the Python service as part of the combined local workflow
- **ML workspace:** `ml/` contains datasets, experiment definitions, model contracts, and Python scripts
- **Supabase:** `supabase/` contains legacy/inactive infrastructure and is not part of the current local application runtime

The Vite development server proxies category and color prediction requests to the local Python backend on port `8000`.

## Repository Structure

```text
.
├── frontend/             React app: package.json, Vite and TypeScript configs
│   ├── src/components/   UI components, modals, closet, looks, and recommendations
│   ├── src/lib/          Storage, image processing, recommendations, weather, and ML clients
│   └── scripts/          Taxonomy verification scripts and their baselines
├── scripts/              Cross-stack local development scripts (ML backend launcher)
├── ml/
│   ├── dataset/          Canonical labels, dataset metadata, and local image locations
│   ├── experiments/      Frozen evaluation sets and experiment artifacts
│   ├── models/           Model contracts and local trained model locations
│   └── scripts/          ML preparation, training, evaluation, and inference code
└── supabase/             Legacy/inactive migrations and edge-function prototypes
```

Additional ML-specific guidance is available in [`ml/README.md`](ml/README.md).

## Prerequisites

Install the following before starting:

- Node.js 24 (pinned in `frontend/.nvmrc`; with nvm, run `nvm use` inside `frontend/`)
- npm
- Python 3.12
- Git

## Frontend Setup

Clone the repository and install the JavaScript dependencies:

```bash
git clone <repository-url>
cd <repository-folder>/frontend
npm ci
```

Start the frontend by itself:

```bash
npm run dev
```

This opens the Vite frontend on port `5173`. Local ML suggestions will not work unless the Python backend is also running.

## Full App / ML Backend Setup

The normal full-development command expects a Python virtual environment named `.venv-type-v2` at the repository root.

Create and prepare it in Windows PowerShell:

```powershell
python -m venv .venv-type-v2
.\.venv-type-v2\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r ml\requirements.txt
```

> **Current limitation:** `ml/requirements.txt` is being cleaned up and may not yet include every package required by the active category/color backend. Coordinate with the project owner if installation reports a missing Python dependency.

After installing the Python environment and obtaining the required model artifacts, start the complete application with:

```bash
npm start
```

`npm start` launches both processes with separate `FRONTEND` and `BACKEND` log prefixes. No second terminal or manual environment activation is required after the environment has been created.

## Local ML Artifacts

Trained model binaries are intentionally excluded from normal Git history. The current local runtime requires:

```text
ml/models/category_model.keras
ml/models/color/rgb13_v2/color_rgb13_knn_v2.joblib
```

Teammates must obtain these files from the project owner or shared project storage and place them at the exact paths above. No public download URL is currently defined.

The small model contracts—such as class names and calibrated thresholds—are tracked in Git, but they do not replace the trained binary artifacts.

Without the model binaries, the frontend can still run, but the local ML backend and prediction endpoints cannot start successfully.

## Local Dataset Artifacts

Large image collections are intentionally local-only:

- Raw category/type training images under `ml/dataset/raw/images/`
- Personal wardrobe and test/holdout images under `ml/dataset/test/images/`
- Reproducible processed image folders

Canonical workbooks, frozen split definitions, ground-truth files, and small metadata contracts are tracked in Git.

For ML work, workbook and ground-truth labels are authoritative. Physical folder placement is an organization and validation aid, but it must not be treated as a replacement for the canonical labels.

Do not use final holdout or external evaluation sets for tuning unless the experiment documentation explicitly allows it.

## Development Commands

These commands are defined in `frontend/package.json` and run from the `frontend/` folder:

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite frontend on port `5173` |
| `npm run dev:frontend` | Start the frontend directly; equivalent frontend process used by the combined command |
| `npm run dev:backend` | Start only the local Python ML backend |
| `npm run dev:all` | Start frontend and backend together with labeled logs |
| `npm start` | Normal development command; runs `npm run dev:all` |
| `npm run build` | Create a production Vite build |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run ESLint across the repository |
| `npm run typecheck` | Run the TypeScript compiler without emitting files |
| `npm run verify` | Run the taxonomy verification scripts in `frontend/scripts/` |
| `npm run format` | Format all frontend files with Prettier |
| `npm run format:check` | Check formatting without changing files |

Before opening a pull request, run all five checks from `frontend/`:

```bash
npm run typecheck
npm run lint
npm run build
npm run verify
npm run format:check
```

If `format:check` fails, run `npm run format` and commit the result. To format
automatically, turn on "format on save" in your editor with the Prettier extension.

## Current ML Status

- The deployed broad category model is integrated into the local backend.
- The canonical RGB13 color mapper is integrated into the local backend.
- The Add Item and replacement-image flows can request category and color suggestions from the backend.
- Additional category and type model experiments exist under `ml/models/` and `ml/scripts/`, but they are not necessarily deployed.
- `ml/experiments/` contains development sets, frozen evaluation definitions, holdouts, and generated experiment outputs.
- Experiment names such as `v2`, `current`, and `final` include historical context. Check the active backend paths and experiment ground truth before assuming that a model or output is current.

## Important Local-Only Files

The following should not be committed through normal Git workflows:

- `.env`
- `.venv-type-v2/`
- `node_modules/`
- `dist/`
- Large trained model binaries such as `.keras` and `.joblib`
- Raw training images
- Personal wardrobe test and holdout images
- Generated caches, debug panels, predictions, and reproducible build output

Before committing, review `git status` and verify that canonical workbooks or manually curated ground truth were not changed unintentionally.

## Team Workflow

1. Pull the latest changes before starting work.
2. Create a focused feature or fix branch.
3. Keep commits small and limited to one logical change when possible.
4. Do not commit generated datasets, model binaries, virtual environments, or build output.
5. Do not overwrite canonical ML workbooks, frozen splits, or ground truth without coordinating with the team.
6. Treat holdout and external evaluation sets as frozen unless a task explicitly says otherwise.
7. Record experiment methods and conclusions, but avoid committing every generated prediction table, cache, or debug image.
8. Run the relevant typecheck, build, lint, or ML verification before requesting review.

## Known Onboarding Gaps

- The Python requirements file is still being cleaned up.
- Distribution of local model binaries is being formalized.
- Supabase migrations and edge functions remain in the repository as legacy/inactive infrastructure.
- Some historical ML names still use `v2`, `current`, `final`, or experiment-specific naming even when parts of those files support the current pipeline.
- Raw and held-out image datasets require a separate authorized handoff because they are not stored in normal Git.

## First-Time Checklist

- [ ] Clone the repository.
- [ ] Run `npm ci` inside `frontend/`.
- [ ] Create `.venv-type-v2` with Python 3.12.
- [ ] Install `ml/requirements.txt` and resolve any documented missing backend dependency with the project owner.
- [ ] Obtain the required category and RGB13 color model binaries.
- [ ] Place the model binaries at their documented paths.
- [ ] Run `npm start`.
- [ ] Confirm the frontend opens on port `5173`.
- [ ] Confirm the backend starts on port `8000`.
- [ ] Verify that `/api/category-prediction` and `/api/color-prediction` requests reach the backend during an item upload.
