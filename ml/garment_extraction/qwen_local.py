"""Asks Qwen2.5-VL on our own GPU."""

import torch

from .qwen import accessory_question, instruction, outfit_instruction, type_question

# Repeated text is proposed in blocks and Qwen itself accepts or rejects every token.
LOOKUP = dict(prompt_lookup_num_tokens=10)

def infer_qwen(photo, processor, model, capture_type):
    extra = "" if capture_type in ("single","hanger") else outfit_instruction
    # The same processor measures and encodes the same EXIF-oriented image.
    image_processor = processor.image_processor
    geometry = image_processor(images=[photo], return_tensors="pt")
    grid = geometry["image_grid_thw"][0].tolist()
    patch = image_processor.patch_size
    processed_size = (grid[2]*patch, grid[1]*patch)
    del geometry
    coordinate_hint = f"Resized model image width={processed_size[0]}, height={processed_size[1]} pixels."
    messages = [{"role": "user", "content": [
        {"type": "image"}, {"type": "text", "text": coordinate_hint + "\n" + instruction + extra}
    ]}]
    prompt = processor.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
    inputs = processor(text=[prompt], images=[photo], return_tensors="pt").to(model.device)
    assert inputs["image_grid_thw"][0].tolist() == grid
    with torch.inference_mode():
        ids = model.generate(**inputs, max_new_tokens=2048, do_sample=False, **LOOKUP)
    output = processor.batch_decode(ids[:, inputs.input_ids.shape[1]:], skip_special_tokens=True)[0]
    return output, dict(source_size=photo.size, processed_size=processed_size, image_grid_thw=grid, patch_size=patch)

def ask_accessories(photo, processor, model):
    messages=[{"role":"user","content":[{"type":"image"},{"type":"text","text":accessory_question}]}]
    prompt=processor.apply_chat_template(messages,tokenize=False,add_generation_prompt=True)
    inputs=processor(text=[prompt],images=[photo],return_tensors="pt").to(model.device)
    with torch.inference_mode():
        ids=model.generate(**inputs,max_new_tokens=160,do_sample=False,**LOOKUP)
    raw=processor.batch_decode(ids[:,inputs.input_ids.shape[1]:],skip_special_tokens=True)[0]
    return raw

def ask_type(photo, processor, model):
    messages=[{"role":"user","content":[{"type":"image"},{"type":"text","text":type_question}]}]
    prompt=processor.apply_chat_template(messages,tokenize=False,add_generation_prompt=True)
    inputs=processor(text=[prompt],images=[photo],return_tensors="pt").to(model.device)
    with torch.inference_mode():
        ids=model.generate(**inputs,max_new_tokens=120,do_sample=False,**LOOKUP)
    raw=processor.batch_decode(ids[:,inputs.input_ids.shape[1]:],skip_special_tokens=True)[0]
    return raw

class QwenReader:
    def __init__(self, processor, model):
        self.processor,self.model=processor,model

    def infer(self, photo, capture_type):
        return infer_qwen(photo,self.processor,self.model,capture_type)

    def accessories(self, photo):
        return ask_accessories(photo,self.processor,self.model)

    def type(self, photo):
        return ask_type(photo,self.processor,self.model)
