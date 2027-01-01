"""Geometry and label rules. Nothing here runs a model."""

import re

import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.cluster.vq import kmeans2

OPEN_FRONT = {("jackets-coats",None),("knitwear","Cardigan"),("knitwear","Hoodie"),("tops","Button-Up Shirt")}
CLOTHING = {"tops","bottoms","dresses","knitwear","jackets-coats"}

def mask_iou(a, b):
    union=np.count_nonzero(a | b)
    return np.count_nonzero(a & b)/union if union else 0.0

def containment(inner, outer):
    size=np.count_nonzero(inner)
    return np.count_nonzero(inner & outer)/size if size else 0.0

def lab_pixels(rgb):
    c=np.asarray(rgb,dtype=np.float32)/255
    c=np.where(c>.04045,((c+.055)/1.055)**2.4,c/12.92)
    xyz=c @ np.array([[.4124,.2126,.0193],[.3576,.7152,.1192],[.1805,.0722,.9505]],np.float32)
    xyz=xyz/np.array([.9505,1,1.089],np.float32)
    f=np.where(xyz>.008856,np.cbrt(xyz),7.787*xyz+16/116)
    return np.stack([116*f[...,1]-16,500*(f[...,0]-f[...,1]),200*(f[...,1]-f[...,2])],-1)

def background_distance(photo_lab, garment, blocked, below_only=False):
    """Lab distance of every pixel from the nearest colour seen just outside the garment."""
    unit=max(garment.shape)
    near=ndimage.distance_transform_edt(~garment)
    ring=(near>unit*.012) & (near<unit*.16) & ~blocked
    # Pixels enclosed between the garment edges are exactly the ones in question, so they never train the model.
    ys,xs=np.nonzero(garment)
    inside=np.zeros_like(garment)
    for y in range(ys.min(),ys.max()+1):
        row=np.flatnonzero(garment[y])
        if len(row):
            inside[y,row[0]:row[-1]+1]=True
    # Through an open front we can only see what continues above or below it, not what stands at the sides.
    columns=np.arange(garment.shape[1])
    central=(columns>=xs.min()+.2*np.ptp(xs)) & (columns<=xs.min()+.8*np.ptp(xs))
    photo_lab=photo_lab*np.array([.5,1.5,1.5],np.float32)  # Shadows change lightness much more than hue.
    usable=ring & ~inside & central[None,:]
    if below_only:  # An undetected hanger sticks out above the collar and must not be learned as background.
        usable[:int(ys.min()+.6*np.ptp(ys))]=False
    samples=photo_lab[usable]
    if len(samples)<200:
        return None
    rng=np.random.default_rng(7241)
    samples=samples[rng.choice(len(samples),min(6000,len(samples)),replace=False)].astype(np.float64)
    centers,labels=kmeans2(samples,8,minit="++",seed=7241)
    counts=np.bincount(labels,minlength=8)
    centers=centers[counts>=.004*len(samples)]
    return np.min([np.linalg.norm(photo_lab-c,axis=-1) for c in centers],axis=0)

