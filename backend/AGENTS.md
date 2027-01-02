# Backend agent instructions

Read the shared [root instructions](../AGENTS.md) first. See the
[backend README](README.md) for the folder map and template origin, and the
[setup guide](../docs/setup.md#backend) for setup and environment variables.

## Current status

Update this section in every pull request that finishes a backend phase.

BE-1 uses FastAPI for registration, email/password JWT login and user management,
with Alembic migrations. Compose runs PostgreSQL 18 (`pgvector/pgvector:0.8.7-pg18`),
the backend, a worker and Caddy. Startup migrates before creating the first
superuser; it does not reset existing credentials. `user.wears` (`womens`, `mens` or
`both`, migration `f7a2b4c6d8e1`) says which clothes the user wears, for the Semester B
recommendation system; `null` means an older user has not chosen yet.
The site hides and renames some types by it (`frontend/src/lib/wears.ts`); the taxonomy
and the AI stay the same for everyone.

BE-2 adds the wardrobe data model: the `upload_photo`, `processing_job`,
`draft_garment` and `clothing_item` SQLModel tables in `app/models.py`, and the
Alembic migration `7b6e2f4a9c10` that creates them. The migration also adds
database triggers: a draft starts `pending` and can move only once, to `approved`
or `rejected`; a clothing item with a source draft must point to an approved draft
of the same owner, and cannot change that source later. Migration and guard tests
live in `tests/migrations/`.

BE-3 adds the closet routes in `app/api/routes/items.py`: list, add by hand, read,
change and delete the current user's clothing items. Another user's item answers
404. Category, type, colors, styles, seasons and details must match
`taxonomy/clothing.json`; a change is checked together with the stored values.
`GET /items` filters by category, type, color, style, season and favorite,
searches name, brand and notes (`q`), and sorts by newest, oldest or name.
An item can be archived (`archived`, migration `d5e9f2a3b4c6`): it stays in saved
looks and the calendar, and `GET /items` returns it unless `archived=false` is sent.
The site hides archived items from the closet and from suggestions; the Semester B
recommendation system must skip them too.

BE-4 gives every error one shape, `{"error": {"code", "message", "fields"}}`,
from the handlers in `app/core/errors.py`. Routes raise `HTTPException` as usual, or
`FieldValidationError` for field problems found after schema validation. The
frontend-facing routes and error codes are listed in
[docs/api-contract.md](../docs/api-contract.md); update it with any change to them.

BE-5 adds photo uploads: `POST /photo-uploads/` checks the image
with Pillow, turns it upright, strips metadata and saves it under a random name in
`settings.MEDIA_ROOT` (`app/storage.py`); Compose mounts the `media_data` volume
there for the backend and the worker. Each upload creates one queued
`ProcessingJob`. `GET /photo-uploads/{id}` and `GET /jobs/{id}` read them.
Compose runs `WORKER_COUNT` workers (3 by default), each with one photo at a time. A
worker (`app/worker.py`) claims a queued job with `FOR UPDATE SKIP LOCKED`. Users take
turns: the next photo is the oldest one of the user whose last photo started longest
ago, so a big batch of one user never holds up another's. It then runs
`process_photo` from `app/pipeline.py` outside any transaction, saves the drafts and
sets the job to `ready_for_review` in one commit. A failure requeues the job until its third attempt, then marks it
`failed` with a user-safe message. On startup it requeues jobs stuck in
processing for over 10 minutes, and repeats that every minute, so a worker that
crashes and restarts quickly does not leave its job stuck. A worker holds a PostgreSQL
advisory lock on its job, and a job whose lock is held is never requeued: its photo is
only slow, and starting it again would pay for its images twice. A worker that is told
to stop (SIGTERM) finishes its current photo first, and `scripts/deploy.sh` waits for that,
because a retry starts the photo from the beginning and pays for its images again.
`PIPELINE_ADAPTER`
picks the adapter: `fake` (one made-up draft after `FAKE_PIPELINE_SECONDS`, the
default) or `stages`, which runs the photo through three stages in `app/stages/`, one
file and one owner each: `segmentation.py` (find and cut out every garment, with its
category), `catalog_image.py` (make a catalog photo of it) and `attributes.py` (type,
details, colors, styles, seasons and name). `contract.py` defines what they pass on.
All three have a real version, but the default adapter and each stage's default stay
`fake`. Rules:
- Change `contract.py` only in its own pull request that all three owners agree to.
- A real stage adds a setting that picks it, with the fake as the default, so the
  other two can still run everything on a laptop.
- A stage raises when it cannot answer, and uses a timeout on every model call, so a
  photo always ends. `scripts/deploy.sh` waits 15 minutes for the photos in progress, so
  all garments together should take less.
- `run.py` handles failures: segmentation fails the attempt; a failed catalog image
  falls back to the cut-out, and failed attributes leave only the category, each
  with a warning. Values outside the taxonomy are dropped with a warning.
- The attributes stage may correct the category; the user is then asked to check it.
The segmentation stage is real with `SEGMENTATION_STAGE=service` (default `fake`): it
sends the photo to the garment extraction service (`ml/garment_extraction`) at
`SEGMENTATION_URL`, port 8002, and gets the cut-out, category and box of every garment,
about 30-70 seconds a photo. To be reached from Docker the service needs
`GARMENT_HOST=0.0.0.0`; keep that port closed to the internet. A failed call raises, so
the worker tries the photo again. A cut-out that is too small to use (`MIN_SHORT_SIDE`
and `MIN_LONG_SIDE` in `segmentation.py`) gets no draft, and its step says why. The service
itself leaves out of a photo of a full look (`left_out` in its answer), before SAM
searches: accessories except hats, scarves, sunglasses and ties; any garment of which only
a small piece shows, such as a bag's strap; and bags that are partly hidden (decided Dec 31,
2026 and Jan 1, 2027). After SAM it leaves out clothes that hardly show, such as a shirt hem
under a sweater.
The catalog image stage is real with `CATALOG_STAGE=openrouter` (default `fake`): it
sends the cut-out to `OPENROUTER_MODEL` (Seedream 5.5) through OpenRouter, about 20
seconds and $0.04 a garment, with no retry. `run.py` makes up to 5 images of a photo at the
same time (`IMAGES_AT_ONCE`) and reads the details one after the other, because the
Ollama server is no faster with several questions. When the garment's `original` and `box` are
known, it also sends the user's photo with everything except the garment blurred, so
the face is not sent; accessories never send it. For clothes that others mostly cover,
such as a top under an open jacket, the prompt also names the type ("Tank Top"), because
the model invented sleeves or drew the jacket. Both pictures are tilted by 15 degrees
first (`TILT_DEGREES`), because the model often returned neat, front-facing photos
almost unchanged.
It asks for a transparent background
(`"background": "transparent"`), so clothes can overlap in a look; another model must
support that too. The key goes only in `.env`. The
prompt is in `app/stages/catalog_prompt/`: shared rules, one file per category, and the
stain rule (`stains.md`), which stays last because the model often ignored it higher up.
After changing it or the pictures sent, raise `PROMPT_VERSION` and compare the images again. While
segmentation is fake the "cut-out" is the whole photo, face included.
The attributes stage is real with `ATTRIBUTES_STAGE=ollama` (default `fake`): it asks
the vision model `OLLAMA_MODEL` on the Ollama server `OLLAMA_URL`, about 13 seconds a
garment. The server's address goes only in `.env`. The faculty server is shared, so an
answer can be slow or missing. The prompt and JSON format come from the ML-1
comparison and are built from `taxonomy/clothing.json`; changing them needs a new
comparison. The category model is not connected, so the stage never corrects the
category yet.
`POST /item-suggestions/` (`app/api/routes/suggestions.py`) gives the "Add one piece by
hand" form its AI suggestions without a job or a draft: it asks the same vision model
for the category, then for the attributes, with the photo at most 512 px so the user
waits less. It answers 503 unless `ATTRIBUTES_STAGE=ollama`, so made-up values are never shown.
The worker saves each garment's catalog image as the draft's `cutout_path`, and what it was
made from: the cut-out (`garment_path`), its box and its type (migration `a1c3e5d7b9f2`).
`POST /drafts/{id}/images` makes another image from them, because the model draws a
different one each time. It runs in the request, not as a job, so the user waits about 20
seconds and never behind other photos; if the backend restarts meanwhile, the user presses again. A
PostgreSQL advisory lock refuses a second press while one is being made. Every image stays
in `image_paths`, up to `MAX_IMAGES` (5), and `PUT /drafts/{id}/image` chooses one. The
details are not read again, so the user's edits stay.
Each step of the stages is saved in the `pipeline_step` table (migration
`e6f1a3b5c7d9`) for the admin panel: the model, prompt, answer, pictures in and out,
time, cost and error. A stage wraps its work in `trace.step()`
(`app/trace.py`), and the worker saves every step on its own, so a failed attempt keeps
its steps and a photo never fails because of a step that could not be saved. A new model
call in a stage needs its own `trace.step()`. The pictures are WebP copies, at most
1024 px. The garment extraction service lists its own model calls in its answer, also in
a `502`; `app/stages/segmentation.py` saves each one as a step, and the time after the
last call as `cut_out_garments`. When the service reports no calls (no answer, or its
`local` mode), all its work is one `find_garments` step. Prompts, answers and pictures are deleted after 30 days; times, costs
and errors stay.
The admin routes (`app/api/routes/admin.py`) show every user's photos with these steps,
and the totals, to admins only (`is_superuser`). The page is `AdminPage.tsx` in the
frontend; a new step needs its label in `STEP_KINDS` (`frontend/src/lib/adminApi.ts`).
Draft routes (`app/api/routes/drafts.py`) list, read and edit the user's drafts
and approve or reject them. Approving locks the draft row, checks the merged
values against the taxonomy, sets the draft `approved` and inserts the item in
one transaction; approving again returns the same item.
Signed image links (`app/core/media_links.py`): responses carry HMAC-signed links
to `GET /media/{path}`, which serves the file without a login token until the
link expires at a fixed hour boundary (one to two hours). Approving copies the
draft's image into the item's `image_paths`; `POST /items/{id}/image` adds or
replaces an item image (new file first, then the database, then the old file is
deleted); deleting an item, or a user, deletes their files. Each item also gets a
`preview`, a WebP at most 400 px wide of the cutout (or else the photo), made
whenever that image changes; `python -m app.backfill_previews` adds missing ones.
The worker runs the file cleanup (`app/cleanup.py`) when it starts and then once a
day: drafts drop their images once approved or rejected, or after 30 days, old steps
drop their pictures, prompts and answers, and
files under `MEDIA_ROOT` that no record points to are deleted once they are over
an hour old (a route saves a new file before the database points to it).
`python -m app.cleanup --dry-run` shows what it would delete.
Caddy refuses request bodies over 20 MB before they reach the backend.

