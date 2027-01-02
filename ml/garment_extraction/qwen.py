"""Step 1: a vision model lists the garments in the photo. The questions, and the reading of its answers."""

import json
import re
from collections import Counter

import numpy as np

from .rules import is_accessory

taxonomy = {"accessories":["Belt","Scarf","Hat","Sunglasses","Jewelry","Watch","Tie / Bow Tie","Hair Accessories","Gloves & Socks","Other"],"bags":["Handbag / Shoulder Bag","Clutch","Backpack","Other"],"bottoms":["Jeans","Pants","Sweatpants","Leggings","Skirt","Other"],"dresses":["Dress","Jumpsuit","Other"],"jackets-coats":["Blazer","Coat","Jacket","Other"],"knitwear":["Sweater","Sweatshirt","Hoodie","Cardigan","Knit Vest","Other"],"shoes":["Sneakers","Sandals","Heels","Ballet Flats","Boots","Loafers","Flip Flops","Mules","Other"],"tops":["T-Shirt","Tank Top","Button-Up Shirt","Long Sleeve Top","Bodysuit","Strapless","Other"]}
colors = ["white","beige","brown","black","gray","blue","green","yellow","orange","red","pink","purple","burgundy","gold","silver"]

instruction = """
Return only one JSON object with image_type (single, hanger, or outfit) and items (a list).
Include subject_box in the same absolute pixel coordinate format. For an outfit it must enclose the main person and visible held or worn accessories. For single or hanger it should tightly enclose the main garment. Use null if unknown. For single or hanger, return only the central item. Ignore hangers, background fabric,
unrelated objects, and people other than the main subject. For outfit, list visible clothing
and accessories worn or held by the main subject. Do not guess hidden items.
Each item must contain category, sub_category, colors (list), description_en,
sam_prompt (short English visual noun phrase, e.g. 'black shoulder bag'),
and boxes (list of [x1,y1,x2,y2], in absolute pixels of the resized model input, with origin at the top left. Do not normalize).
Return one tight box per visible physical component. Treat matching shoes as one item
with one box per visible shoe. Do not include the entire person in an item box.
Use the exact allowed category and sub_category strings below. Use Other if appropriate.
Use [] for unknown colors. Describe the visible item independently of the taxonomy strings.
""" + json.dumps({"taxonomy": taxonomy, "allowed_colors": colors})

outfit_instruction = (
    "\nFor an outfit, inspect the main subject from head to feet before returning JSON. "
    "Check for eyewear, jewelry, bags, belts, ties, bow ties and visible shoes including partially visible shoes. "
    "Do not infer invisible components. List upper and lower pieces of a coordinated set separately "
    "if visible seams, hems or a gap support two garments. Distinguish separate layers only when visible. "
    "List each physical garment once, even if different words describe it. "
    "Use brief natural object names for SAM prompts. "
    "Give each item a field visible, for how much of the object itself the photo shows. "
    "clear: most of it is in view. "
    "partly_hidden: clothes, an arm, hair, another object or the edge of the photo covers much of it. "
    "only_a_detail: only a small piece is in view, such as the strap of a bag whose body is not in the photo."
)
visible_values = ("clear","partly_hidden","only_a_detail")

