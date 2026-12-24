"""Step 2: SAM 3 on our own GPU draws a mask for each garment name."""

import numpy as np
import torch
from PIL import Image

from .settings import confidence, mask_threshold

def full_precision(output):
    """The encoder output back in float32, so that the mask decoder runs exactly as before."""
    convert=lambda v: v.float() if torch.is_tensor(v) and v.is_floating_point() else type(v)(map(convert,v)) if type(v) in (tuple,list) else v
    for name,value in list(output.items()):
        output[name]=convert(value)
    return output

def all_finite(value):
    if torch.is_tensor(value):
        return bool(torch.isfinite(value).all())
    return all(map(all_finite,value)) if isinstance(value,(tuple,list)) else True

class PromptSegmenter:
    """Runs SAM 3 text prompts on regions of one photo.

    The image encoder runs once per region and its output serves every prompt on that region. Masks are enlarged one
    at a time, which avoids the memory failure of V5 on large photos, and before the threshold, which gives smooth edges.
    """
    def __init__(self, sam, processor, photo, keep=3):
        self.sam,self.processor,self.photo,self.keep=sam,processor,photo,keep
        self.regions={}

    def region(self, roi, turns):
        key=(tuple(roi),turns)
        if key in self.regions:
            self.regions[key]=self.regions.pop(key)
            return self.regions[key]
        while len(self.regions)>=self.keep:
            self.regions.pop(next(iter(self.regions)))
        crop=self.photo.crop(roi)
        if turns:
            crop=Image.fromarray(np.rot90(np.asarray(crop),turns).copy())
        if self.sam.device.type=="cuda":
            pixels=self.processor(images=crop,return_tensors="pt",device=self.sam.device)["pixel_values"]
            with torch.autocast(self.sam.device.type,dtype=torch.float16):
                vision=self.sam.get_vision_features(pixel_values=pixels)
            vision=full_precision(vision)
            if not all_finite(list(vision.values())):
                vision=self.sam.get_vision_features(pixel_values=pixels)
        else:
            pixels=self.processor(images=crop,return_tensors="pt")["pixel_values"].to(self.sam.device)
            vision=self.sam.get_vision_features(pixel_values=pixels)
        self.regions[key]=(vision,(crop.height,crop.width))
        return self.regions[key]

    def __call__(self, prompt, roi, turns=0, threshold=None, limit=40):
        threshold=confidence if threshold is None else threshold
        cut=float(np.log(mask_threshold/(1-mask_threshold)))
        found=[]
        with torch.inference_mode():
            vision,size=self.region(roi,turns)
            text=self.processor(text=prompt,return_tensors="pt").to(self.sam.device)
            outputs=self.sam(vision_embeds=vision,input_ids=text["input_ids"],attention_mask=text["attention_mask"])
            scores=outputs.pred_logits[0].sigmoid()
            if outputs.presence_logits is not None:
                scores=scores*outputs.presence_logits[0].sigmoid()
            selected=(scores>threshold).nonzero().flatten()
            if len(selected)>limit:
                selected=selected[scores[selected].topk(limit).indices].sort().values
            left,top,right,bottom=roi
            for index in selected.tolist():
                small=outputs.pred_masks[0,index][None,None].float()
                large=torch.nn.functional.interpolate(small,size=size,mode="bilinear",align_corners=False)[0,0]>cut
                mask=large.cpu().numpy()
                del large
                if not mask.any():
                    continue
                full=np.zeros((self.photo.height,self.photo.width),dtype=bool)
                full[top:bottom,left:right]=np.rot90(mask,-turns)
                found.append((float(scores[index]),full))
        return found