BE-9 adds saved looks and the calendar: the `outfit`, `outfit_item` and
`calendar_entry` tables and the migration `c4d8e1f2a3b5` that creates them, with
routes in `app/api/routes/outfits.py` and `app/api/routes/calendar.py`. Saving a
look replaces all its pieces; every piece must be a different item from the user's
own closet, checked in the route while those item rows are locked until the
commit. Deleting a garment deletes its `outfit_item` rows (`ON DELETE CASCADE`), so
it leaves every look but the looks stay. A calendar entry belongs to its look's
owner, and `uq_calendar_entry_outfit_id_day` keeps a look to once per day.

The taste quiz (`app/api/routes/taste_quiz.py`, table `taste_quiz`, migration
`a8c3d5e7f9b1`) keeps one set of answers per user for the Semester B recommendation
system: how colorful they dress and the look pictures they picked. A picture's name says
its style, such as `womens-old-money-winter`. These styles are not the ones in
`taxonomy/clothing.json`, so the recommendation system will need to match the two.

The My Style tab (`app/api/routes/style_photos.py`, table `style_photo`, migration
`b9d4e6f8a1c3`) keeps more of the user's taste for the same system: a photo of each day's
outfit (`worn`, one a day) and looks they love from anywhere (`loved`, with an optional
note). Pieces enter the closet only when the user asks: the site then sends the outfit's
photo to `POST /photo-uploads/` and sets `sent_to_closet`. A new table with files must be added to
`referenced_paths` in `app/cleanup.py`, or the nightly cleanup deletes them.