def validate_qwen(photo,qwen_text,qwen_geometry):
    COORDINATES = "xyxy absolute pixels on processed Qwen image; converted to original pixels"
    def normalize_box(raw, processed_size, source_size):
        if not isinstance(raw,list) or len(raw)!=4 or not all(type(v) in (int,float) and np.isfinite(v) for v in raw):
            return None, "missing_or_malformed"
        w,h = processed_size
        widths = (w,h,w,h)
        if any(v < -0.03*d or v > 1.03*d for v,d in zip(raw,widths)):
            return None, "outside_clipping_tolerance"
        clipped = [min(d,max(0,v)) for v,d in zip(raw,widths)]
        x1,y1,x2,y2 = clipped
        if x2<=x1 or y2<=y1:
            return None, "degenerate_or_reversed"
        sw,sh = source_size
        corrected = [v*s/d for v,s,d in zip(clipped,(sw,sh,sw,sh),widths)]
        return corrected, "clipped_and_scaled" if clipped!=raw else "scaled"

    def model_box(raw):
        return normalize_box(raw, qwen_geometry["processed_size"], photo.size)

    def taxonomy_labels(item):
        cat, sub = item.get("category"), item.get("sub_category")
        norm = lambda value: value.strip().casefold() if isinstance(value,str) else ""
        matches = [(c,s) for c, options in taxonomy.items() for s in options if norm(s)==norm(sub)]
        preferred = [pair for pair in matches if norm(pair[0])==norm(cat)]
        match = preferred or matches
        values = item.get("colors")
        clean_colors = list(dict.fromkeys(c for v in values for c in colors if norm(v)==c)) if isinstance(values,list) else []
        if len(match)==1:
            c,s = match[0]
            return dict(category=c, sub_category=s, colors=clean_colors, status="valid" if (c,s)==(cat,sub) else "corrected")
        return dict(category=None, sub_category=None, colors=clean_colors, status="needs_classification")

    def parse_inventory(text):
        match = re.search(r"\{", text)
        if not match:
            raise ValueError("Qwen did not return a JSON object")
        obj, _ = json.JSONDecoder().raw_decode(text[match.start():])
        entries = obj.get("items")
        if not isinstance(entries,list):
            raise ValueError("Qwen did not return a valid item list")
        subject, subject_note = model_box(obj.get("subject_box"))
        kind = obj.get("image_type")
        items = []
        for item_id, item in enumerate(entries,1):
            original = item if isinstance(item,dict) else {"unparsed":item}
            description = original.get("description_en")
            raw_prompt = original.get("sam_prompt")
            prompt = (raw_prompt.strip() if isinstance(raw_prompt,str) else "") or (description.strip() if isinstance(description,str) else "")
            raw_boxes = original.get("boxes")
            if isinstance(raw_boxes,list) and len(raw_boxes)==4 and all(type(v) in (int,float) for v in raw_boxes):
                raw_boxes = [raw_boxes]
            checked = []
            for raw in raw_boxes if isinstance(raw_boxes,list) else [raw_boxes]:
                corrected, note = model_box(raw)
                checked.append(dict(original=raw, corrected=corrected, correction=note))
            items.append(dict(id=item_id, original=original, taxonomy=taxonomy_labels(original),
                              description_en=description, prompt=prompt, visible=original.get("visible"), box_checks=checked,
                              boxes=[c["corrected"] for c in checked if c["corrected"] is not None]))
        return dict(image_type=kind if kind in ("single","hanger","outfit") else "unknown",
                    original_image_type=kind, coordinate_format=COORDINATES, items=items,
                    subject_box=subject, original_subject_box=obj.get("subject_box"), subject_box_note=subject_note)

    return parse_inventory(qwen_text)

accessory_question = """
Look only at the main person in this photo. Decide whether that person is wearing, carrying or holding each object.
An object that hangs on a wall, door, hook or rack, lies on furniture, or belongs to another person does not count.
Return only this JSON object:
{"bag": {"present": true or false, "location": "short phrase"}, "sunglasses": {"present": true or false, "location": "short phrase"}}
"""

def parse_accessories(text):
    match=re.search(r"\{",text)
    if not match:
        raise ValueError("Qwen did not return JSON for the accessory question")
    try:
        answer,_=json.JSONDecoder().raw_decode(text[match.start():])
    except json.JSONDecodeError:
        # A small slip in the JSON. Only an explicit "present": true counts.
        answer={name:bool(re.search(r'"%s"\s*:\s*\{\s*"present"\s*:\s*"?(true|yes)"?\s*[,}]'%name,text,re.I)) for name in ("bag","sunglasses")}
    result={}
    for name in ("bag","sunglasses"):
        entry=answer.get(name)
        present=entry.get("present") if isinstance(entry,dict) else entry
        # Anything other than a clear yes is a no.
        result[name]=present is True or (isinstance(present,str) and present.strip().casefold() in ("true","yes"))
    return result

