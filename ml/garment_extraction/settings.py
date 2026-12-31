"""Settings of the final version. Changing one changes the results."""

confidence = 0.35
deduplicate = True
duplicate_iou = 0.8
roi_padding = 0.12
roi_method = "hybrid"
mode = "soft"
use_qwen_boxes = True
enable_fallback = True
mask_threshold = 0.5

final_settings = dict(
    complete_garments=True,        # Buttons, labels and visible lining for single and hanger photos.
    general_dedup=True,            # The same garment under two names, and a one-piece together with its own bottoms.
    dress_containment=0.85,
    worn_buttons=True,             # Buttons cut out of a garment that is being worn.
    shoe_pairs=True,               # The second shoe, when SAM already found it.
    rescue_single=True,            # Generic names and four rotations when nothing was extracted.
    accessory_check=True,          # Focused Qwen question about a bag and sunglasses in outfits.
    refine_edges=True,             # A second look at close range.
    refine_iou=0.92, refine_iou_small=0.85,
)

# A photo is an outfit when its main person passes all of these. Otherwise it is a hand, or the legs of the photographer.
# Each limit is about halfway between the outfits and the other photos in the 66 original test photos.
person_min_score = 0.5
person_min_area = 0.05         # Share of the photo that the person covers.
person_min_height = 0.3        # Height of the person's box, as a share of the photo height.
person_min_centrality = 0.47   # 1 in the middle of the photo, 0 in its corner.

# In an outfit, clothes that show less than this share of the person are left out. A shirt hem under a sweater was
# 0.019, and shirts under an open jacket, which stay, were about 0.04 to 0.07 (estimated by eye).
min_visible_share = 0.03
# Clothes that show this much or less are probably covered by others, so the catalog image also needs their type. Tops
# under open jackets were 0.02 to 0.07, and small tops that show completely were 0.08 and 0.10.
mostly_hidden_share = 0.08
