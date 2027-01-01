# Garment extraction service

One photo in, one transparent cutout per garment out. It handles a single item, a
garment on a hanger and a full outfit, and detects which one it is by itself.
The rules come from the team's `final version` notebook.

1. SAM 3 looks for a person. A large person near the middle means an outfit that is being worn.
2. Qwen2.5-VL-3B lists the garments: category, colors, a short name and a rough box.
   For a photo without a person it also says whether the garment is on a hanger.
3. SAM 3 draws a mask for each name.
4. Code rules choose one mask per garment, add missed sunglasses or a second shoe,
   remove duplicates, correct labels and refine the edges.

## Two modes

`GARMENT_MODELS` picks where the two models run. The rules and the answer are the same.

| | `local` (default) | `hosted` |
| --- | --- | --- |
| Masks | SAM 3 on our GPU | SAM 3 on Roboflow's API |
| List of garments | Qwen2.5-VL-3B on our GPU | A vision model on the faculty Ollama server |
| Needs | GPU, weights, `requirements.txt` | A Roboflow key, the BGU network or VPN, `requirements-hosted.txt` |
| `model_version` | `garment-extraction-1` | `garment-extraction-1-hosted` |

Requirements, setup and weights below are for `local`. For `hosted`, see [Hosted mode](#hosted-mode).

## Requirements

- An NVIDIA GPU. The notebook ran on a 16 GB T4, where an outfit took about 15-32
  seconds once the models were loaded. Without a GPU the service stops at startup.
- On a GPU under 20 GB the two models are swapped for every photo, which adds loading
  time: on a T4, 55-70 seconds for each photo and about 100 for the first one. The caller
  needs a longer timeout than that. A larger GPU keeps both loaded.
- About 11 GB of model weights on disk. They are never committed.

## Setup

From `ml/`, in a separate Python environment (not the TensorFlow one):

```sh
pip install -r garment_extraction/requirements.txt
```

Copy these two folders from `Models` in the team's Drive into
`ml/models/garment_extraction/`, or set `GARMENT_MODELS_DIR` to where they are:

```text
Qwen--Qwen2.5-VL-3B-Instruct/
facebook--sam3/
```

The service never downloads weights. SAM 3 is a gated model: getting it from Hugging
Face instead needs an approved account.

## Run

```sh
python -m garment_extraction.server
```

It listens on `127.0.0.1:8002`. For a backend inside Docker on Linux, set
`GARMENT_HOST=0.0.0.0` so the container can reach it, and keep the port closed to the
internet: the service has no login.

## Hosted mode

**Privacy: this mode sends the whole photo, including the face, to Roboflow, and to the
faculty Ollama server. Use it only with photos of our own team.** New Roboflow workspaces
let the company use your content to improve its products and license it to others. An admin
turns this off in Settings, under Project Settings. Do it before the first photo.

From `ml/`, without torch or a GPU:

```sh
pip install -r garment_extraction/requirements-hosted.txt
```

Settings, from the environment or from the `.env` file in the repository root (never committed):

| Name | Value |
| --- | --- |
| `ROBOFLOW_API_KEY` | The key of the Roboflow workspace |
| `OLLAMA_URL` | The address of the faculty server |
| `OLLAMA_MODEL` | Default `muse-glimmer-1.5:latest` |
| `OLLAMA_VERIFY_TLS` | Default `true`. `false` only for a self-signed certificate inside the university |

`GARMENT_MODELS` itself is read only from the environment. In PowerShell:

```powershell
$env:GARMENT_MODELS = "hosted"; python -m garment_extraction.server
```

- All the garment names of a photo go in one SAM call, up to 16 names. Every closer look at
  a garment is a call of its own, because it sends a different part of the photo. The log
  shows the number of calls for each photo. Roboflow lists SAM 3 at 0.5 credits per 1,000
  images, and the free plan has 10 credits a month.
- When a photo without a person gives no mask at all, one more call asks for nine general
  names together, such as skirt and shoes. If the vision model did list a garment, up to
  three more calls repeat this with the photo turned.
- A failed or late call answers 502, never an empty `items`, which means "no garment".
- On 6 real photos (2 outfits, 2 single items, 2 on a hanger) it found every garment the GPU
  mode found, plus tights. 5 photos took 28-36 seconds with 2-3 SAM calls, and an outfit
  with 5 garments took 65 seconds with 11, when each name was still a call of its own.
  Most of that is the Ollama server reading the photo.
- A phone or a camera in the hand is left out, by the question and again in code.

## API

`POST /api/garment-extraction`, multipart form, the original photo in the field `file`
(JPEG, PNG, WebP or HEIC). The `local` mode processes one photo at a time, because the GPU
has no room for more, and others wait. The `hosted` mode takes several photos at once.

```json
{
  "model_version": "garment-extraction-1",
  "items": [
    {"category": "Tops", "type": null, "colors": ["white"], "confidence": 0.9, "cutout": "<base64 PNG>",
     "box": [120, 80, 560, 640]}
  ],
  "left_out": [{"name": "black belt", "reason": "belts, jewelry, other small accessories and partly hidden bags are left out of a full look"}],
  "calls": [
    {"name": "find_garment", "model": "sam-3", "prompt": "white t-shirt",
     "area": [60, 40, 620, 700], "turns": 0, "answer": "{\"found\": 1, \"scores\": [0.9]}",
     "pictures": ["<base64 JPEG>"], "error": null, "after": 26.1, "seconds": 1.9}
  ]
}
```

- `category` is a label, and `type` and `colors` are values from `taxonomy/clothing.json`.
  `type` is only for clothes of an outfit photo that other clothes probably cover, such as a top under
  an open jacket: at most `mostly_hidden_share` of the person's area shows (`settings.py`). It is
  null for everything else, and when the model is not sure.
- `colors` can be empty, for example for a bag that was added by the extra check.
- `box` is where the cutout was taken from: left, top, right, bottom, in pixels of the
  upright photo (after its EXIF rotation). The cutout has exactly that size.
- `items` is empty when no garment was found. An unreadable file answers 400,
  and in the hosted mode a model that failed answers 502.
- `left_out` lists what an outfit photo doesn't show well enough, because its catalog image
  would be mostly invented. The vision model says how much of each garment is `visible`.
  Anything that is `only_a_detail`, such as a bag's strap or shoes at the edge of the photo,
  is left out, and so is a bag that is not `clear`. Belts, jewelry, watches and other small
  accessories are always left out. SAM never searches for any of these. Hats, scarves,
  sunglasses and ties are kept (`KEPT_IN_OUTFIT` in `rules.py`). All accessories stay in a
  photo of a single item, and when no clothes or shoes are listed; only then is a missed bag
  searched for. Jewelry and watches are left out next to a bag or another larger accessory
  too. `left_out` also lists clothes that hardly show, such as a shirt hem under a sweater:
  SAM finds them, but less than `min_visible_share` of the person's area shows
  (`settings.py`).
- `calls` lists every call to a hosted model, in order, for the backend's admin panel
  (`report.py`). `area` is the part of the photo that was sent (`null` for all of it),
  after `turns` quarter turns to the left. `pictures` show that part with what SAM found in
  blue, one for each name it found. In a call for several names, `prompt` has one name on
  each line and the `scores` in `answer` are listed by name. `after` counts seconds from
  the moment the photo arrived. A 502 has the calls too, and the last one holds the error.
  In the `local` mode the list is empty.
- `GET /api/health` answers `{"status": "ok"}`.

## Tests

From `ml/`; they use fake models, so no GPU or weights are needed:

```sh
python -m pytest garment_extraction/tests
```
