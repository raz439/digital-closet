# Digital Closet

A web app for managing a personal wardrobe: upload clothing photos, get
automatic tags (category, color), browse and filter items, and build outfits.
Final project for a B.Sc. in Data Science and Engineering, built by a team of four.

The academic project and repository are Digital Closet. The application and
website are named Armoire. Keep existing technical identifiers, database names,
folders and the repository name unchanged.

Before changing anything in backend/, read backend/AGENTS.md.

## Current architecture

The app runs locally. The frontend stores items and outfits in localStorage and
images in IndexedDB; a separate Python ML server returns predictions. The FastAPI
backend is not yet integrated with either. See [backend/AGENTS.md](backend/AGENTS.md)
for backend architecture, approved plans, current BE-2 status and safety rules.

## Repo map

| Path | What is in it |
| --- | --- |
| `frontend/` | The React + TypeScript + Vite app, and its taxonomy check scripts |
| `backend/` | FastAPI user/authentication API, SQLModel schemas and models, Alembic migrations, worker and backend tests |
| `ml/` | Dataset metadata, experiments, model contracts and Python ML scripts. TensorFlow today, moving to PyTorch |
| `scripts/` | `start-ml-backend.mjs`, which starts the local Python ML server |
| `docker-compose.yml` | Local database, backend, worker and Caddy services, health checks and PostgreSQL volume |
| `Caddyfile` | Proxies `/api` and `/api/*` to the backend; other paths return 404 |

See [README.md](README.md) for setup and startup, and
[backend/README.md](backend/README.md) for the backend folder map and template origin.

## Commands

Run from `frontend/`, with Node 24 (see `frontend/.nvmrc`):

| Command | What it does |
| --- | --- |
| `npm ci` | Install dependencies |
| `npm run dev` | Start the app on port 5173 |
| `npm run dev:frontend` | Start only the frontend; equivalent to `npm run dev` |
| `npm run dev:backend` | Start only the local Python ML server |
| `npm run dev:all` | Start the frontend and ML server together; also used by `npm start` |
| `npm start` | Start the app and the local ML server together |
| `npm run typecheck` | Check TypeScript types |
| `npm run lint` | Run ESLint. Any error or warning fails |
| `npm run build` | Make a production build |
| `npm run preview` | Preview the production build locally |
| `npm run verify` | Run the taxonomy check scripts |
| `npm run format` | Format the code with Prettier |
| `npm run format:check` | Check formatting without changing files |
| `npm run check` | Run every check in order and stop at the first failure |

## Frontend: before you say a task is done or open a pull request

Run every command from `frontend/`. If a step fails, fix it and start again
from step 2.

1. `npm ci`
2. `npm run format`
3. `npm run check` (format:check, lint, typecheck, verify, build)
4. `npm run dev`, then try the screens you changed at http://localhost:5173.
   If you cannot open a browser, write "Not tried in the browser" instead.
5. Commit, push your branch and open a pull request into `main`. In the pull
   request, write what you tried in step 4.

## Backend: before you say a task is done or open a pull request

Use the canonical [backend development and validation commands](backend/AGENTS.md#development-and-validation)
and [database safety rules](backend/AGENTS.md#database-safety).

1. Sync the locked backend environment, format, and run static and line-ending checks.
2. Rebuild the backend/worker image and run tests against a separate disposable database.
3. Start the stack, verify health and migrations, and try the changed routes in Swagger.
4. Commit, push your branch and open a pull request into `main`, writing what you
   tried in step 3.

Report unavailable checks as "Not run" with the reason. Never claim Docker
validation passed without running it.

## How we work

- Never push to `main`. Every change goes through a branch and a pull request.
- One branch per task, named by type: `feature/...`, `fix/...`, `refactor/...`, `chore/...`.
- Keep pull requests small and about one thing, ideally under 400 changed lines.
- Never commit secrets (`.env`), model files or datasets. Models and data
  live on Hugging Face.
- Itay is responsible for GitHub Actions; do not implement that task here.

## Not decided yet

University VM details and access to the required models still need confirmation.
Ask the team instead of guessing, and record confirmed decisions in the final
backend design document.
