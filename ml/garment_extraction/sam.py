"""What the masks of SAM 3 are used for besides the garments themselves."""

import numpy as np
from scipy import ndimage

from .rules import mask_iou
from .settings import (
    person_min_area,
    person_min_centrality,
    person_min_height,
    person_min_score,
)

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

def rescue_single_item(segmenter, photo, full_frame, garment_listed):
    """Find the central item when the Qwen name gave no mask. Tries generic names and four orientations.

    When Qwen listed no garment there is probably none, so only the upright photo is tried.
    """
    options=[]
    h,w=photo.height,photo.width
    for turns in (0,2,1,3) if garment_listed else (0,):
        if hasattr(segmenter,"ask_together"):  # Hosted: one paid call for all the names, not one each.
            segmenter.ask_together(RESCUE_PROMPTS,full_frame,turns,"find_any_garment")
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