When the user says no to a look on the Stylist page (`app/api/routes/rejected_looks.py`,
table `rejected_look`, migration `c2e4a6b8d0f1`), its pieces, the reason and what the user
asked for are kept for the same system, and the site does not suggest those pieces together again. There is no table
for looks the user likes: liking a suggested look saves it, so it is an `outfit`.

The frontend uses the backend for login, sign-up and closet items (FE-1), saves
each item's photo with `POST /items/{id}/image?kind=cutout` (FE-2), and saves looks
and calendar days with the BE-9 routes. Add Piece uploads photos to the pipeline,
follows their jobs in the background and shows the drafts to edit, approve or reject.

BE-8 put the app on the university VM: HTTPS, a deploy on every merge to `main` and a
nightly backup of the database and photos that keeps the newest 2 nights. See
[Deploying to the VM](../docs/deployment.md#deploying-to-the-vm).

The VM can run the full photo flow: a `garments` container runs the garment extraction
service without a GPU, and `PHOTO_UPLOAD_EMAILS` limits who may upload photos. See
[Turning on the photo pipeline](../docs/deployment.md#turning-on-the-photo-pipeline).
Semester B adds the recommendation system and the AI chat. Not implemented yet, and not
yet assigned to a semester: the vector extension and vector columns.

## Agreed architecture

These decisions come from the team's final backend design (part 1). Record new
backend decisions in this file, in the pull request that settles them.

Images are stored as private files on the server disk and accessed through
short-lived signed links (implemented in BE-5).

Workers claim jobs from a PostgreSQL jobs table using `FOR UPDATE SKIP LOCKED`.
Jobs allow up to 3 attempts. On startup and then every minute, each worker
requeues jobs that a crashed worker left in processing for over 10 minutes. Do not add
Redis or Celery. (Implemented in BE-5.)

`processing_job.upload_id` is unique, so each photo has at most one job. Agreed in
BE-5 (Itay's BE-2 review question): one processing job per upload; a photo with
several garments gives one job that creates several drafts. Catalog
image jobs and rerunning newer models on old photos (around BE-7) need a migration
that adds a job kind column and replaces that unique rule.

The app runs on the university VM with Docker Compose. Supabase was only a fallback
and is not used.

## Backend development rules

- Follow the current layout: routes in `backend/app/api/routes/`, request/response
  schemas and SQLModel tables in `backend/app/models.py`, shared database and
  business logic in `backend/app/crud.py`, and configuration, security and database
  setup in `backend/app/core/`. Authentication/session dependencies live in
  `backend/app/api/deps.py`.
- Scope every user-owned resource to the authenticated user. Derive ownership
  from `CurrentUser`; never trust an owner ID supplied by the client. Keep
  administrator permissions explicit. Every query for a user-owned resource
  must filter by the authenticated user's ID.
- Every database schema change needs an Alembic migration in
  `backend/app/alembic/versions/`, in the same pull request. Do not bypass
  migrations with table creation in application startup or tests.
- Approving a draft: in one transaction, first set the draft's `review_state` to
  `approved`, then insert the `ClothingItem` that points to it. The
  `clothing_item` trigger rejects an item whose source draft is not yet approved,
  so the reverse order in the design document fails.
- Every new API route needs automated tests. User-owned resources also need
  cross-user isolation tests.
- Never expose passwords, password hashes, secrets or authentication tokens in
  logs, reports or committed files. Use public response schemas that exclude
  passwords, hashes and secrets; return tokens only in intended authentication
  responses.
- Never commit real environment files. Keep examples free of secrets.
- Keep dependencies reproducible through the committed `backend/uv.lock`.
  Include lockfile updates with intentional dependency changes in `backend/pyproject.toml`.
- Shell scripts must use LF line endings.
- Keep TensorFlow and other ML model dependencies out of the backend.
- Do not introduce additional services without team approval.

## Database safety

- Never run tests against development data. Tests use the separate disposable
  `digital_closet_test` database; the test wrapper refuses any target that does
  not end in `_test` or that matches the development database.
- On Windows, run tests through Docker (checklist step 6); running pytest
  directly on Windows skips the Bash startup tests.
- Never overwrite an existing `.env`. Changing `.env` does not reset existing
  database or administrator passwords.
- Stop the stack with `docker compose down`, without `--volumes`, to keep the
  database.

## Before you open a pull request

Follow the backend checklist in the
[root AGENTS.md](../AGENTS.md#backend-before-you-say-a-task-is-done-or-open-a-pull-request).
