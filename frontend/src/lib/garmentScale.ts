// Shows garments at the size they really are next to each other. Photos leave
// different margins around the garment, so its place inside the photo is measured
// (VisibleImageBounds) and its real size is estimated from its type and length.

import type { VisibleImageBounds } from './imageStorage';
import { type Category, type ClothingItem, normalizeCategory } from './wardrobe';

type SizedItem = Pick<ClothingItem, 'category'> &
  Partial<Pick<ClothingItem, 'sub_category' | 'item_length' | 'boot_length' | 'bag_size'>>;

/** An estimate for an average adult size, in centimeters, laid flat. */
interface GarmentSize {
  height: number;
  width: number;
  /** 1 sizes the garment by its height alone, 0 by its width alone. */
  heightWeight: number;
}

/** The look canvas is 3:4 and shows this many centimeters from top to bottom. */
const CANVAS_HEIGHT_CM = 240;
const CANVAS_ASPECT = 3 / 4;
// Shoes and accessories would be too small to see at their real size.
const CANVAS_ENLARGE: Record<string, number> = { shoes: 1.3, bags: 1.15, accessories: 1.5 };

/** On a closet card, the longest garment of each category fills the card. */
const CARD_ASPECT = 3 / 4;
const CARD_FILL = 0.88;
const CARD_LONGEST_CM: Record<string, number> = {
  tops: 74,
  knitwear: 78,
  bottoms: 104,
  dresses: 145,
  'jackets-coats': 125,
  outerwear: 125,
};
const CARD_SMALL_ITEM_FILL = 0.7;

const LEG_LENGTH_CM: Record<string, number> = {
  short: 38,
  'knee length': 58,
  '3/4 length': 78,
  'ankle length': 96,
  'full length': 104,
  mini: 40,
  midi: 72,
  maxi: 98,
};
const DRESS_LENGTH_CM: Record<string, number> = {
  mini: 86,
  midi: 118,
  maxi: 145,
  short: 84,
  'knee length': 105,
  '3/4 length': 120,
  'ankle length': 138,
  'full length': 145,
};
const BOOT_HEIGHT_CM: Record<string, number> = {
  ankle: 20,
  'mid calf': 32,
  'knee high': 45,
  'over the knee': 62,
};
const BAG_WIDTH_CM: Record<string, number> = { small: 20, medium: 30, large: 40 };
const ACCESSORY_CM: Record<string, number> = {
  belt: 30,
  scarf: 35,
  hat: 28,
  sunglasses: 15,
  jewelry: 12,
  watch: 10,
  'hair accessories': 10,
  'gloves & socks': 22,
};

const byLength = (length: string, cropped: number, regular: number, long: number) =>
  length === 'cropped' ? cropped : length === 'long' ? long : regular;

export function getGarmentSize(item: SizedItem): GarmentSize {
  const type = item.sub_category?.trim().toLowerCase() ?? '';
  const length = item.item_length?.trim().toLowerCase() ?? '';
  switch (normalizeCategory(item.category)) {
    case 'tops':
      if (type === 'strapless')
        return { height: byLength(length, 34, 46, 58), width: 40, heightWeight: 0.6 };
      if (type === 'tank top')
        return { height: byLength(length, 44, 60, 74), width: 40, heightWeight: 0.6 };
      if (type === 'bodysuit') return { height: 72, width: 42, heightWeight: 0.7 };
      return { height: byLength(length, 44, 62, 74), width: 58, heightWeight: 0.7 };
    case 'knitwear':
      return { height: byLength(length, 46, 62, 78), width: 60, heightWeight: 0.7 };
    case 'jackets-coats':
    case 'outerwear':
      if (type === 'coat')
        return { height: byLength(length, 80, 105, 125), width: 62, heightWeight: 0.85 };
      return {
        height: type === 'blazer' ? byLength(length, 52, 72, 85) : byLength(length, 48, 64, 85),
        width: 62,
        heightWeight: 0.7,
      };
    case 'dresses':
      return {
        height: DRESS_LENGTH_CM[length] ?? (type === 'jumpsuit' ? 145 : 105),
        width: 46,
        heightWeight: 0.85,
      };
    case 'bottoms': {
      const height = LEG_LENGTH_CM[length] ?? (type === 'skirt' ? 55 : 104);
      // Long pants match each other's length, however wide the legs are.
      return { height, width: 46, heightWeight: height > 70 ? 1 : 0.5 };
    }
    case 'shoes': {
      const bootHeight = type === 'boots' ? (BOOT_HEIGHT_CM[item.boot_length ?? ''] ?? 20) : 0;
      return { height: bootHeight || 12, width: 26, heightWeight: bootHeight > 25 ? 1 : 0 };
    }
    case 'bags': {
      const width = BAG_WIDTH_CM[item.bag_size ?? ''] ?? (type === 'clutch' ? 24 : 28);
      return { height: width, width, heightWeight: 0.4 };
    }
    default: {
      const side = ACCESSORY_CM[type] ?? 20;
      return { height: side, width: side, heightWeight: 0.5 };
    }
  }
}

