# Garment extraction service

One photo in, one transparent cutout per garment out. It handles a single item, a
garment on a hanger and a full outfit, and detects which one it is by itself.
The rules come from the team's `final version` notebook.

1. SAM 3 looks for a person. A large person near the middle means an outfit that is being worn.
2. Qwen2.5-VL-3B lists the garments: category, colors, a short name and a rough box.
   For a photo without a person it also says whether the garment is on a hanger.
3. SAM 3 draws a mask for each name.
4. Code rules choose one mask per garment, add a missed bag, sunglasses or second shoe,
   remove duplicates, correct labels and refine the edges.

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

## API

`POST /api/garment-extraction`, multipart form, the original photo in the field `file`
(JPEG, PNG, WebP or HEIC). One photo is processed at a time; others wait.

```json
{
  "model_version": "garment-extraction-1",
  "items": [
    {"category": "Tops", "colors": ["white"], "confidence": 0.9, "cutout": "<base64 PNG>",
     "box": [120, 80, 560, 640]}
  ]
}
```

- `category` is a label and `colors` are values from `taxonomy/clothing.json`.
- `colors` can be empty, for example for a bag that was added by the extra check.
- `box` is where the cutout was taken from: left, top, right, bottom, in pixels of the
  upright photo (after its EXIF rotation). The cutout has exactly that size.
- `items` is empty when no garment was found. An unreadable file answers 400.
- `GET /api/health` answers `{"status": "ok"}`.

## Tests

From `ml/`; they use fake models, so no GPU or weights are needed:

```sh
python -m pytest garment_extraction/tests
```
