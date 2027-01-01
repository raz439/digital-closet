"""Step 3: choose one mask per garment and correct it. The logic is the one of the final version notebook."""

import re
from time import perf_counter

import numpy as np
from PIL import Image

from .qwen import missing_accessories, taxonomy
from .rules import (
    CLOTHING,
    complete_garment,
    containment,
    drop_specks,
    fill_worn_holes,
    improve_labels,
    mask_iou,
    remove_repeated_garments,
    second_shoe,
    type_correction,
)
from .sam import accessory_gate, rescue_single_item
from .settings import (
    deduplicate,
    duplicate_iou,
    enable_fallback,
    final_settings,
    mode,
    roi_method,
    roi_padding,
    use_qwen_boxes,
)

def short_prompt_for(item):
    label=item["taxonomy"].get("sub_category")
    category=item["taxonomy"].get("category")
    family={"tops":"top","bottoms":"lower-body garment","dresses":"one-piece garment",
            "knitwear":"knit garment","jackets-coats":"outerwear","shoes":"footwear",
            "bags":"bag","accessories":"accessory"}
    visual_aliases={"Strapless":"top","Bodysuit":"top","Handbag / Shoulder Bag":"bag",
                    "Gloves & Socks":"","Hair Accessories":"hair accessory",
                    "Tie / Bow Tie":"tie"}
    label_options=taxonomy.get(category,[])
    noun=(visual_aliases.get(label,label.lower()) if label in label_options and label!="Other" else "")
    canonical=lambda text: " ".join(re.findall(r"[a-z0-9]+",text.casefold()))
    original=canonical(item["prompt"])
    return next((p for p in (noun,family.get(category)) if p and canonical(p)!=original),None)

def should_retry_short(record, raw):
    item=record["item"]
    return (not record["selected"] and bool(item["prompt"]) and
            not any(c["prompt"]==item["prompt"] for c in raw))

def suppress_duplicate_outerwear(final, items, threshold):
    categories={item["id"]:item["taxonomy"]["category"] for item in items}
    outerwear=sorted((entry for entry in final if categories.get(entry["item_id"])=="jackets-coats"),
                     key=lambda entry:(entry["status"]!="extracted",-entry["score"],entry["item_id"]))
    kept,dropped=[],{}
    for entry in outerwear:
        match=None
        for previous in kept:
            a,b=entry["mask"],previous["mask"]
            iou=np.count_nonzero(a & b)/np.count_nonzero(a | b)
            if iou>=threshold:
                match=(previous["item_id"],iou)
                break
        if match is None:
            kept.append(entry)
        else:
            dropped[entry["item_id"]]=match
    return [entry for entry in final if entry["item_id"] not in dropped],dropped

def apply_capture_context(inventory, documented_type, image_size):
    # Preserve raw Qwen evidence separately. Use only capture type, never manual item labels.
    result={**inventory}
    original_type=inventory["image_type"]
    if documented_type in ("single","hanger","outfit"):
        result["image_type"]=documented_type
    diagnostics=dict(qwen_type=original_type,effective_type=result["image_type"],
                     source="manifest" if documented_type in ("single","hanger","outfit") else "qwen",
                     ignored_item_ids=[])
    if result["image_type"] in ("single","hanger"):
        w,h=image_size
        def central_score(item):
            scores=[]
            for x1,y1,x2,y2 in item["boxes"]:
                area=(x2-x1)*(y2-y1)/(w*h)
                distance=np.hypot((x1+x2)/(2*w)-.5,(y1+y2)/(2*h)-.5)
                scores.append(area*(1-distance/np.sqrt(.5)))
            return max(scores,default=0)
        candidates=[x for x in inventory["items"] if x["prompt"]]
        chosen=max(candidates,key=central_score,default=None)
        result["items"]=[chosen] if chosen else []
        result["subject_box"]=None  # ROI and fallback follow the selected item.
        diagnostics["ignored_item_ids"]=[x["id"] for x in inventory["items"] if x is not chosen]
        diagnostics["central_item_scores"]={str(x["id"]):central_score(x) for x in candidates}
    return result,diagnostics