/** Where the garment is inside a box that shows its whole photo (object-contain), as
 * parts of the box. Before the photo is measured, the garment is taken to fill the box. */
function fitInBox(bounds: VisibleImageBounds | undefined, boxAspect: number) {
  if (!bounds?.sourceWidth || !bounds.sourceHeight) {
    return { width: 1, height: 1, offsetX: 0, offsetY: 0 };
  }
  const sourceAspect = bounds.sourceWidth / bounds.sourceHeight;
  const photoWidth = Math.min(1, sourceAspect / boxAspect);
  const photoHeight = Math.min(1, boxAspect / sourceAspect);
  return {
    width: photoWidth * bounds.width,
    height: photoHeight * bounds.height,
    // From the center of the box to the center of the garment.
    offsetX: photoWidth * (bounds.x + bounds.width / 2 - 0.5),
    offsetY: photoHeight * (bounds.y + bounds.height / 2 - 0.5),
  };
}

/** How many centimeters the box shows from top to bottom, judged by the garment in it. */
function boxHeightInCm(
  size: GarmentSize,
  garment: ReturnType<typeof fitInBox>,
  boxAspect: number,
): number {
  return (
    (size.height / garment.height) ** size.heightWeight *
    (size.width / (garment.width * boxAspect)) ** (1 - size.heightWeight)
  );
}

export interface OutfitCanvasSize {
  width: number;
  height: number;
}

export function getOutfitCanvasSizeForCategory(category: Category | string): OutfitCanvasSize {
  switch (normalizeCategory(category)) {
    case 'tops':
    case 'knitwear':
      return { width: 42, height: 35 };
    case 'bottoms':
      return { width: 41, height: 46 };
    case 'dresses':
      return { width: 55, height: 68 };
    case 'shoes':
      return { width: 38, height: 22 };
    case 'bags':
      return { width: 28, height: 29 };
    case 'jackets-coats':
    case 'outerwear':
      return { width: 40, height: 53 };
    case 'accessories':
      return { width: 21, height: 20 };
    default:
      return { width: 42, height: 46 };
  }
}

export interface CanvasGarment {
  /** The layout scale that shows the garment at its real size. */
  scale: number;
  /** The garment without its photo's margins, as parts of the canvas. */
  visibleWidth: number;
  visibleHeight: number;
  visibleCenterOffsetX: number;
  visibleCenterOffsetY: number;
}

/** The garment's size on the look canvas, in proportion to every other garment. */
export function getCanvasGarment(item: SizedItem, bounds?: VisibleImageBounds): CanvasGarment {
  const category = normalizeCategory(item.category);
  const box = getOutfitCanvasSizeForCategory(category);
  const boxWidth = box.width / 100;
  const boxHeight = box.height / 100;
  const boxAspect = (boxWidth * CANVAS_ASPECT) / boxHeight;
  const garment = fitInBox(bounds, boxAspect);
  const heightInCm = boxHeightInCm(getGarmentSize(item), garment, boxAspect);
  const scale = ((CANVAS_ENLARGE[category] ?? 1) * heightInCm) / (CANVAS_HEIGHT_CM * boxHeight);
  return {
    scale,
    visibleWidth: boxWidth * garment.width * scale,
    visibleHeight: boxHeight * garment.height * scale,
    visibleCenterOffsetX: boxWidth * garment.offsetX * scale,
    visibleCenterOffsetY: boxHeight * garment.offsetY * scale,
  };
}

/** The CSS transform that gives a closet card's photo the same scale as the other
 * cards of its category, with the garment in the middle. */
export function getCardTransform(item: SizedItem, bounds: VisibleImageBounds): string {
  const garment = fitInBox(bounds, CARD_ASPECT);
  const category = normalizeCategory(item.category);
  const size = getGarmentSize(item);
  const longest = CARD_LONGEST_CM[category];
  let scale: number;
  if (longest) {
    // Short garments are shown a little larger than they are, so they stay easy to see.
    const enlarge = (longest / size.height) ** 0.25;
    scale = Math.min(
      (CARD_FILL * enlarge * boxHeightInCm(size, garment, CARD_ASPECT)) / longest,
      CARD_FILL / garment.height,
      CARD_FILL / garment.width,
    );
  } else {
    const side = CARD_SMALL_ITEM_FILL * (category === 'bags' ? Math.sqrt(size.width / 40) : 1);
    scale = Math.min(side / garment.height, side / garment.width);
  }
  return `scale(${scale}) translate(${-garment.offsetX * 100}%, ${-garment.offsetY * 100}%)`;
}
