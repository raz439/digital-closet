"""The rule checks of the final version notebook."""

import json
from pathlib import Path

import numpy as np
import pytest
from PIL import Image, ImageDraw

from garment_extraction.qwen import missing_accessories, taxonomy
from garment_extraction.rules import (
    complete_garment,
    fill_worn_holes,
    is_tiny_in_outfit,
    label_from_words,
    remove_repeated_garments,
    second_shoe,
    split_accessories,
    split_details,
    split_barely_visible,
    type_correction,
)


def test_rules():
    photo=Image.new("RGB",(400,400),"white")
    draw=ImageDraw.Draw(photo)
    draw.rectangle((100,100,300,300),fill="gray")
    draw.rectangle((190,100,215,280),fill="darkred")   # Lining. The last 20 rows of the gap show the wall.
    draw.rectangle((190,281,215,300),fill="white")
    draw.ellipse((240,200,250,210),fill="black")       # Button.
    mask=np.zeros((400,400),bool)
    mask[100:301,100:301]=True
    mask[100:301,190:216]=False
    mask[200:211,240:251]=False
    done,info=complete_garment(photo,mask,"jackets-coats","Blazer")
    assert done[205,245] and done[150,202] and not done[295,202] and not done[50,50],info
    same,_=complete_garment(photo,mask,"bags","Backpack")
    assert np.array_equal(same,mask)
    dress,top=np.zeros((100,100),bool),np.zeros((100,100),bool)
    dress[10:90,30:70]=True
    top[10:50,30:70]=True
    items=[dict(id=1,taxonomy=dict(category="dresses")),dict(id=2,taxonomy=dict(category="tops"))]
    entries=[dict(item_id=1,mask=dress,score=.9,status="extracted"),dict(item_id=2,mask=top,score=.95,status="extracted")]
    kept,gone,_=remove_repeated_garments(entries,items,.85,.8)
    assert [e["item_id"] for e in kept]==[1] and 2 in gone
    pants=np.zeros((100,100),bool)
    pants[55:90,30:70]=True
    pants_entry=dict(item_id=3,mask=pants,score=.97,status="extracted")
    suit=[dict(id=2,prompt="white bodysuit",taxonomy=dict(category="tops")),dict(id=3,prompt="white pants",taxonomy=dict(category="bottoms",sub_category="Pants"))]
    kept,gone,names=remove_repeated_garments([dict(entries[1],mask=dress),pants_entry],suit,.85,.8)
    assert [e["item_id"] for e in kept]==[2] and names=={2:"Jumpsuit"}   # The "top" covers the pants: one item only.
    kept,gone,names=remove_repeated_garments([entries[1],pants_entry],suit,.85,.8)
    assert len(kept)==2 and not gone and not names                       # An ordinary top and pants stay two items.
    kept,gone,_=remove_repeated_garments([*entries,pants_entry],[*items,suit[1]],.85,.8)
    assert [e["item_id"] for e in kept]==[2,3]                           # Top and pants that cover the whole dress.
    coat=np.zeros((300,300),bool)
    coat[50:250,50:250]=True
    yy,xx=np.ogrid[:300,:300]
    button=(yy-120)**2+(xx-100)**2<=36
    person=np.ones_like(coat)
    filled,_=fill_worn_holes(coat & ~button,person,[])
    assert filled[120,100]
    assert not fill_worn_holes(coat & ~button,~button,[])[0][120,100]     # Background seen through a gap.
    assert not fill_worn_holes(coat & ~button,person,[button])[0][120,100] # Another item, such as a brooch.
    left,right=np.zeros((100,100),bool),np.zeros((100,100),bool)
    left[80:90,20:35]=True
    right[82:92,60:75]=True
    pair=[dict(id=7,score=.75,mask=right),dict(id=8,score=.45,mask=left | right)]
    everyone=np.ones_like(left)
    assert second_shoe(dict(mask=left),pair,everyone,[])["id"]==7
    assert second_shoe(dict(mask=left | right),pair,everyone,[]) is None and second_shoe(dict(mask=left),pair,left,[]) is None
    assert label_from_words("brown coat with white fur trim")==("jackets-coats","Coat")
    assert label_from_words("black strapless dress")==("dresses","Dress")
    assert label_from_words("navy striped tie")==label_from_words("black bow tie")==("accessories","Tie / Bow Tie")
    assert label_from_words("tie-dye t-shirt")==("tops","T-Shirt") and label_from_words("pink hair tie") is None
    worn=[dict(id=i,taxonomy=dict(category=k)) for i,k in ((1,"tops"),(2,"bottoms"),(3,"shoes"))]
    assert type_correction(worn,{1,3},"dress")==1 and type_correction(worn,{1,2,3},"dress") is None
    assert type_correction(worn,{1,3},"top") is None and type_correction(worn,{1,3},"unclear") is None and type_correction(worn,{3},"dress") is None