def extract_items(photo, image_type, qwen_inventory, accessories, type_answer, segmenter):
    """Returns the final garments: category, sub_category, colors, score and a full-size boolean mask."""
    inventory,_=apply_capture_context(qwen_inventory,image_type,photo.size)
    inventory["items"]=improve_labels(inventory["items"])
    # ---------- Selection of one mask per garment ----------
    def pixel_box(box):
        w,h = photo.size
        l,t,r,b = box
        return max(0,int(np.floor(l))),max(0,int(np.floor(t))),min(w,int(np.ceil(r))),min(h,int(np.ceil(b)))

    def segment(prompts, roi, stage, first_id=1):
        candidates,timings=[],{}
        prompts=list(dict.fromkeys(prompts))
        if hasattr(segmenter,"ask_together"):  # Hosted: one paid call for all the names, not one each.
            segmenter.ask_together(prompts,roi)
        for prompt in prompts:
            started=perf_counter()
            for score,mask in segmenter(prompt,roi):
                candidates.append(dict(id=first_id+len(candidates),stage=stage,prompt=prompt,score=score,mask=mask))
            timings[prompt]=perf_counter()-started
        return candidates,timings

    def matte(mask):
        return Image.fromarray(mask.astype(np.uint8) * 255)

    full_frame = (0,0,*photo.size)

    def merge_boxes(boxes):
        return (min(b[0] for b in boxes),min(b[1] for b in boxes),
                max(b[2] for b in boxes),max(b[3] for b in boxes)) if boxes else None

    def padded(box, fraction):
        l,t,r,b = box
        dx,dy = (r-l)*fraction,(b-t)*fraction
        return pixel_box((l-dx,t-dy,r+dx,b+dy))

    def person_metrics(candidate):
        mask = candidate["mask"]
        ys,xs = np.nonzero(mask)
        area = len(xs)/mask.size
        distance = np.hypot(xs.mean()/photo.width-0.5,ys.mean()/photo.height-0.5)
        centrality = max(0, 1-distance/np.sqrt(0.5))
        rank = 0.40*np.sqrt(area) + 0.35*centrality + 0.25*candidate["score"]
        return dict(id=candidate["id"], confidence=candidate["score"], area_fraction=area,
                    centrality=centrality, rank=float(rank), box=matte(mask).getbbox())

    people, person_timings = [], {}
    if inventory["image_type"] == "outfit":
        people, person_timings = segment(["person"], full_frame, "person")
    person_results = sorted(map(person_metrics,people),key=lambda p:(-p["rank"],p["id"]))
    main = person_results[0] if person_results else None
    person_uncertain = len(person_results)>1 and main["rank"]-person_results[1]["rank"]<0.05
    main_box = main["box"] if main else None
    main_mask = next((c["mask"] for c in people if main and c["id"]==main["id"]),None)
    other_masks = [c["mask"] for c in people if main and c["id"]!=main["id"]]

    def fraction_in_box(mask, box):
        if box is None:
            return 0.0
        l,t,r,b = pixel_box(box)
        return np.count_nonzero(mask[t:b,l:r])/np.count_nonzero(mask)

    def near_main_box(box, main_box, padding):
        l,t,r,b = box
        p,q,s,u = padded(main_box,padding)
        inside = max(0,min(r,s)-max(l,p))*max(0,min(b,u)-max(t,q))
        return inside/((r-l)*(b-t)) >= 0.5

    qwen_boxes = [b for item in inventory["items"] for b in item["boxes"]]
    subject = inventory["subject_box"]
    qwen_regions = ([subject] if subject else []) + qwen_boxes
    if not use_qwen_boxes:
        qwen_regions = []
    effective_method = roi_method
    if not use_qwen_boxes:
        effective_method = {"qwen":"none","hybrid":"sam_person"}.get(roi_method,roi_method)
    if effective_method == "none":
        base_roi,roi_reason = None,"disabled"
    elif effective_method == "qwen" or inventory["image_type"]!="outfit":
        base_roi,roi_reason = merge_boxes(qwen_regions),"qwen_boxes"
    elif main_box:
        relevant = [b for b in qwen_boxes if near_main_box(b,main_box,roi_padding)] if effective_method=="hybrid" and use_qwen_boxes else []
        base_roi,roi_reason = merge_boxes([main_box,*relevant]),"sam_person_with_nearby_qwen_items" if relevant else "sam_person"
    else:
        base_roi,roi_reason = merge_boxes(qwen_regions),"person_not_found_qwen_fallback"
    roi = padded(base_roi,roi_padding) if base_roi else full_frame
    if not base_roi and effective_method!="none":
        roi_reason += "_full_frame"

    def overlap_metrics(mask, box):
        if box is None:
            return None,None
        l,t,r,b = pixel_box(box)
        intersection = np.count_nonzero(mask[t:b,l:r])
        size = np.count_nonzero(mask)
        return intersection/size, intersection/(size+(r-l)*(b-t)-intersection)

    def rank_items(items, raw, subject, mode, deduplicate, duplicate_iou):
        debug, final = [], []
        occupied = set()
        for item in items:
            taxonomy = item["taxonomy"]
            shoes = taxonomy["category"]=="shoes"
            boxes = item["boxes"] if shoes else item["boxes"][:1]
            candidates = [c for c in raw if c["prompt"]==item["prompt"]]
            record = dict(item=item, sent=bool(item["prompt"]), count=len(candidates), evaluations=[], selected=[])
            members, uncertain = [], False
            for component, box in enumerate(boxes or [None],1):
                ranked = []
                for c in candidates:
                    inside,iou = overlap_metrics(c["mask"],box)
                    subject_inside,_ = overlap_metrics(c["mask"],subject)
                    score = c["score"]
                    if mode=="soft":
                        score = (0.55*score + 0.30*inside + 0.15*iou) if inside is not None else score
                        if subject_inside is not None:
                            score = 0.90*score + 0.10*subject_inside
                    reason = None
                    if mode=="hard" and inside is not None and inside < 0.5:
                        reason = "less_than_half_mask_inside_item_box"
                    elif c["id"] in occupied:
                        reason = "candidate_already_assigned"
                    elif deduplicate:
                        for previous in members:
                            a,b = c["mask"],previous["mask"]
                            if np.count_nonzero(a & b)/np.count_nonzero(a | b) >= duplicate_iou:
                                reason = "duplicate_of_selected_component_of_same_item"
                                break
                    entry = dict(component=component, mask_id=c["id"], confidence=c["score"], inside_box=inside,
                                 box_iou=iou, inside_subject=subject_inside, rank=score, reason=reason)
                    record["evaluations"].append(entry)
                    if reason is None:
                        ranked.append((score,c["id"],c,entry))
                ranked.sort(key=lambda row:(-row[0],row[1]))
                if ranked:
                    score,idx,c,entry = ranked[0]
                    if (box is None or entry["inside_box"] < 0.5 or
                        (entry["inside_subject"] is not None and entry["inside_subject"] < 0.25 and entry["inside_box"] < 0.5)
                        or (len(ranked)>1 and score-ranked[1][0]<0.05)):
                        uncertain = True
                    entry["reason"] = "selected_highest_rank"
                    for row in ranked[1:]:
                        other = row[2]["mask"]
                        chosen = c["mask"]
                        same = np.count_nonzero(other & chosen)/np.count_nonzero(other | chosen)
                        row[3]["reason"] = "duplicate_alternative_for_this_item" if deduplicate and same >= duplicate_iou else "lower_rank"
                    members.append(c)
                    occupied.add(idx)
                    record["selected"].append(idx)
                else:
                    uncertain = True
            if members:
                record["status"] = "uncertain" if uncertain else "extracted"
                record["reason"] = "weak_or_missing_localization_close_scores_or_missing_component" if uncertain else "selected_highest_rank"
                final.append(dict(item_id=item["id"], prompt=item["prompt"], score=max(c["score"] for c in members),
                                  member_ids=record["selected"], status=record["status"],
                                  mask=np.logical_or.reduce([c["mask"] for c in members])))
            else:
                record["status"] = "not_extracted"
                record["reason"] = "missing_prompt_and_description" if not item["prompt"] else (
                    "no_mask_above_confidence" if not candidates else "all_candidates_ineligible")
            debug.append(record)
        return final,debug
    items_for_sam = [{**item, "boxes":item["boxes"] if use_qwen_boxes else []} for item in inventory["items"]]
    subject_for_rank = main_box or (subject if use_qwen_boxes else None)
    raw, timings = segment([i["prompt"] for i in items_for_sam if i["prompt"]],roi,"initial")
    final, debug = rank_items(items_for_sam,raw,subject_for_rank,mode,deduplicate,duplicate_iou)

    def foreground_evidence(candidate):
        mask = candidate["mask"]
        area = np.count_nonzero(mask)
        main_fraction = np.count_nonzero(mask & main_mask)/area if main_mask is not None else 0.0
        other_fraction = max((np.count_nonzero(mask & m)/area for m in other_masks),default=0.0)
        near = fraction_in_box(mask,padded(main_box,roi_padding)) if main_box else 0.0
        return dict(main_mask_overlap=main_fraction,other_person_overlap=other_fraction,main_padded_box_overlap=near)

    def fallback_gate(candidate,item):
        if inventory["image_type"]=="outfit":
            evidence = foreground_evidence(candidate)
            if not main or person_uncertain:
                return False, "central_person_unverified", evidence
            main_fraction = evidence["main_mask_overlap"]
            other_fraction = evidence["other_person_overlap"]
            near = evidence["main_padded_box_overlap"]
            # Held accessories can be mostly outside the person mask.
            item_location = max((fraction_in_box(candidate["mask"],b) for b in item["boxes"]),default=0.0)
            evidence["item_box_overlap"] = item_location
            if other_fraction >= 0.20 and other_fraction >= main_fraction:
                return False,"overlaps_another_person",evidence
            if main_fraction >= 0.15 or (near >= 0.5 and item_location >= 0.35):
                return True,"foreground_supported",evidence
            return False,"insufficient_foreground_evidence",evidence
        boxes = item["boxes"] or ([subject] if subject and use_qwen_boxes else [])
        overlap = max((fraction_in_box(candidate["mask"],b) for b in boxes),default=0.0)
        return overlap >= 0.35,"central_item_location" if overlap>=0.35 else "central_item_unverified",{"central_item_overlap":overlap}

    for record in debug:
        record["fallback"] = dict(attempted=False,reason="already_extracted" if record["selected"] else "full_frame_already_used" if roi==full_frame else "no_prompt_or_disabled")
        record["stage"] = "initial" if record["selected"] else None

    fallback_timings = {}
    retry = [r for r in debug if not r["selected"] and r["item"]["prompt"] and roi!=full_frame and enable_fallback]
    if retry:
        more,fallback_timings = segment([r["item"]["prompt"] for r in retry],full_frame,"fallback",len(raw)+1)
        raw.extend(more)
        reserved = {idx for entry in final for idx in entry["member_ids"]}
        initial_by_id = {candidate["id"]:candidate for candidate in raw}
        for record in retry:
            item = record["item"]
            candidates, inspections = [], []
            for candidate in more:
                if candidate["prompt"]!=item["prompt"]:
                    continue
                allowed,reason,evidence = fallback_gate(candidate,item)
                if candidate["id"] in reserved:
                    allowed,reason = False,"already_assigned"
                if allowed and deduplicate:
                    mask = candidate["mask"]
                    for idx in reserved:
                        previous = initial_by_id[idx]
                        if previous["prompt"] != candidate["prompt"]:
                            continue
                        a = previous["mask"]
                        if np.count_nonzero(a & mask)/np.count_nonzero(a | mask)>=duplicate_iou:
                            allowed,reason = False,"duplicates_assigned_same_prompt"
                            break
                inspections.append(dict(mask_id=candidate["id"],confidence=candidate["score"],allowed=allowed,reason=reason,**evidence))
                if allowed:
                    candidates.append(candidate)
            recovered,details = rank_items([item],candidates,subject_for_rank,mode,deduplicate,duplicate_iou)
            record["fallback"] = dict(attempted=True, inspections=inspections, ranking=details[0]["evaluations"],
                                      reason="recovered" if recovered else details[0]["reason"])
            if recovered:
                record.update(status=details[0]["status"],selected=details[0]["selected"],reason=details[0]["reason"],stage="fallback")
                reserved.update(record["selected"])
                final.extend(recovered)
    def already_extracted(mask, region):
        """Whether SAM, looking only at this region, marked a garment that is already in final.

        A close crop can cut a garment to a slice, so only the part of it inside the region is compared.
        """
        l,t,r,b=region
        return any(mask_iou(mask[t:b,l:r],entry["mask"][t:b,l:r])>=duplicate_iou for entry in final)

    # Retry only missing boxed items. One local crop per missing item.
    targeted_timings={}
    reserved={idx for entry in final for idx in entry["member_ids"]}
    for record in debug:
        item=record["item"]
        if (record["selected"] or not enable_fallback or not item["prompt"] or not item["boxes"]
                or (inventory["image_type"]=="outfit" and (not main_box or person_uncertain))):
            continue
        region=padded(merge_boxes(item["boxes"]),0.35)
        if region==full_frame:
            continue
        recovered_raw,t=segment([item["prompt"]],region,"local_retry",len(raw)+1)
        raw.extend(recovered_raw)
        targeted_timings[str(item["id"])]=sum(t.values())
        options,inspections=[],[]
        for candidate in recovered_raw:
            allowed,reason,evidence=fallback_gate(candidate,item)
            if allowed and already_extracted(candidate["mask"],region):
                allowed,reason=False,"overlaps_already_extracted_item"
            inspections.append(dict(mask_id=candidate["id"],confidence=candidate["score"],
                                    allowed=allowed,reason=reason,**evidence))
            if allowed:
                options.append(candidate)
        recovered,details=rank_items([item],options,subject_for_rank,mode,deduplicate,duplicate_iou)
        previous=record["fallback"]
        record["fallback"]=dict(attempted=True,previous=previous,inspections=inspections,
                                ranking=details[0]["evaluations"],reason=details[0]["reason"])
        if recovered:
            record.update(status=details[0]["status"],selected=details[0]["selected"],
                          reason=details[0]["reason"],stage="local_retry")
            final.extend(recovered)
    # Keep V4 results fixed. Rescue only a zero-mask item with one short query.
    short_timings={}
    original_attempts=list(raw)
    for record in debug:
        if not enable_fallback or not should_retry_short(record,original_attempts):
            continue
        item=record["item"]
        short=short_prompt_for(item)
        if not short:
            continue
        region=padded(merge_boxes(item["boxes"]),0.35) if item["boxes"] else roi
        query_item={**item,"prompt":short}
        candidates,t=segment([short],region,"short_prompt",len(raw)+1)
        raw.extend(candidates)
        short_timings[str(item["id"])]=sum(t.values())
        allowed_candidates,inspections=[],[]
        for c in candidates:
            allowed,reason,evidence=fallback_gate(c,item)
            if allowed and deduplicate and already_extracted(c["mask"],region):
                allowed,reason=False,"overlaps_already_extracted_item"
            inspections.append(dict(mask_id=c["id"],confidence=c["score"],allowed=allowed,reason=reason,**evidence))
            if allowed:
                allowed_candidates.append(c)
        rescued,detail=rank_items([query_item],allowed_candidates,subject_for_rank,mode,deduplicate,duplicate_iou)
        record["fallback"]=dict(attempted=True,short_prompt=short,short_roi=list(region),
                               previous=record["fallback"],inspections=inspections,
                               ranking=detail[0]["evaluations"],reason=detail[0]["reason"])
        if rescued:
            record.update(status=detail[0]["status"],selected=detail[0]["selected"],
                          reason=detail[0]["reason"],stage="short_prompt")
            final.extend(rescued)
    final,dropped=suppress_duplicate_outerwear(final,inventory["items"],0.88) if deduplicate else (final,{})
    for record in debug:
        if record["item"]["id"] in dropped:
            kept_id,iou=dropped[record["item"]["id"]]
            record.update(status="duplicate_removed",reason=f"outerwear_mask_iou={iou:.3f}; kept_item={kept_id}",
                          suppressed_mask_ids=record["selected"],selected=[],stage=None)
    for record in debug:
        record["item"] = next(item for item in inventory["items"] if item["id"]==record["item"]["id"])

    # ---------- Corrections after the selection ----------
    extra=dict(rescue=None,accessories={},second_shoe={},repeated={},refined={},completion={},label_changes={})
    for item in inventory["items"]:
        if "taxonomy_before" in item:
            extra["label_changes"][str(item["id"])]=dict(before=item["taxonomy_before"],after=item["taxonomy"])
    def added_record(item, entry, stage, reason):
        return dict(item=item,sent=True,count=1,selected=entry["member_ids"],status=entry["status"],reason=reason,stage=stage,
                    evaluations=[dict(component=1,mask_id=entry["member_ids"][0],confidence=entry["score"],reason="selected_highest_rank")],
                    fallback=dict(attempted=False,reason=stage))

    # Rescue: a single or hanger photo from which nothing was extracted.
    if final_settings["rescue_single"] and not final and inventory["image_type"] in ("single","hanger"):
        started=perf_counter()
        best=rescue_single_item(segmenter,photo,full_frame,garment_listed=bool(qwen_inventory["items"]))
        extra["rescue"]=dict(attempted=True,seconds=perf_counter()-started,
                          found=None if best is None else {k:v for k,v in best.items() if k!="mask"})
        if best:
            old=inventory["items"][0] if inventory["items"] else dict(id=1,original={},box_checks=[],boxes=[],taxonomy=dict(colors=[]))
            item={**old,"prompt":best["prompt"],"description_en":best["prompt"],"qwen_prompt":old.get("prompt"),
                  "taxonomy":dict(category=best["labels"][0],sub_category=best["labels"][1],colors=[],status="rescued_needs_review")}
            inventory["items"]=[item]
            candidate=dict(id=len(raw)+1,stage="rescue",prompt=best["prompt"],score=best["score"],mask=best["mask"])
            raw.append(candidate)
            entry=dict(item_id=item["id"],prompt=item["prompt"],score=best["score"],member_ids=[candidate["id"]],status="uncertain",mask=best["mask"])
            final.append(entry)
            debug=[added_record(item,entry,"rescue","generic_name_or_rotation")]

    # Bag and sunglasses that Qwen did not list. Both models must agree before an item is added.
    suggestions,accessory_regions=[],{}
    wanted=missing_accessories(qwen_inventory,inventory["image_type"])
    if wanted and main_box and not person_uncertain:
        area_box={"bag":padded(main_box,.45),
                  "sunglasses":pixel_box((main_box[0]-.1*(main_box[2]-main_box[0]),main_box[1]-.05*(main_box[3]-main_box[1]),
                                          main_box[2]+.1*(main_box[2]-main_box[0]),main_box[1]+.35*(main_box[3]-main_box[1])))}
        for name in wanted:
            confirmed=bool(accessories.get(name))
            if not confirmed:
                extra["accessories"][name]=dict(qwen_confirms=False,candidates=[],skipped=True)
                continue
            prompt={"bag":"handbag","sunglasses":"sunglasses"}[name]
            checks=[]
            for score,mask in segmenter(prompt,area_box[name]):
                ok,why,evidence=accessory_gate(name,score,mask,main_mask,main_box,other_masks,final)
                checks.append((ok,score,mask,why,evidence))
            good=sorted((c for c in checks if c[0]),key=lambda c:-c[1]*(.5+.5*c[4]["contact"]))
            extra["accessories"][name]=dict(qwen_confirms=confirmed,candidates=[dict(c[4],decision=c[3]) for c in checks])
            if not good:
                continue
            _,score,mask,_,_=good[0]
            candidate=dict(id=len(raw)+1,stage="accessory" if confirmed else "suggestion",prompt=prompt,score=score,mask=mask)
            raw.append(candidate)
            if not confirmed:
                suggestions.append(dict(name=name,mask_id=candidate["id"],score=score))
                continue
            item=dict(id=max((x["id"] for x in inventory["items"]),default=0)+1,original={},box_checks=[],boxes=[],prompt=prompt,description_en=prompt,
                      taxonomy=dict(category="bags" if name=="bag" else "accessories",colors=[],status="added_by_accessory_check",
                                    sub_category="Handbag / Shoulder Bag" if name=="bag" else "Sunglasses"))
            inventory["items"].append(item)
            accessory_regions[item["id"]]=area_box[name]
            entry=dict(item_id=item["id"],prompt=prompt,score=score,member_ids=[candidate["id"]],status="extracted",mask=mask)
            final.append(entry)
            debug.append(added_record(item,entry,"accessory","qwen_and_sam_agree"))
    extra["suggestions"]=suggestions

    # Qwen often draws one box for a pair of shoes, so only one of them was selected.
    if final_settings["shoe_pairs"] and main_mask is not None and not person_uncertain:
        used_ids={i for e in final for i in e["member_ids"]}
        for item in [x for x in inventory["items"] if x["taxonomy"].get("category")=="shoes"]:
            entry=next((e for e in final if e["item_id"]==item["id"]),None)
            if entry is None:
                continue
            names={c["prompt"] for c in raw if c["id"] in entry["member_ids"]}
            other=second_shoe(entry,[c for c in raw if c["prompt"] in names and c["id"] not in used_ids],main_mask,
                              [e["mask"] for e in final if e is not entry]+other_masks)
            if other:
                record=next(r for r in debug if r["item"]["id"]==item["id"])
                entry["mask"]=entry["mask"] | other["mask"]
                entry["member_ids"]=[*entry["member_ids"],other["id"]]
                record["selected"]=list(entry["member_ids"])
                extra["second_shoe"][str(item["id"])]=dict(mask_id=other["id"],score=other["score"])

    # The same garment under two names, or a one-piece together with its own bottoms.
    if final_settings["general_dedup"]:
        final,repeated,one_piece=remove_repeated_garments(final,inventory["items"],final_settings["dress_containment"],duplicate_iou)
        for record in debug:
            if record["item"]["id"] in repeated:
                kept_id,why=repeated[record["item"]["id"]]
                record.update(status="duplicate_removed",reason=f"{why}; kept_item={kept_id}",
                              suppressed_mask_ids=record["selected"],selected=[],stage=None)
        extra["repeated"]={str(k):list(v) for k,v in repeated.items()}
        for item in inventory["items"]:
            if item["id"] in one_piece:
                before=item["taxonomy"]
                item["taxonomy"]={**before,"category":"dresses","sub_category":one_piece[item["id"]],"status":"covers_top_and_bottoms"}
                extra["label_changes"][str(item["id"])]=dict(before=before,after=item["taxonomy"])

    # Qwen was asked separately whether the garment ends at the waist. Only the label changes, never the mask.
    corrected=type_correction(inventory["items"],{e["item_id"] for e in final},type_answer) if inventory["image_type"]=="outfit" else None
    for item in inventory["items"]:
        if item["id"]==corrected:
            before=item["taxonomy"]
            item["taxonomy"]={**before,"category":"dresses","sub_category":type_answer.capitalize(),"status":"type_question"}
            extra["label_changes"][str(item["id"])]=dict(before=before,after=item["taxonomy"])
            item["taxonomy_before"]=before

    # Second look at close range. Accepted only when it describes the same object.
    if final_settings["refine_edges"]:
        stage_of={r["item"]["id"]:r["stage"] for r in debug}
        for entry in final:
            bounds=matte(entry["mask"]).getbbox()
            close=padded(bounds,.15)
            used={"initial":roi,"rescue":full_frame,"fallback":full_frame}.get(stage_of.get(entry["item_id"]),accessory_regions.get(entry["item_id"]))
            touches_edge=used is not None and any(abs(bounds[i]-used[i])<=3 and used[i]!=full_frame[i] for i in range(4))
            if touches_edge:
                close=padded(bounds,.6)
            size=lambda b:(b[2]-b[0])*(b[3]-b[1])
            if not touches_edge and used is not None and size(close)>=.7*size(used):
                extra["refined"][str(entry["item_id"])]="already_close"
                continue
            member_prompts={c["prompt"] for c in raw if c["id"] in entry["member_ids"]}
            turns=(extra["rescue"] or {}).get("found",{}).get("turns",0) if stage_of.get(entry["item_id"])=="rescue" else 0
            parts=[mask for prompt in member_prompts for _,mask in segmenter(prompt,close,turns)
                   if containment(mask,entry["mask"])>=(.4 if touches_edge else .7)]
            if not parts:
                extra["refined"][str(entry["item_id"])]="no_close_mask"
                continue
            closer=np.logical_or.reduce(parts)
            same=mask_iou(closer,entry["mask"])
            small=np.count_nonzero(entry["mask"])<.02*entry["mask"].size
            limit=final_settings["refine_iou_small"] if small else final_settings["refine_iou"]
            growth=np.count_nonzero(closer)/np.count_nonzero(entry["mask"])
            overlap_others=max((mask_iou(closer,e["mask"]) for e in final if e is not entry),default=0)
            accepted=same>=limit or (touches_edge and containment(entry["mask"],closer)>=.9 and growth<=2 and overlap_others<.3)
            extra["refined"][str(entry["item_id"])]=dict(iou=round(float(same),4),growth=round(float(growth),3),accepted=bool(accepted),was_cut=bool(touches_edge))
            if accepted:
                entry["mask"]=closer

    # A worn garment gets only its buttons back. A larger gap shows the clothes underneath.
    if final_settings["worn_buttons"] and main_mask is not None:
        for entry in final:
            if next(x["taxonomy"] for x in inventory["items"] if x["id"]==entry["item_id"]).get("category") in CLOTHING:
                others=[e["mask"] for e in final if e is not entry]
                entry["mask"],extra["completion"][str(entry["item_id"])]=fill_worn_holes(entry["mask"],main_mask,others)

    # Restore buttons, labels and lining of a garment that nobody is wearing.
    if final_settings["complete_garments"] and inventory["image_type"] in ("single","hanger") and final:
        hanger=None
        if inventory["image_type"]=="hanger":
            found=[m for prompt in ("clothes hanger",) for score,m in segmenter(prompt,full_frame) if score>=.4]
            # A mask that covers much of the garment is the garment, not the hanger.
            found=[m for m in found if containment(final[0]["mask"],m)<.15 and np.count_nonzero(m)<.5*np.count_nonzero(final[0]["mask"])]
            hanger=np.logical_or.reduce(found) if found else None
        extra["hanger_found"]=hanger is not None
        for entry in final:
            labels=next(x["taxonomy"] for x in inventory["items"] if x["id"]==entry["item_id"])
            entry["mask"],info=complete_garment(photo,entry["mask"],labels["category"],labels["sub_category"],hanger=hanger)
            extra["completion"][str(entry["item_id"])]=info
    for entry in final:
        entry["mask"]=drop_specks(entry["mask"])
    segmenter.regions.clear()


    by_id={x["id"]:x for x in inventory["items"]}
    return [dict(item=by_id[x["item_id"]],score=x["score"],mask=x["mask"]) for x in final if x["mask"].any()]
