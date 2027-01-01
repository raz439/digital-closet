# API contract

The routes the frontend can use today, and the shape of their answers. The
backend serves them under `/api/v1`; locally, Caddy forwards
`http://localhost:8080/api/...` to the backend. The full, always-current list is
the interactive documentation at http://localhost:8000/docs.

Update this file in the same pull request that changes a route below.

## Login

| Route | What it does |
| --- | --- |
| `POST /users/signup` | Register with JSON `email`, `password` (8-128 characters), optional `full_name` and `wears` |
| `POST /login/access-token` | Log in with form fields `username` (the email) and `password`; answers `{"access_token": "...", "token_type": "bearer"}` |
| `GET /users/me` | The logged-in user |
| `PATCH /users/me` | Change the user's own `email`, `full_name` or `wears`; answers the user |
| `PATCH /users/me/password` | Change the password with `current_password` and `new_password` (8-128 characters); a wrong current password answers `400` |
| `DELETE /users/me` | Delete the user's own account with all their pieces, images, looks and calendar; an admin gets `403` |

Every other route needs the header `Authorization: Bearer <access_token>`.

`wears` says which clothes the user wears: `womens`, `mens` or `both`. The site requires it at
sign-up. It is `null` for older users until they choose in Settings, and cannot be cleared.

Sign-up always creates a regular user. The site doesn't use these routes: administrators
manage accounts with `GET` and `POST /users/`, and `PATCH` and `DELETE /users/{id}`;
`GET /users/{id}` also answers a user's own account; and `POST /login/test-token` checks a
token. There is no email verification, password reset or refresh token yet.

## Closet items

Each user sees and changes only their own items. Another user's item answers
`404`, as if it did not exist.

| Route | What it does |
| --- | --- |
| `GET /items/` | List items: `{"data": [item, ...], "count": n}` |
| `POST /items/` | Add an item by hand; answers `201` with the item |
| `GET /items/{id}` | One item |
| `PATCH /items/{id}` | Change only the fields sent; answers the whole item |
| `DELETE /items/{id}` | Delete; answers `{"message": "Item deleted successfully"}` |

An item:

```json
{
  "id": "uuid",
  "name": "Blue tee",
  "category": "tops",
  "type": "T-Shirt",
  "colors": ["white"],
  "styles": [],
  "seasons": ["summer"],
  "details": {"fit": "slim"},
  "favorite": false,
  "archived": false,
  "brand": null,
  "notes": null,
  "created_at": "2026-12-17T08:53:56Z",
  "updated_at": "2026-12-17T08:53:56Z",
  "image_urls": {"cutout": "/api/v1/media/items/...?expires=...&sig=..."}
}
```

`name` and `category` are required when adding. `category`, `type`, `colors`,
`styles`, `seasons` and the keys and values of `details` must come from
[taxonomy/clothing.json](../taxonomy/clothing.json). A detail must apply to the
item's type, and an item without a type has no details. In `PATCH`, sending
`null` clears `type`, `brand` or `notes`; `null` is not allowed for the other
fields.

`GET /items/` query parameters, all optional; every filter given must match:

| Parameter | Meaning |
| --- | --- |
| `category`, `type` | Exact value |
| `color`, `style`, `season` | The item's list contains this value |
| `favorite` | `true` or `false` |
| `archived` | `true` or `false`; without it, archived items are listed too |
| `q` | Text in the name, brand or notes, any letter case |
| `sort` | `newest` (default), `oldest` or `name` |
| `skip`, `limit` | Paging: skip this many, then return up to `limit` (1-100, default 100). `count` is the total before paging |

## Photo uploads and jobs

| Route | What it does |
| --- | --- |
| `POST /photo-uploads/` | Upload one photo as multipart form field `file`; answers `202` with `{"upload_id": "...", "job_id": "..."}`, or `403` when `PHOTO_UPLOAD_EMAILS` is set and does not list the user |
| `GET /photo-uploads/{id}` | `{"id", "original_filename", "created_at", "job_id"}` |
| `GET /jobs/{id}` | `{"id", "upload_id", "status", "step", "error", "draft_ids": [...]}` |
| `POST /item-suggestions/` | Suggest the fields of one garment photo, sent as multipart form field `file`; saves nothing. `{"name", "category", "type", "colors", "styles", "seasons", "details", "source"}`, where `source` is the model. The answer can take half a minute or more; `503` when the model is turned off or does not answer |