def complete_garment(photo, mask, category, sub_category, hanger=None, threshold=11.0):
    """Restore buttons, labels and visible lining that belong to the garment. Returns mask and diagnostics.

    Never fills lateral gaps (between a sleeve and the body), hanger pixels or background-coloured pixels.
    """
    info=dict(applied=False,filled_holes=0,lining_fraction=0.0,hanger_removed_fraction=0.0,reason="category_not_supported")
    if category not in CLOTHING or not mask.any():
        return mask,info
    ys,xs=np.nonzero(mask)
    margin=int(.2*max(np.ptp(ys),np.ptp(xs)))+1
    top,bottom=max(0,ys.min()-margin),min(mask.shape[0],ys.max()+margin+1)
    left,right=max(0,xs.min()-margin),min(mask.shape[1],xs.max()+margin+1)
    scale=min(1,1024/max(bottom-top,right-left))
    size=(max(1,round((right-left)*scale)),max(1,round((bottom-top)*scale)))
    def shrink(m):
        return np.asarray(Image.fromarray(m[top:bottom,left:right].astype(np.uint8)*255).resize(size,Image.Resampling.BOX))>127
    garment=shrink(mask)
    blocked=shrink(hanger) if hanger is not None else np.zeros_like(garment)
    turns=0
    if blocked.any():
        # Garments shot sideways: turn the working copy so that the hanger is above the garment.
        hy,hx=ndimage.center_of_mass(blocked)
        gy,gx=ndimage.center_of_mass(garment)
        dy,dx=(hy-gy)/garment.shape[0],(hx-gx)/garment.shape[1]
        if abs(dx)>1.5*abs(dy):
            turns=1 if dx>0 else 3
        elif dy>0:
            turns=2
    rgb=np.asarray(photo.crop((left,top,right,bottom)).resize(size,Image.Resampling.BOX))
    garment,blocked,rgb=(np.rot90(v,turns) for v in (garment,blocked,rgb))
    blocked=ndimage.binary_dilation(blocked,iterations=2)
    area=np.count_nonzero(garment)
    ys,xs=np.nonzero(garment)
    x0,width=xs.min(),np.ptp(xs)+1
    distance=background_distance(ndimage.gaussian_filter(lab_pixels(rgb),(1.5,1.5,0)),garment,blocked,below_only=hanger is None)
    added=np.zeros_like(garment)

    # 1. Visible inside of an open garment. The gap must lie between the two fronts.
    if ((category,None) in OPEN_FRONT or (category,sub_category) in OPEN_FRONT) and distance is not None:
        between=np.zeros_like(garment)
        for y in range(ys.min(),ys.max()+1):
            row=np.flatnonzero(garment[y])
            # The opening is narrower than 40% of the garment. This excludes the space under the hem between sleeves.
            for start,stop in zip(row[:-1],row[1:]):
                if 1<stop-start<=.4*width:
                    between[y,start+1:stop]=True
        between[:,:int(x0+.25*width)]=False
        between[:,int(x0+.75*width):]=False
        gaps,count=ndimage.label(between & ~garment)
        lining=np.zeros_like(garment)
        for index,box in enumerate(ndimage.find_objects(gaps),1):
            gap=gaps[box]==index
            center=(ndimage.center_of_mass(gap)[1]+box[1].start-x0)/width
            if .3<=center<=.7:
                usable=gap & ~blocked[box]
                strong=usable & (distance[box]>threshold)
                lining[box]|=ndimage.binary_propagation(strong,mask=usable & (distance[box]>.7*threshold))
        lining=ndimage.binary_opening(lining,iterations=1)
        joined=ndimage.binary_closing(np.pad(garment | lining,4),iterations=3)[4:-4,4:-4]
        lining|=joined & between & ~garment & ~blocked & (distance>.7*threshold) & ndimage.binary_dilation(lining,iterations=4)
        parts,count=ndimage.label(lining)
        touching=np.unique(parts[ndimage.binary_dilation(garment,iterations=2) & (parts>0)])
        sizes=np.bincount(parts.ravel(),minlength=count+1)
        keep=[i for i in touching if sizes[i]>=.0008*area]
        lining=np.isin(parts,keep) & (parts>0)
        fraction=np.count_nonzero(lining)/area
        info["lining_fraction"]=round(float(fraction),4)
        # Without a detected hanger, a thin strip is more likely to be the hanger than lining.
        if hanger is None and fraction<.03:
            info["lining_fraction"]=0.0
        elif fraction<=.45:
            added|=lining
        else:
            info["reason"]="open_area_too_large"
            info["lining_fraction"]=0.0

    # 2. Small enclosed holes: buttons, labels, zip pulls, single missed pixels.
    solid=garment | added
    holes,count=ndimage.label(ndimage.binary_fill_holes(solid) & ~solid)
    for index,box in enumerate(ndimage.find_objects(holes),1):
        hole=holes[box]==index
        pixels=np.count_nonzero(hole)
        if np.count_nonzero(hole & blocked[box])>.3*pixels:
            continue
        ratio=max(hole.shape)/min(hole.shape)
        position=((box[1].start+box[1].stop)/2-x0)/width
        looks_like_background=(distance is not None and np.median(distance[box][hole])<threshold/2
                               and not .3<=position<=.7)
        tiny=pixels<=.0003*area
        small=pixels<=.006*area and ratio<=2.8 or pixels<=.0015*area and ratio<=4.5
        if tiny or (small and not looks_like_background):
            added[box]|=hole
            info["filled_holes"]+=1
    if not added.any():
        info["reason"]="nothing_to_add"
        return mask,info
    added=np.rot90(added,-turns)
    big=Image.fromarray(added.astype(np.uint8)*255).resize((right-left,bottom-top),Image.Resampling.BILINEAR)
    grow=np.asarray(big)>100
    result=mask.copy()
    result[top:bottom,left:right]|=grow
    # Seal the hairline between the old edge and the restored area, only where they meet.
    reach=max(2,round(2/scale))
    k=2*reach+1
    window=result[top:bottom,left:right]
    sealed=ndimage.minimum_filter(ndimage.maximum_filter(window.astype(np.uint8),size=k,mode="nearest"),size=k,mode="nearest")>0
    near=ndimage.maximum_filter(grow.astype(np.uint8),size=2*k+1)>0
    window|=sealed & near
    if hanger is not None:
        before=np.count_nonzero(result)
        result&=~(hanger & ~mask)
        info["hanger_removed_fraction"]=round(float(1-np.count_nonzero(result)/before),5)
    info.update(applied=True,reason="completed",added_fraction=round(float(np.count_nonzero(result & ~mask)/np.count_nonzero(mask)),4),turns=turns)
    return result,info

