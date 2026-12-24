"""Step 2: SAM 3 draws a mask for each garment name."""

import numpy as np
import torch
from PIL import Image
from scipy import ndimage

from .rules import mask_iou
from .settings import (
    confidence,
    mask_threshold,
    person_min_area,
    person_min_centrality,
    person_min_height,
    person_min_score,
)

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

def find_person(segmenter, photo):
    """The main person, chosen as in the extraction, and whether the photo shows an outfit that is being worn."""
    best=None
    for score,mask in segmenter("person",(0,0,*photo.size)):
        ys,xs=np.nonzero(mask)
        area=len(xs)/mask.size
        centrality=max(0,1-np.hypot(xs.mean()/photo.width-.5,ys.mean()/photo.height-.5)/np.sqrt(.5))
        found=dict(score=score,area=float(area),height=float((np.ptp(ys)+1)/photo.height),centrality=float(centrality),
                   rank=float(.40*np.sqrt(area)+.35*centrality+.25*score))
        if best is None or found["rank"]>best["rank"]:
            best=found
    worn=(best is not None and best["score"]>=person_min_score and best["area"]>=person_min_area
          and best["height"]>=person_min_height and best["centrality"]>=person_min_centrality)
    return worn,best

RESCUE_PROMPTS = {"skirt":("bottoms","Skirt"),"pants":("bottoms","Pants"),"shorts":("bottoms","Other"),
                  "dress":("dresses","Dress"),"shirt":("tops","Other"),"sweater":("knitwear","Sweater"),
                  "jacket":("jackets-coats","Jacket"),"shoes":("shoes","Other"),"bag":("bags","Other")}

def rescue_single_item(segmenter, photo, full_frame):
    """Find the central item when the Qwen name gave no mask. Tries generic names and four orientations."""
    options=[]
    h,w=photo.height,photo.width
    for turns in (0,2,1,3):
        for prompt,labels in RESCUE_PROMPTS.items():
            for score,mask in segmenter(prompt,full_frame,turns):
                area=np.count_nonzero(mask)/mask.size
                cy,cx=ndimage.center_of_mass(mask[::8,::8])
                off_center=float(np.hypot(cx*8/w-.5,cy*8/h-.5))
                if .03<=area<=.9 and off_center<=.25:
                    options.append(dict(score=score,mask=mask,prompt=prompt,labels=labels,turns=turns,area=area,
                                        off_center=off_center,rank=score*(1-off_center)))
        # Keep only the best few in memory.
        options=sorted(options,key=lambda x:-x["rank"])[:3]
        if options and options[0]["score"]>=.7:
            break
    return options[0] if options and options[0]["score"]>=.5 else None

def accessory_gate(name, score, mask, main_mask, main_box, other_masks, final):
    """Is this bag or pair of sunglasses plausibly on the main person?"""
    area=np.count_nonzero(mask)
    x1,y1,x2,y2=main_box
    ys,xs=np.nonzero(mask[::4,::4])
    if not len(ys):
        return False,"empty",{}
    cy=(ys.mean()*4-y1)/(y2-y1)
    reach=max(3,int(.02*(y2-y1)))
    # Work on a reduced copy: distance to the person does not need full resolution.
    person=ndimage.binary_dilation(main_mask[::4,::4],iterations=max(1,reach//4))
    contact=np.count_nonzero(mask[::4,::4] & person)/len(ys)
    other=max((np.count_nonzero(mask & m)/area for m in other_masks),default=0.0)
    relative=area/((x2-x1)*(y2-y1))
    evidence=dict(score=score,contact=float(contact),other_person=float(other),relative_area=float(relative),vertical_position=float(cy))
    if other>=.2:
        return False,"other_person",evidence
    if any(mask_iou(mask,e["mask"])>=.5 for e in final):
        return False,"already_extracted",evidence
    if name=="sunglasses":
        ok=score>=.6 and contact>=.6 and cy<=.3 and relative<=.04
    else:
        ok=score>=.6 and contact>=.1 and .05<=cy<=.95 and .003<=relative<=.6
    return ok,"plausible" if ok else "weak_evidence",evidence