A photo must be a real JPEG, PNG or WebP image of at most 15 MB and 40
megapixels. A larger file answers `413` (`too_large`); a file that is not such an
image answers `422` with `fields.file`. The saved photo is turned upright, and its
hidden data, including GPS location, is removed.
Through Caddy (port 8080), a request body over 20 MB is refused with a plain
`413` that has no JSON body; treat any `413` as "photo too large".

Each upload gets exactly one job. `status` is `queued`, `processing`,
`ready_for_review` or `failed`; `step` is free text such as "finding garments".
Check the job about every 2 seconds until it is `ready_for_review` or `failed`.
By default (`PIPELINE_ADAPTER=fake`) the worker returns one made-up draft per photo
after about 2 seconds. A job that fails is tried up to 3 times; then it is `failed`
with a short `error` message for the user.

## Drafts

A job that is `ready_for_review` lists its drafts in `draft_ids`. Each draft is one
garment the pipeline found; the user edits it, then approves or rejects it. The list
is empty when the pipeline found no garment in the photo, or only ones too small to use.

| Route | What it does |
| --- | --- |
| `GET /drafts/?upload_id=&review_state=` | `{"data": [draft, ...], "count": n}`, oldest first; both filters are optional |
| `GET /drafts/{id}` | One draft |
| `PATCH /drafts/{id}` | Save edits; the body has the fields of `PATCH /items/{id}` |
| `POST /drafts/{id}/images` | Make another image of the garment and choose it; answers the draft after about 20 seconds. It costs money, so `403` for a user who may not upload photos |
| `PUT /drafts/{id}/image` | Choose one of the images, with `{"number": 0}`; answers the draft |
| `POST /drafts/{id}/approve` | Adds the draft to the closet and answers the new item |
| `POST /drafts/{id}/reject` | Marks the draft rejected; it never becomes an item |

```json
{
  "id": "...",
  "upload_id": "...",
  "review_state": "pending",
  "values": {"name": "T-shirt", "category": "tops", "type": "T-Shirt", "colors": ["white"], "...": "..."},
  "predicted": {"...": "the pipeline's guess"},
  "edited_values": {"...": "the user's edits"},
  "warnings": ["..."],
  "model_version": "fake-1",
  "item_id": null,
  "image_url": "/api/v1/media/cutouts/...?expires=...&sig=...",
  "image_urls": ["/api/v1/media/cutouts/...?expires=...&sig=..."],
  "image_number": 0,
  "can_make_image": true,
  "created_at": "2026-12-17T10:00:00Z"
}
```

`values` is what approving saves: the pipeline's guess with the user's edits on
top. Edits are saved as they are; approving checks them against the taxonomy and
answers `422` with `fields` when something is wrong. `review_state` is `pending`,
`approved` or `rejected`, and changes only once. Approving an approved draft
answers the same item again, and `item_id` points to it. Editing, approving or
rejecting a draft that is no longer pending answers `409` (`conflict`), except
rejecting a rejected draft, which answers it again.

`image_urls` has every image made for the garment, oldest first, and `image_number` is the
chosen one, which approving puts in the closet. `can_make_image` is `false` after 5 images,
after the review, and for a draft without a saved cut-out, such as one from before January
2027. `POST /drafts/{id}/images` then answers `409`, and also while another image of the
draft is being made. When the image model fails it answers `503` and nothing changes.

## Saved looks

Each user sees and changes only their own looks. Another user's look answers
`404`.

| Route | What it does |
| --- | --- |
| `GET /outfits/` | List looks, newest first: `{"data": [look, ...], "count": n}`. Paging with `skip` and `limit` like `GET /items/` |
| `POST /outfits/` | Save a new look; answers `201` with the look |
| `GET /outfits/{id}` | One look |
| `PUT /outfits/{id}` | Save the whole look again: name, occasion, season and every piece; answers the look |
| `DELETE /outfits/{id}` | Delete the look and take it off every calendar day |