LABEL_WORDS = [  # Checked in order, on the object name only.
    (r"dress|gown","dresses","Dress"),(r"jumpsuit|romper|overalls","dresses","Jumpsuit"),
    (r"necklace|earrings?|bracelet|ring|pendant|choker","accessories","Jewelry"),(r"sunglasses","accessories","Sunglasses"),
    (r"turtleneck sweater|sweater|jumper|pullover","knitwear","Sweater"),(r"cardigan","knitwear","Cardigan"),
    (r"hoodie","knitwear","Hoodie"),(r"sweatshirt","knitwear","Sweatshirt"),
    (r"sweatpants|joggers","bottoms","Sweatpants"),(r"leggings","bottoms","Leggings"),(r"jeans","bottoms","Jeans"),
    (r"shorts","bottoms","Other"),(r"skirt","bottoms","Skirt"),(r"pants|trousers","bottoms","Pants"),
    (r"blazer","jackets-coats","Blazer"),(r"coat","jackets-coats","Coat"),(r"jacket","jackets-coats","Jacket"),
    (r"t-?shirt|tee","tops","T-Shirt"),(r"tank top|camisole","tops","Tank Top"),(r"bodysuit","tops","Bodysuit"),
    (r"blouse|shirt","tops","Button-Up Shirt"),(r"top|corset","tops","Other"),
    (r"backpack","bags","Backpack"),(r"clutch","bags","Clutch"),(r"handbag|bag|purse","bags","Handbag / Shoulder Bag"),
    (r"boots?","shoes","Boots"),(r"sandals?","shoes","Sandals"),(r"heels?|pumps?","shoes","Heels"),
    (r"sneakers?|trainers?","shoes","Sneakers"),(r"shoes?","shoes","Other"),
    (r"belt","accessories","Belt"),(r"scarf","accessories","Scarf"),(r"hat|cap|beanie","accessories","Hat"),(r"watch","accessories","Watch"),
    (r"necktie|bow ?tie|(?<!hair )tie","accessories","Tie / Bow Tie"),
]

def label_from_words(text):
    # "coat with fur trim" is a coat: ignore whatever follows a preposition.
    name=re.split(r"\b(?:with|on|in|featuring|and)\b",(text or "").casefold())[0]
    found=[(m.end(),-m.start(),c,s) for pattern,c,s in LABEL_WORDS for m in re.finditer(rf"\b(?:{pattern})\b",name)]
    return max(found)[2:] if found else None

def improve_labels(items):
    """Fill a missing category and fix a dress that was labelled as a top. Extraction evidence is not changed."""
    has_bottoms=any(x["taxonomy"].get("category")=="bottoms" or (label_from_words(x["prompt"]) or ("",))[0]=="bottoms" for x in items)
    improved=[]
    for item in items:
        old=item["taxonomy"]
        words=label_from_words(item["prompt"]) or label_from_words(item.get("description_en"))
        new=old
        if words and old.get("category") is None:
            new={**old,"category":words[0],"sub_category":words[1],"status":"filled_from_words"}
        elif words and words[0]=="dresses" and old.get("category")=="tops" and not has_bottoms:
            new={**old,"category":words[0],"sub_category":words[1],"status":"dress_not_top"}
        improved.append(item if new is old else {**item,"taxonomy":new,"taxonomy_before":old})
    return improved

TINY_IN_OUTFIT = {"Jewelry","Watch"}  # So small in a photo of a full look that the result is usually bad.
KEPT_IN_OUTFIT = {"Hat","Scarf","Sunglasses","Tie / Bow Tie"}  # The accessories that a full look keeps.

def item_type(item):
    """The object's name decides, because the model can put a watch under Jewelry or an earring under Other."""
    words=label_from_words(item["prompt"])
    return words[1] if words else item["taxonomy"].get("sub_category")

