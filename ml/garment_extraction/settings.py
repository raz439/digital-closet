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

# A photo is an outfit when its main person is at least this large. Smaller: a hand, or the legs of the photographer.
person_min_score = 0.5
person_min_area = 0.06     # Share of the photo that the person covers.
person_min_height = 0.4    # Height of the person's box, as a share of the photo height.
