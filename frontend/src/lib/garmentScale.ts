// In a look, shows garments as one person would wear them: tops have the same body width
// and bottoms the same waist, and each garment's own photo gives its length. Closet cards
// do not compare sizes: every garment fills its card with the same margins.

import type { VisibleImageBounds } from './imageStorage';
import { type Category, type ClothingItem, normalizeCategory } from './wardrobe';

type SizedItem = Pick<ClothingItem, 'category'> &
  Partial<
    Pick<
      ClothingItem,
      'sub_category' | 'fit' | 'sleeve_length' | 'item_length' | 'boot_length' | 'bag_size'
    >
  >;

/** The look canvas is 3:4 and shows this many centimeters from top to bottom. */
const CANVAS_HEIGHT_CM = 240;
const CANVAS_ASPECT = 3 / 4;
// Shoes and accessories would be too small to see at their real size.
const CANVAS_ENLARGE: Record<string, number> = { shoes: 1.3, bags: 1.15, accessories: 1.5 };

/** The most of a closet card's height and width that a garment fills. */
const CARD_ASPECT = 3 / 4;
export const PHONE_CARD_ASPECT = 6 / 7;
const CARD_FILL = { height: 0.82, width: 0.76 };
const CARD_SMALL_ITEM_FILL = { height: 0.62, width: 0.62 };
// Tops are short and wide or long and narrow, so they fill the same part of the card's area.
const CARD_TOP_FILL = { height: 0.82, width: 0.84 };
const CARD_TOP_AREA = 0.5;

// One person's widths in centimeters, with the garment laid flat.
const TOP_WIDTH_CM: Record<string, number> = {
  't-shirt': 42,
  'button-up shirt': 44,
  'long sleeve top': 42,
};
const FIT_WIDTH: Record<string, number> = { slim: 0.96, loose: 1.08, flowy: 1.08, oversized: 1.16 };
// The body's part of the width with long sleeves. Sleeves that touch the body hide its edges.
const BODY_BETWEEN_SLEEVES = { min: 0.58, max: 0.72 };

// Usual lengths in centimeters. They only stop a wrong measurement from giving a
// garment an impossible length, and size photos that cannot be measured.
const TOP_LENGTH_CM: Record<string, number> = { cropped: 48, long: 70 };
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
  'tie / bow tie': 35,
  'hair accessories': 10,
  'gloves & socks': 22,
};

const normalize = (value?: string) => value?.trim().toLowerCase() ?? '';

/** The garment's width between two heights (0 is its top, 1 its bottom), as a part of its
 * photo's width. A `share` of the rows there is narrower. */
function widthBetween(
  bounds: VisibleImageBounds,
  part: 'full' | 'center',
  from: number,
  to: number,
  share: number,
) {
  const rows = bounds.rowWidths ?? [];
  const widths = rows
    .slice(Math.floor(from * rows.length), Math.ceil(to * rows.length))
    .map((row) => row[part] || row.full)
    .sort((a, b) => a - b);
  return widths[Math.floor(share * (widths.length - 1))] ?? 0;
}

/** The height in centimeters that gives the garment the right body width. */
function heightFromBody(
  bounds: VisibleImageBounds | undefined,
  bodyWidth: number,
  bodyWidthCm: number,
  usualHeight: number,
  leeway = 0.3,
): number {
  if (!bounds?.sourceWidth || !bounds.sourceHeight || !bodyWidth) return usualHeight;
  const height =
    (bodyWidthCm * bounds.height * bounds.sourceHeight) / (bodyWidth * bounds.sourceWidth);
  return Math.min(usualHeight * (1 + leeway), Math.max(usualHeight * (1 - leeway), height));
}

function isWide(bounds?: VisibleImageBounds): boolean {
  if (!bounds?.sourceWidth || !bounds.sourceHeight) return false;
  return bounds.width * bounds.sourceWidth > bounds.height * bounds.sourceHeight;
}

function heightFromLongestSide(bounds: VisibleImageBounds | undefined, longestCm: number): number {
  if (!bounds?.sourceWidth || !bounds.sourceHeight) return longestCm;
  const aspect = (bounds.width * bounds.sourceWidth) / (bounds.height * bounds.sourceHeight);
  return longestCm / Math.max(1, aspect);
}

