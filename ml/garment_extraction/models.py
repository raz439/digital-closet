"""Load the two models from the local weights folder. Nothing is downloaded.

The weights go straight to the GPU (device_map), so the computer does not need RAM for a whole model.
"""

import gc
import os
import threading
from pathlib import Path

import torch

from .qwen_local import QwenReader
from .sam_local import PromptSegmenter

QWEN_FOLDER = "Qwen--Qwen2.5-VL-3B-Instruct"
SAM_FOLDER = "facebook--sam3"
DEFAULT_MODELS_DIR = Path(__file__).resolve().parents[1] / "models" / "garment_extraction"
# Both models together do not fit in a 16 GB GPU, so a smaller GPU holds one at a time.
KEEP_BOTH_FROM_BYTES = 20e9


def weights_folder(name: str) -> Path:
    folder = Path(os.environ.get("GARMENT_MODELS_DIR") or DEFAULT_MODELS_DIR) / name
    if not (folder / "config.json").is_file() or not any(folder.glob("*.safetensors")):
        raise FileNotFoundError(f"Model weights are missing: {folder}. See ml/garment_extraction/README.md")
    return folder


class Models:
    version = "garment-extraction-1"

    def __init__(self) -> None:
        if not torch.cuda.is_available():
            raise RuntimeError("The garment extraction service needs an NVIDIA GPU with CUDA")
        weights_folder(QWEN_FOLDER)
        weights_folder(SAM_FOLDER)
        self.keep_both = torch.cuda.get_device_properties(0).total_memory >= KEEP_BOTH_FROM_BYTES
        self.loaded = {}
        self.turn = threading.Lock()  # The GPU has room for one photo at a time.

    def _get(self, name, load):
        if name not in self.loaded:
            if not self.keep_both:
                self.loaded.clear()
                gc.collect()
                torch.cuda.empty_cache()
            self.loaded[name] = load(weights_folder(name))
        return self.loaded[name]

    def qwen(self):
        """(processor, model)"""
        return self._get(QWEN_FOLDER, self._load_qwen)

    def sam(self):
        """(processor, model)"""
        return self._get(SAM_FOLDER, self._load_sam)

    # A small GPU holds one model at a time: the caller drops a reader or a segmenter before it asks for the other.
    def reader(self):
        return QwenReader(*self.qwen())

    def segmenter(self, photo):
        processor, model = self.sam()
        return PromptSegmenter(model, processor, photo)

    def finish(self, photo):
        """Nothing to clean up between photos: a loaded model stays for the next one."""

    @staticmethod
    def _load_qwen(folder):
        from transformers import AutoProcessor, Qwen2_5_VLForConditionalGeneration

        processor = AutoProcessor.from_pretrained(
            folder, local_files_only=True, min_pixels=256 * 28 * 28, max_pixels=1024 * 28 * 28
        )
        model = Qwen2_5_VLForConditionalGeneration.from_pretrained(
            folder, local_files_only=True, dtype=torch.float16, attn_implementation="sdpa", device_map="cuda"
        )
        return processor, model.eval()

    @staticmethod
    def _load_sam(folder):
        from transformers import Sam3Model, Sam3Processor

        processor = Sam3Processor.from_pretrained(folder, local_files_only=True)
        return processor, Sam3Model.from_pretrained(folder, local_files_only=True, device_map="cuda").eval()