def is_tiny_in_outfit(item):
    return item_type(item) in TINY_IN_OUTFIT

def is_accessory(item):
    """A bag or any other accessory: a belt, a hat, sunglasses, jewelry... Shoes are not."""
    category=item["taxonomy"].get("category") or (label_from_words(item["prompt"]) or (None,))[0]
    return category in ("bags","accessories") or is_tiny_in_outfit(item)

def split_details(items, image_type):
    """The items to search for, and those of a full look of which the model says that only a small piece shows: the
    strap of a bag, or shoes at the edge of the photo. Their catalog image would be made up."""
    out=[x for x in items if x.get("visible")=="only_a_detail"] if image_type=="outfit" else []
    return (items,[]) if len(out)==len(items) else ([x for x in items if x not in out],out)

def stays_in_outfit(item):
    """Whether an accessory stays next to clothes or shoes. A bag must be clearly visible, because the image model
    invents whatever clothes or an arm cover."""
    category=item["taxonomy"].get("category") or (label_from_words(item["prompt"]) or (None,))[0]
    return item_type(item) in KEPT_IN_OUTFIT or category=="bags" and item.get("visible")=="clear"

def split_accessories(items, image_type):
    """The items to search for, and the accessories of a full look that are left out.

    Next to clothes or shoes only those in KEPT_IN_OUTFIT and clearly visible bags stay. The others are small or partly
    hidden, so their catalog image is mostly invented. Without clothes or shoes the accessories are what the photo is
    about, so they stay, and only jewelry and watches next to a larger one go.
    """
    if image_type!="outfit":
        return items,[]
    if all(map(is_accessory,items)):
        out=[x for x in items if is_tiny_in_outfit(x)]
    else:
        out=[x for x in items if is_accessory(x) and not stays_in_outfit(x)]
    return (items,[]) if len(out)==len(items) else ([x for x in items if x not in out],out)

def split_barely_visible(found, image_type, person_pixels, min_share):
    """The garments to keep, and [(garment, share)] of the clothes of a full look that hardly show.

    share is the garment's visible area compared with the person's. Shoes, bags and accessories are small
    even when all of them shows, so they always stay.
    """
    if image_type!="outfit":
        return found,[]
    shares=[np.count_nonzero(x["mask"])/person_pixels for x in found]
    hidden=[share<min_share and x["item"]["taxonomy"].get("category") in CLOTHING
            for x,share in zip(found,shares)]
    if all(hidden):
        return found,[]
    return ([x for x,out in zip(found,hidden) if not out],
            [(x,share) for x,share,out in zip(found,shares,hidden) if out])

def remove_repeated_garments(final, items, one_piece_containment, same_iou):
    """Drop a second copy of a garment. Returns kept entries, {dropped_id: (kept_id, reason)} and {id: new one-piece label}.

    A one-piece is a garment labelled as a dress or jumpsuit, or a top whose mask also covers the bottoms.
    It is never returned together with the bottoms that it covers.
    """
    labels={x["id"]:x["taxonomy"] for x in items}
    category={i:t.get("category") for i,t in labels.items()}
    prompts={x["id"]:x.get("prompt") for x in items}
    clothes=[e for e in final if category.get(e["item_id"]) in CLOTHING]
    size={e["item_id"]:np.count_nonzero(e["mask"]) for e in clothes}
    dropped,relabelled={},{}
    def drop(entry,kept_id,reason):
        dropped[entry["item_id"]]=(kept_id,reason)
    def needed(whole,part):
        # Most of the bottoms already inside a dress is enough. A top must contain practically all of it.
        is_bottoms=category[part["item_id"]]=="bottoms"
        return .5 if is_bottoms and category[whole["item_id"]]=="dresses" else one_piece_containment
    def covers(whole,part):
        return containment(part["mask"],whole["mask"])>=needed(whole,part)
    def is_one_piece(entry):
        kind=category[entry["item_id"]]
        return kind=="dresses" or kind in ("tops","knitwear") and any(
            category[e["item_id"]]=="bottoms" and size[e["item_id"]]<same_iou*size[entry["item_id"]] and covers(entry,e) for e in clothes)
    for whole in sorted(filter(is_one_piece,clothes),key=lambda e:-size[e["item_id"]]):
        if whole["item_id"] in dropped:
            continue
        inside=[e for e in clothes if e is not whole and category[e["item_id"]] in ("tops","bottoms","knitwear")
                and e["item_id"] not in dropped and covers(whole,e)]
        bottoms=[e for e in inside if category[e["item_id"]]=="bottoms"]
        if bottoms and len(bottoms)<len(inside) and containment(whole["mask"],np.logical_or.reduce([e["mask"] for e in inside]))>=one_piece_containment:
            drop(whole,inside[0]["item_id"],"two_pieces_cover_the_one_piece")
            continue
        for part in inside:
            drop(part,whole["item_id"],"part_of_one_piece")
        if category[whole["item_id"]]!="dresses":
            words=label_from_words(prompts[whole["item_id"]])
            skirt=any(labels[e["item_id"]].get("sub_category")=="Skirt" for e in bottoms)
            relabelled[whole["item_id"]]=words[1] if words and words[0]=="dresses" else "Dress" if skirt else "Jumpsuit"
    order=sorted((e for e in clothes if e["item_id"] not in dropped),
                 key=lambda e:(e["status"]!="extracted",-e["score"],e["item_id"]))
    for i,entry in enumerate(order):
        for better in order[:i]:
            if better["item_id"] not in dropped and mask_iou(entry["mask"],better["mask"])>=same_iou:
                drop(entry,better["item_id"],"same_mask")
                break
    return [e for e in final if e["item_id"] not in dropped],dropped,relabelled

