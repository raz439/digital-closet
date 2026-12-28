import { ClothingItem, normalizeCategory } from './wardrobe';
import type { VisibleImageBounds } from './imageStorage';
import { type CanvasGarment, getCanvasGarment } from './garmentScale';
import type { OutfitCanvasLayout } from './outfitLayout';

export type RecommendationLayoutRole =
  'core-top' | 'core-bottom' | 'core-one-piece' | 'layer' | 'shoes' | 'bag' | 'accessory';

export interface RecommendationLayoutItem {
  item: ClothingItem;
  role: RecommendationLayoutRole;
}

export type RecommendationVisibleBounds = Record<string, VisibleImageBounds>;

const CORE_CENTER_X = 0.5;
const CORE_TOP_CENTER_Y = 0.265;
const ONE_PIECE_CENTER_Y = 0.46;
const CORE_VERTICAL_GAP = 0.012;
const CORE_MIN_Y = 0.07;
const CORE_MAX_Y = 0.91;
const CORE_TOP_Z_INDEX = 25;
const CORE_BOTTOM_Z_INDEX = 30;
const WAISTBAND_OVERLAP_TOP_Z_INDEX = 35;
const BODYSUIT_Y_OFFSET = 0.08;
const LONG_TOP_Y_OFFSET = 0.05;

const normalizeSubtype = (value?: string) => value?.trim().toLowerCase().replace(/\s+/g, ' ') ?? '';

interface CoreTopPlacementAdjustment {
  yOffset: number;
  zIndex: number;
}

function isBodysuit(entry: RecommendationLayoutItem): boolean {
  return entry.role === 'core-top' && normalizeSubtype(entry.item.sub_category) === 'bodysuit';
}

function isTrulyLongOrAsymmetricalTop(entry: RecommendationLayoutItem): boolean {
  if (entry.role !== 'core-top' || isBodysuit(entry)) return false;
  const subtype = normalizeSubtype(entry.item.sub_category);
  const category = normalizeCategory(entry.item.category);
  const isOuterLayer =
    category === 'jackets-coats' ||
    ['cardigan', 'jacket', 'blazer', 'coat', 'trench coat'].some((type) => subtype.includes(type));
  if (isOuterLayer) return false;
  if (normalizeSubtype(entry.item.item_length) === 'long') return true;

  const silhouetteMetadata = [entry.item.sub_category, entry.item.name, entry.item.notes]
    .map(normalizeSubtype)
    .join(' ');
  return ['asymmetrical', 'asymmetric', 'asymmetry'].some((marker) =>
    silhouetteMetadata.includes(marker),
  );
}

function coreTopPlacementAdjustment(entry: RecommendationLayoutItem): CoreTopPlacementAdjustment {
  if (entry.role !== 'core-top') return { yOffset: 0, zIndex: CORE_TOP_Z_INDEX };

  // Bodysuits sit behind the bottom so their lower section reads as tucked in.
  if (isBodysuit(entry)) {
    return { yOffset: BODYSUIT_Y_OFFSET, zIndex: CORE_TOP_Z_INDEX };
  }

  if (isTrulyLongOrAsymmetricalTop(entry)) {
    return { yOffset: LONG_TOP_Y_OFFSET, zIndex: WAISTBAND_OVERLAP_TOP_Z_INDEX };
  }

  return { yOffset: 0, zIndex: CORE_TOP_Z_INDEX };
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function layoutAtVisibleCenter(
  centerX: number,
  centerY: number,
  metrics: CanvasGarment,
  zIndex: number,
): OutfitCanvasLayout {
  return {
    x: centerX - metrics.visibleCenterOffsetX,
    y: centerY - metrics.visibleCenterOffsetY,
    scale: metrics.scale,
    zIndex,
    rotation: 0,
  };
}

/** Experimental AI-only core placement. Secondary items deliberately receive no layout here. */
export function createRecommendationCoreLayouts(
  entries: RecommendationLayoutItem[],
  visibleBounds: RecommendationVisibleBounds = {},
): Record<string, OutfitCanvasLayout> {
  const layouts: Record<string, OutfitCanvasLayout> = {};
  const onePiece = entries.find((entry) => entry.role === 'core-one-piece');

  if (onePiece) {
    const metrics = getCanvasGarment(onePiece.item, visibleBounds[onePiece.item.id]);
    const centerY = clamp(
      ONE_PIECE_CENTER_Y,
      CORE_MIN_Y + metrics.visibleHeight / 2,
      CORE_MAX_Y - metrics.visibleHeight / 2,
    );
    layouts[onePiece.item.id] = layoutAtVisibleCenter(CORE_CENTER_X, centerY, metrics, 30);
    return layouts;
  }

  const top = entries.find((entry) => entry.role === 'core-top');
  const bottom = entries.find((entry) => entry.role === 'core-bottom');
  if (!top || !bottom) return layouts;

  const topMetrics = getCanvasGarment(top.item, visibleBounds[top.item.id]);
  const bottomMetrics = getCanvasGarment(bottom.item, visibleBounds[bottom.item.id]);
  const topPlacement = coreTopPlacementAdjustment(top);
  let topCenterY = CORE_TOP_CENTER_Y;
  let bottomCenterY =
    topCenterY + topMetrics.visibleHeight / 2 + CORE_VERTICAL_GAP + bottomMetrics.visibleHeight / 2;
  const coreTop = topCenterY - topMetrics.visibleHeight / 2;

  if (coreTop < CORE_MIN_Y) {
    const shift = CORE_MIN_Y - coreTop;
    topCenterY += shift;
    bottomCenterY += shift;
  }
  const adjustedCoreBottom = bottomCenterY + bottomMetrics.visibleHeight / 2;
  if (adjustedCoreBottom > CORE_MAX_Y) {
    const shift = adjustedCoreBottom - CORE_MAX_Y;
    topCenterY -= shift;
    bottomCenterY -= shift;
  }

  const placedTopCenterY = clamp(
    topCenterY + topPlacement.yOffset,
    CORE_MIN_Y + topMetrics.visibleHeight / 2,
    CORE_MAX_Y - topMetrics.visibleHeight / 2,
  );
  layouts[top.item.id] = layoutAtVisibleCenter(
    CORE_CENTER_X,
    placedTopCenterY,
    topMetrics,
    topPlacement.zIndex,
  );
  layouts[bottom.item.id] = layoutAtVisibleCenter(
    CORE_CENTER_X,
    bottomCenterY,
    bottomMetrics,
    CORE_BOTTOM_Z_INDEX,
  );
  return layouts;
}