def missing_accessories(inventory, image_type):
    """Accessories that Qwen did not list for an outfit. Next to clothes or shoes only a clearly visible bag stays, and
    a bag that Qwen missed is not."""
    if image_type!="outfit":
        return []
    items=inventory["items"]
    text=" ".join(f'{x["prompt"]} {x["taxonomy"].get("sub_category") or ""}'.casefold() for x in items)
    has_bag=not all(map(is_accessory,items)) or any(x["taxonomy"].get("category")=="bags" for x in items) or re.search(r"\b(bag|handbag|purse|clutch|backpack|tote)\b",text)
    has_glasses=re.search(r"\b(sunglasses|glasses|eyewear)\b",text)
    return [name for name,found in (("bag",has_bag),("sunglasses",has_glasses)) if not found]

garment_types = ("top","dress","jumpsuit")
type_choices = """
top: it ends at the waist or hips. Shirts, sweaters, tank tops and bodysuits are tops, also when they are worn with separate pants or a separate skirt.
dress: one single garment that continues below the hips as a skirt.
jumpsuit: one single garment that continues below the hips into shorts or pants legs.
"""

type_question = (
    "Look only at the main person in this photo and at the garment that covers their upper body, under any open jacket or cardigan.\n"
    "First check where the lower edge of this garment is and whether a waistband or a gap separates it from anything below. Then choose the type."
    + type_choices +
    'Return only this JSON object: {"lower_edge": "short description of where the garment ends", "type": "top" or "dress" or "jumpsuit"}'
)

# Both questions as part of the list of a full look: reading the photo again for each one is slow.
list_questions = """
Also answer two questions about the main person.
sunglasses: true only when that person wears, carries or holds sunglasses. Sunglasses that lie on furniture or belong to another person do not count.
upper_garment_type: look at the garment that covers their upper body, under any open jacket or cardigan. In upper_garment_lower_edge, say where its lower edge is and whether a waistband or a gap separates it from anything below. Then choose the type.""" + type_choices

def answered_with_list(text):
    """The accessories and the type from list_questions; ({}, None) when the list came without them."""
    answer,_=json.JSONDecoder().raw_decode(text[text.index("{"):])
    accessories={"sunglasses":answer["sunglasses"] is True} if "sunglasses" in answer else {}
    return accessories,answer.get("upper_garment_type")

def parse_type(text):
    """Anything that is not one clear answer changes nothing."""
    found=re.findall(r'"type"\s*:\s*"\s*(top|dress|jumpsuit)\s*"',text,re.I)
    return found[0].casefold() if len(found)==1 else "unclear"

def needs_type_question(inventory, image_type):
    """Only an outfit with exactly one top and no dress. Bottoms do not cancel the question: Qwen may list a skirt that is really part of a dress."""
    if image_type!="outfit":
        return False
    kinds=Counter(x["taxonomy"].get("category") for x in inventory["items"])
    return kinds["tops"]==1 and not kinds["dresses"]

def read_photo(photo, worn, reader):
    """List the garments. Returns (image_type, inventory, accessories, type_answer).

    worn comes from SAM (find_person). Qwen alone calls many garments that lie flat an outfit, so it only decides
    between a single item and a hanger. reader asks the model: QwenReader on our GPU, or OllamaReader.
    """
    raw,geometry=reader.infer(photo,"outfit" if worn else "single")
    inventory=validate_qwen(photo,raw,geometry)
    image_type="outfit" if worn else "hanger" if inventory["image_type"]=="hanger" else "single"
    accessories,listed_type=answered_with_list(raw)
    type_answer=None
    if set(missing_accessories(inventory,image_type))-set(accessories):
        try:
            accessories=parse_accessories(reader.accessories(photo))
        except ValueError:
            pass  # Without a clear yes, no accessory is added.
    if needs_type_question(inventory,image_type):
        type_answer=listed_type or parse_type(reader.type(photo))
    return image_type,inventory,accessories,type_answer