A look:

```json
{
  "id": "uuid",
  "name": "Office day",
  "occasion": "work",
  "season": "all year",
  "created_at": "2026-12-17T08:53:56Z",
  "updated_at": "2026-12-17T08:53:56Z",
  "items": [
    {"clothing_item_id": "uuid", "position": 0, "x": 0.5, "y": 0.24, "scale": 1.0, "rotation": 0.0, "z_index": 10}
  ]
}
```

`POST` and `PUT` send `name`, `occasion`, `season` and `items`, without `id`,
the dates or `position`; the order of `items` is the pieces' order. `occasion` is
`casual`, `work`, `party`, `date` or `travel`, and `season` comes from the
taxonomy's seasons. `items` holds 1 to 30 different pieces from the user's own
closet, each with its place on the look's canvas: `x` and `y` (a fraction of the
canvas, usually 0 to 1), `scale` (above 0, at most 10), `rotation` in degrees and `z_index`
(-10000 to 10000). Otherwise the answer is `422` with `fields`, such as
`items` or `items.0.scale`.

Deleting a garment removes it from every look it is in, and keeps the looks, even
a look left with no pieces.

## Calendar

| Route | What it does |
| --- | --- |
| `GET /calendar/?start=&end=` | `{"data": [entry, ...], "count": n}` by day, then in the order added. `start` and `end` (`YYYY-MM-DD`, both included) are optional |
| `POST /calendar/` | Plan a look for a day with `{"outfit_id": "uuid", "day": "2027-01-05"}`; answers `201` with the entry |
| `DELETE /calendar/{id}` | Take the look off that day; the look stays saved |

An entry is `{"id": "uuid", "outfit_id": "uuid", "day": "2027-01-05"}`. A day can
hold several looks, but the same look only once: planning it again answers `409`
(`conflict`). Planning another user's look answers `404`.

## Taste quiz

| Route | What it does |
| --- | --- |
| `GET /taste-quiz/` | The user's answers. Before the first answer, `color_preference` and `answered_at` are `null` and `liked_looks` is empty |
| `PUT /taste-quiz/` | Save the answers, replacing earlier ones; answers them |

`PUT` sends `{"color_preference": "both", "liked_looks": ["womens-old-money-winter", ...]}`.
`color_preference` is `all_color`, `mostly_color`, `both`, `mostly_neutral` or
`all_neutral`. `liked_looks` holds 1 to 200 pictures the user picked, each named for what it
shows: whose clothes (`womens` or `mens`), the style, and `summer`, `midseason` or `winter`.
Otherwise the answer is `422` with `fields`.

## Rejected looks

| Route | What it does |
| --- | --- |
| `GET /rejected-looks/` | `{"data": [look, ...], "count": n}`: every suggested look the user said no to, newest first |
| `PUT /rejected-looks/` | Save one; the same pieces again replace the earlier reason. Answers the look |

`PUT` sends `{"item_ids": [...], "reason": "colors", "request": "Dinner outside"}`.
`item_ids` holds the 1 to 30 pieces of the look, all from the user's closet. `reason` is
`colors`, `combination`, `piece`, `style` or `null`, and `request` is what the user asked for,
up to 1000 characters, or `null`. The answer adds `rejected_at` and lists the pieces sorted.
Otherwise the answer is `422` with `fields`.

## My Style photos

| Route | What it does |
| --- | --- |
| `GET /style-photos/?kind=&start=` | `{"data": [photo, ...], "count": n}`, newest first. `kind` is `worn` (the outfit of a day) or `loved` (a look the user likes). `start` (`YYYY-MM-DD`, optional) leaves out the outfits of earlier days |
| `POST /style-photos/?kind=&day=` | Save a photo sent as the form field `file`, checked like a photo upload; answers `201` with the photo. `worn` needs a `day`, and `loved` has none |
| `PATCH /style-photos/{id}` | Change `note` (up to 500 characters) or `sent_to_closet`; answers the photo |
| `DELETE /style-photos/{id}` | Delete the photo and its files |