def fill_worn_holes(mask, person, other_items):
    """Restore buttons that were cut out of a garment while it is worn.

    Only small, compact holes that lie on the person and belong to no other item are filled. A gap between an arm
    and the body shows the background, so it is outside the person mask and stays open.
    """
    ys,xs=np.nonzero(mask)
    window=(slice(ys.min(),ys.max()+1),slice(xs.min(),xs.max()+1))
    garment=mask[window]
    holes,_=ndimage.label(ndimage.binary_fill_holes(garment) & ~garment)
    area,result,filled=np.count_nonzero(garment),mask.copy(),0
    for index,box in enumerate(ndimage.find_objects(holes),1):
        hole=holes[box]==index
        pixels=np.count_nonzero(hole)
        in_photo=tuple(slice(b.start+w.start,b.stop+w.start) for b,w in zip(box,window))
        compact=pixels>=.6*hole.size and max(hole.shape)<=1.5*min(hole.shape)
        if pixels>.006*area or not (compact or pixels<=.0003*area):
            continue
        if np.count_nonzero(hole & person[in_photo])<.8*pixels:
            continue
        if any(np.count_nonzero(hole & m[in_photo])>.3*pixels for m in other_items):
            continue
        result[in_photo]|=hole
        filled+=1
    return result,dict(applied=filled>0,filled_holes=filled,reason="completed" if filled else "nothing_to_add",
                       added_fraction=round(float(np.count_nonzero(result)/np.count_nonzero(mask)-1),4))

def second_shoe(entry, candidates, person, other_items):
    """The other shoe of the pair, if SAM already found it. Qwen often gives one box for both shoes."""
    chosen=entry["mask"]
    parts,count=ndimage.label(chosen)
    sizes=np.sort(np.bincount(parts.ravel())[1:])[::-1]
    if count>1 and sizes[1]>=.5*sizes[0]:
        return None  # Two parts of similar size: the pair is already there.
    options=[]
    for c in candidates:
        ratio=np.count_nonzero(c["mask"])/np.count_nonzero(chosen)
        if (c["score"]>=.5 and .33<=ratio<=3 and containment(c["mask"],chosen)<.1 and containment(c["mask"],person)>=.5
                and all(containment(c["mask"],m)<.3 for m in other_items)):
            options.append(c)
    return max(options,key=lambda c:c["score"],default=None)

def type_correction(items, extracted_ids, answer):
    """The id of the one top that is really a dress or a jumpsuit, or None. Extracted bottoms prove that it is a top."""
    if answer not in ("dress","jumpsuit"):
        return None
    found={x["id"]:x["taxonomy"].get("category") for x in items if x["id"] in extracted_ids}
    tops=[i for i,category in found.items() if category=="tops"]
    return tops[0] if len(tops)==1 and not {"bottoms","dresses"} & set(found.values()) else None

def drop_specks(mask, fraction=.001):
    """Remove isolated crumbs smaller than 0.1% of the item."""
    parts,count=ndimage.label(mask)
    if count<2:
        return mask
    sizes=np.bincount(parts.ravel())
    keep=sizes>=fraction*sizes[1:].sum()
    keep[0]=False
    return keep[parts]
