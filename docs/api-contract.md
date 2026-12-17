# API contract

The routes the frontend can use today, and the shape of their answers. The
backend serves them under `/api/v1`; locally, Caddy forwards
`http://localhost:8080/api/...` to the backend. The full, always-current list is
the interactive documentation at http://localhost:8000/docs.

Update this file in the same pull request that changes a route below.

## Login

| Route | What it does |
| --- | --- |
| `POST /users/signup` | Register with JSON `email`, `password` (8-128 characters), optional `full_name` |
| `POST /login/access-token` | Log in with form fields `username` (the email) and `password`; answers `{"access_token": "...", "token_type": "bearer"}` |
| `GET /users/me` | The logged-in user |

Every other route needs the header `Authorization: Bearer <access_token>`.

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
  "brand": null,
  "notes": null,
  "created_at": "2026-12-17T08:53:56Z",
  "updated_at": "2026-12-17T08:53:56Z"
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
| `q` | Text in the name, brand or notes, any letter case |
| `sort` | `newest` (default), `oldest` or `name` |
| `skip`, `limit` | Paging: skip this many, then return up to `limit` (1-100, default 100). `count` is the total before paging |

## Photo uploads and jobs

| Route | What it does |
| --- | --- |
| `POST /photo-uploads/` | Upload one photo as multipart form field `file`; answers `202` with `{"upload_id": "...", "job_id": "..."}` |
| `GET /photo-uploads/{id}` | `{"id", "original_filename", "created_at", "job_id"}` |
| `GET /jobs/{id}` | `{"id", "upload_id", "status", "step", "error", "draft_ids": [...]}` |

A photo must be a real JPEG, PNG or WebP image of at most 15 MB and 40
megapixels. A larger file answers `413` (`too_large`); a file that is not such an
image answers `422` with `fields.file`. The saved photo is turned upright, and its
hidden data, including GPS location, is removed.
Through Caddy (port 8080), a request body over 20 MB is refused with a plain
`413` that has no JSON body; treat any `413` as "photo too large".

Each upload gets exactly one job. `status` is `queued`, `processing`,
`ready_for_review` or `failed`; `step` is free text such as "finding garments".
Check the job about every 2 seconds until it is `ready_for_review` or `failed`.
For now the worker uses a fake pipeline that returns one made-up draft per photo
after about 2 seconds. A job that fails is tried up to 3 times; then it is `failed`
with a short `error` message for the user.

## Drafts

A job that is `ready_for_review` lists its drafts in `draft_ids`. Each draft is one
garment the pipeline found; the user edits it, then approves or rejects it.

| Route | What it does |
| --- | --- |
| `GET /drafts/?upload_id=&review_state=` | `{"data": [draft, ...], "count": n}`, oldest first; both filters are optional |
| `GET /drafts/{id}` | One draft |
| `PATCH /drafts/{id}` | Save edits; the body has the fields of `PATCH /items/{id}` |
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
  "image_url": "/api/v1/media/originals/...?expires=...&sig=...",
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

## Images

Image files are private. Routes that return a draft or an item first check the
owner, then include signed links: `image_url` on a draft (its cutout, or the
uploaded photo while there is none) and `image_urls` on an item, by kind
(`photo`, `cutout`). Use a link directly in an `<img>` tag; it needs no login
token. A link stays the same for the whole clock hour and works for one to two
hours, so fetch the draft or item again for a fresh one. An invalid or expired
link answers `403`.

| Route | What it does |
| --- | --- |
| `POST /items/{id}/image?kind=photo` | Add or replace the item's `photo` or `cutout` image (multipart field `file`, checked like a photo upload); answers the item |

Approving a draft gives the new item its own copy of the draft's image. Deleting
an item deletes its image files.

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
| 409 | `conflict` | Changing your email to one already in use, or reviewing a draft that is no longer pending |
| 413 | `too_large` | An uploaded photo over 15 MB |
| 422 | `validation_error` | Invalid fields; see `fields` |

Show `message` to the user when there is no better text for the `code`.
