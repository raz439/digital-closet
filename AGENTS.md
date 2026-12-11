# Digital Closet

A web app for managing a personal wardrobe: upload clothing photos, get
automatic tags (category, color), browse and filter items, and build outfits.
Final project for a B.Sc. in Data Science and Engineering, built by a team of four.

Today the app runs only on a local machine. Item data lives in the browser
(localStorage, IndexedDB) and a small local Python server returns ML
predictions. We plan to replace this step by step. One idea is a FastAPI
backend with Supabase for the database, login and file storage, but this is
not final: the team will brainstorm and decide before anything is built.
This file describes only what is true now, and grows as each piece lands.

## Repo map

| Folder | What is in it |
| --- | --- |
| `frontend/` | The React + TypeScript + Vite app, and its taxonomy check scripts |
| `ml/` | Dataset metadata, experiments, model contracts and Python ML scripts. TensorFlow today, moving to PyTorch |
| `scripts/` | `start-ml-backend.mjs`, which starts the local Python ML server |

`backend/` does not exist yet. It will arrive later.

## Commands

Run from `frontend/`, with Node 24 (see `frontend/.nvmrc`):

| Command | What it does |
| --- | --- |
| `npm ci` | Install dependencies |
| `npm run dev` | Start the app on port 5173 |
| `npm start` | Start the app and the local ML server together |
| `npm run typecheck` | Check TypeScript types |
| `npm run lint` | Run ESLint. Any error or warning fails |
| `npm run build` | Make a production build |
| `npm run verify` | Run the taxonomy check scripts |
| `npm run format` | Format the code with Prettier |
| `npm run format:check` | Check formatting without changing files |

If your change touches `frontend/`, run these from `frontend/` before you open
a pull request, in this order. If one fails, fix it and start again from step 1.

1. `npm run format`
2. `npm run lint` (must show 0 errors and 0 warnings)
3. `npm run typecheck`
4. `npm run verify`
5. `npm run build`

## How we work

- Never push to `main`. Every change goes through a branch and a pull request.
- One branch per task, named by type: `feature/...`, `fix/...`, `refactor/...`, `chore/...`.
- Keep pull requests small and about one thing, ideally under 400 changed lines.
- Never commit secrets (`.env`), model files or datasets. Models and data
  live on Hugging Face.

## Not decided yet

Architecture, rules for ML models and evaluation, the backend, deployment and
the Python setup are added here, or in a folder's own `AGENTS.md`, by the pull
request that settles each one. Until then, ask the team instead of guessing.