def test_types_match_the_shared_taxonomy():
    shared=json.loads((Path(__file__).resolve().parents[3]/"taxonomy"/"clothing.json").read_text(encoding="utf-8"))
    assert taxonomy=={c["id"]:[t["name"] for t in c["types"]] for c in shared["categories"]}


@pytest.mark.parametrize("name, label, tiny", [
    ("crystal choker necklace", "Jewelry", True),  # These three are from real photos.
    ("silver dangling earring", "Jewelry", True),
    ("gold necklace", "Jewelry", True),
    ("silver earrings", "Other", True),
    ("leather watch", "Jewelry", True),
    ("smartwatch", "Watch", True),
    ("silver brooch", "Jewelry", True),
    ("gold chain belt", "Jewelry", False),
    ("black sunglasses", "Sunglasses", False),
    ("hair clip", "Hair Accessories", False),
    ("choker neck top", "Strapless", False),
    ("shirt with a gold necklace", "Button-Up Shirt", False),
])
def test_jewelry_and_watches(name, label, tiny):
    assert is_tiny_in_outfit(dict(prompt=name, taxonomy=dict(sub_category=label))) is tiny


def listed(name, category, visible=None):
    return dict(prompt=name,taxonomy=dict(category=category),visible=visible)


def test_accessories_are_left_out_of_an_outfit():
    vest,shoes=listed("tie-dye knit vest","knitwear"),listed("black boots","shoes")
    belt,bag,hat=listed("black belt","accessories"),listed("crossbody bag strap","bags"),listed("straw hat",None)
    glasses,tie=listed("black sunglasses","accessories"),listed("navy tie","accessories")
    scarf,earring=listed("wool scarf","accessories"),listed("silver earring","accessories")
    assert split_accessories([belt,vest,bag,shoes,hat,scarf,glasses,tie,earring],"outfit")==([vest,shoes,hat,scarf,glasses,tie],[belt,bag,earring])
    assert split_accessories([hat,bag,earring],"outfit")==([hat,bag],[earring])  # No clothes: the bag stays too.
    assert split_accessories([bag,earring],"outfit")==([bag],[earring])  # The bag is what the photo is about.
    assert split_accessories([earring],"outfit")==([earring],[]) and split_accessories([],"outfit")==([],[])
    assert split_accessories([belt,vest],"single")==([belt,vest],[])


def test_only_a_clearly_visible_bag_stays_in_an_outfit():
    vest,belt=listed("knit vest","knitwear","clear"),listed("black belt","accessories","clear")
    clear,behind=listed("brown handbag","bags","clear"),listed("black tote","bags","partly_hidden")
    unlabelled=listed("leather backpack",None,"clear")  # Its name says that it is a bag.
    assert split_accessories([vest,belt,clear,behind,unlabelled],"outfit")==([vest,clear,unlabelled],[belt,behind])


def test_details_are_left_out_of_an_outfit():
    vest,under=listed("knit vest","knitwear","clear"),listed("white shirt","tops","partly_hidden")
    toes,strap=listed("tan shoes","shoes","only_a_detail"),listed("black bag strap","bags","only_a_detail")
    assert split_details([vest,under,toes,strap],"outfit")==([vest,under],[toes,strap])
    assert split_details([toes,strap],"outfit")==([toes,strap],[])  # Nothing else is listed, so they stay.
    assert split_details([vest,strap],"single")==([vest,strap],[])


def test_a_missed_bag_matters_only_without_clothes():
    vest,hat,glasses=listed("knit vest","knitwear"),listed("straw hat","accessories"),listed("black sunglasses","accessories")
    assert missing_accessories(dict(items=[vest]),"outfit")==["sunglasses"]
    assert missing_accessories(dict(items=[vest,glasses]),"outfit")==[]
    assert missing_accessories(dict(items=[hat]),"outfit")==["bag","sunglasses"]


def seen(category, pixels):
    mask=np.zeros((100,100),bool)
    mask.flat[:pixels]=True
    return dict(item=dict(prompt=category,taxonomy=dict(category=category)),mask=mask)


def test_clothes_that_hardly_show_are_left_out_of_an_outfit():
    sweater,hem,shirt,shoes=seen("knitwear",900),seen("tops",40),seen("tops",80),seen("shoes",40)
    found=[sweater,hem,shirt,shoes]
    kept,hidden=split_barely_visible(found,"outfit",2000,.03)
    assert kept==[sweater,shirt,shoes] and hidden==[(hem,.02)]
    assert split_barely_visible(found,"single",2000,.03)==(found,[])
    assert split_barely_visible([hem],"outfit",2000,.03)==([hem],[])  # Never an empty answer because of this rule.
    assert split_barely_visible([],"outfit",2000,.03)==([],[])