A photo has `id`, `kind`, `day`, `note`, `sent_to_closet`, `created_at`, and the signed links
`image_url` and `preview_url`. A day holds one outfit: another answers `409` (`conflict`).
Another user's photo answers `404`. Saving a photo adds nothing to the closet;
`sent_to_closet` only remembers that the site sent it to `POST /photo-uploads/`.

## Images

Image files are private. Routes that return a draft or an item first check the
owner, then include signed links: `image_url` on a draft (its cutout, or the
uploaded photo while there is none) and `image_urls` on an item, by kind
(`photo`, `cutout`, `preview`). `preview` is a WebP copy at most 400 px wide of
the image the closet shows (the cutout, or else the photo), for cards and lists;
the backend makes it whenever that image changes. Use a link directly in an `<img>` tag; it needs no login
token. A link stays the same for the whole clock hour and works for one to two
hours, so fetch the draft or item again for a fresh one. An invalid or expired
link answers `403`.

| Route | What it does |
| --- | --- |
| `POST /items/{id}/image?kind=photo` | Add or replace the item's `photo` or `cutout` image (multipart field `file`, checked like a photo upload); answers the item |

Approving a draft gives the new item its own copy of the draft's image. Deleting
an item deletes its image files.

## Admin panel

Admins only (`is_superuser`); anyone else gets `403`. These routes show the photos of
all users.

| Route | What it does |
| --- | --- |
| `GET /admin/users` | The users who have uploaded a photo, by name: `[{"id", "name", "email"}, ...]` |
| `GET /admin/photos` | The newest 200 photos: `{"data": [photo, ...], "count": n}`, where `count` is all photos. `?owner_id=` keeps only one user's photos in both |
| `GET /admin/photos/{id}` | One photo with every recorded step of the pipeline, in order, in `steps` |
| `GET /admin/totals` | `{"photos", "average_seconds", "steps": [...], "days": [...]}`: calls, failures, time and cost for each step and model, and the cost of each day in Israel time. `?owner_id=` counts only one user's photos |

A photo has `id`, `owner` (name or email), `created_at`, `status`, `attempts`, `error`,
`photo_url`, `garments` (what the user got, before their own edits, each with
its `review_state`: `pending`, `approved` or `rejected`), `failed_steps` (in
the last attempt), `interrupted` (the attempts that ended early although no step failed,
such as `[1]`, because the worker stopped), `ai_calls`, `seconds` and `cost_usd`. The last
three are `null` when no step was recorded. A step has `attempt`, `garment` (from 0, `null` for the whole
photo), `name`, `model` (`null` for our own code), `prompt`, `answer`, `input_urls`,
`output_urls`, `error`, `started_at`, `seconds`, `cost_usd` and `another_image`, which is
`true` when the user asked for one more image after the photo was done. Such steps count in
`ai_calls` and `cost_usd`, but not in `seconds` and `failed_steps`. After 30 days a step
keeps only its times, cost and error. Deleting an account removes its photos from the
totals too.

## Errors

Every error answer has the same shape:

```json
{
  "error": {
    "code": "validation_error",
    "message": "Some fields are invalid",
    "fields": {"type": "Unknown type 'Jeans' for category 'tops'"}
  }
}
```

`fields` maps each invalid field to its problem, and is `{}` for other errors.
A body field is named by its path, such as `name` or `details.fit`; a query or
path parameter has a prefix, such as `query.sort`. A body that is not valid
JSON is reported as `body`.

| Status | `code` | When |
| --- | --- | --- |
| 400 | `bad_request` | For example a wrong email or password at login, or signing up with an email already in use |
| 401 | `unauthorized` | No login token |
| 403 | `forbidden` | Invalid token, or not allowed |
| 404 | `not_found` | Not found, or belongs to another user |
| 409 | `conflict` | Changing your email to one already in use, reviewing a draft that is no longer pending, asking for another image of a draft that cannot have one, or planning a look twice on one day |
| 413 | `too_large` | An uploaded photo over 15 MB |
| 422 | `validation_error` | Invalid fields; see `fields` |
| 503 | `error` | `POST /item-suggestions/` when the model is turned off or does not answer, and `POST /drafts/{id}/images` when the image model fails |

Show `message` to the user when there is no better text for the `code`.