/** How tall the garment is, in centimeters, on the person who wears the look. */
function getGarmentHeight(item: SizedItem, bounds?: VisibleImageBounds): number {
  const category = normalizeCategory(item.category);
  const type = normalize(item.sub_category);
  const length = normalize(item.item_length);
  const fit = FIT_WIDTH[normalize(item.fit)] ?? 1;
  const waist = bounds ? widthBetween(bounds, 'full', 0.02, 0.08, 0.5) : 0;
  const hasLongSleeves =
    category === 'jackets-coats' ||
    category === 'outerwear' ||
    (category === 'knitwear' && type !== 'knit vest') ||
    type === 'long sleeve top' ||
    (type === 'button-up shirt' && !normalize(item.sleeve_length).startsWith('short')) ||
    normalize(item.sleeve_length).startsWith('long');
  let body = 0;
  if (bounds?.rowWidths && hasLongSleeves) {
    body = Math.min(
      BODY_BETWEEN_SLEEVES.max * bounds.width,
      Math.max(
        BODY_BETWEEN_SLEEVES.min * bounds.width,
        widthBetween(bounds, 'center', 0.5, 0.92, 0.25),
      ),
    );
  } else if (bounds) {
    // A bodysuit's lower half is its leg openings.
    body =
      type === 'bodysuit'
        ? widthBetween(bounds, 'full', 0.35, 0.55, 0.25)
        : widthBetween(bounds, 'full', 0.5, 0.92, 0.25);
  }

  switch (category) {
    case 'tops': {
      const usual = type === 'bodysuit' ? 72 : (TOP_LENGTH_CM[length] ?? 60);
      return heightFromBody(bounds, body, (TOP_WIDTH_CM[type] ?? 38) * fit, usual);
    }
    case 'knitwear':
      return heightFromBody(bounds, body, 44 * fit, TOP_LENGTH_CM[length] ?? 62);
    case 'jackets-coats':
    case 'outerwear':
      if (type === 'coat') return heightFromBody(bounds, body, 46 * fit, 105);
      return heightFromBody(bounds, body, 46 * fit, length === 'cropped' ? 52 : 66);
    case 'dresses': {
      const usual = DRESS_LENGTH_CM[length] ?? (type === 'jumpsuit' ? 145 : 105);
      const dressWaist = bounds ? widthBetween(bounds, 'center', 0.2, 0.5, 0.15) : 0;
      return heightFromBody(bounds, dressWaist, 34 * fit, usual, 0.2);
    }
    case 'bottoms': {
      const usual = LEG_LENGTH_CM[length] ?? (type === 'skirt' ? 55 : 104);
      // Long pants stay close to one length, however wide their waist is.
      return heightFromBody(bounds, waist, 37, usual, usual > 90 ? 0.05 : 0.3);
    }
    case 'shoes': {
      const bootHeight = type === 'boots' ? (BOOT_HEIGHT_CM[item.boot_length ?? ''] ?? 20) : 0;
      return bootHeight > 25 ? bootHeight : heightFromLongestSide(bounds, 26);
    }
    case 'bags':
      return heightFromLongestSide(
        bounds,
        BAG_WIDTH_CM[item.bag_size ?? ''] ?? (type === 'clutch' ? 24 : 28),
      );
    default:
      if (type === 'tie / bow tie' && isWide(bounds)) return heightFromLongestSide(bounds, 12); // A bow tie
      return heightFromLongestSide(bounds, ACCESSORY_CM[type] ?? 20);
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

/** Where the body ends, from 0 at the garment's top to 1 at its lowest point. */
function getHem(bounds?: VisibleImageBounds): number {
  const rows = bounds?.rowWidths ?? [];
  const hem = rows.reduce((last, row, index) => (row.center > 0 ? index + 1 : last), 0);
  // Much higher up it is not a hem, but a garment that is open at the front.
  return hem > 0.7 * rows.length ? hem / rows.length : 1;
}

export interface CanvasGarment {
  /** The layout scale that shows the garment at its real size. */
  scale: number;
  /** The garment without its photo's margins, as parts of the canvas. */
  visibleWidth: number;
  visibleHeight: number;
  /** How far sleeves hang below the body's hem. */
  belowHem: number;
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
  const heightInCm = (CANVAS_ENLARGE[category] ?? 1) * getGarmentHeight(item, bounds);
  const scale = heightInCm / (CANVAS_HEIGHT_CM * boxHeight * garment.height);
  return {
    scale,
    visibleWidth: boxWidth * garment.width * scale,
    visibleHeight: boxHeight * garment.height * scale,
    belowHem: boxHeight * garment.height * scale * (1 - getHem(bounds)),
    visibleCenterOffsetX: boxWidth * garment.offsetX * scale,
    visibleCenterOffsetY: boxHeight * garment.offsetY * scale,
  };
}

/** The CSS transform that centers the garment on its closet card, with the same margins
 * as on every other card. */
export function getCardTransform(
  item: Pick<ClothingItem, 'category'>,
  bounds: VisibleImageBounds,
  cardAspect = CARD_ASPECT,
): string {
  const garment = fitInBox(bounds, cardAspect);
  const category = normalizeCategory(item.category);
  const isTop = ['tops', 'knitwear', 'jackets-coats', 'outerwear'].includes(category);
  const isSmall = ['shoes', 'bags', 'accessories'].includes(category);
  const fill = isTop ? CARD_TOP_FILL : isSmall ? CARD_SMALL_ITEM_FILL : CARD_FILL;
  const scale = Math.min(
    fill.height / garment.height,
    fill.width / garment.width,
    isTop ? Math.sqrt(CARD_TOP_AREA / (garment.height * garment.width)) : Infinity,
  );
  return `scale(${scale}) translate(${-garment.offsetX * 100}%, ${-garment.offsetY * 100}%)`;
}
