import { ClothingItem, normalizeCategory } from './wardrobe';
import type { Category } from './wardrobe';
import type { VisibleImageBounds } from './imageStorage';
import { getOutfitCanvasSizeForCategory } from './outfitLayout';
import type { OutfitCanvasLayout } from './outfitLayout';

export type RecommendationLayoutRole =
  'core-top' | 'core-bottom' | 'core-one-piece' | 'layer' | 'shoes' | 'bag' | 'accessory';

export interface RecommendationLayoutItem {
  item: ClothingItem;
  role: RecommendationLayoutRole;
}

export interface RecommendationVisualProfile {
  primary: 'width' | 'height';
  target: number;
  secondaryMax: number;
  minScale: number;
  maxScale: number;
  fallbackScale: number;
}

export interface RecommendationVisualMetrics {
  scale: number;
  visibleWidth: number;
  visibleHeight: number;
  visibleCenterOffsetX: number;
  visibleCenterOffsetY: number;
}

export type RecommendationVisibleBounds = Record<string, VisibleImageBounds>;

const CORE_CENTER_X = 0.5;
const CORE_TOP_CENTER_Y = 0.265;
const ONE_PIECE_CENTER_Y = 0.46;
const CORE_VERTICAL_GAP = 0.012;
const CORE_MIN_Y = 0.07;
const CORE_MAX_Y = 0.91;
const CANVAS_ASPECT_RATIO = 3 / 4;
const NARROW_TOP_ASPECT_TARGET = 0.72;
const MAX_NARROW_TOP_BOOST = 1.12;
const MAX_COMBINED_TOP_BOOST = 1.24;
const BOOSTED_TOP_MAX_SCALE_HEADROOM = 0.2;
const CORE_TOP_Z_INDEX = 25;
const CORE_BOTTOM_Z_INDEX = 30;
const WAISTBAND_OVERLAP_TOP_Z_INDEX = 35;
const BODYSUIT_Y_OFFSET = 0.08;
const LONG_TOP_Y_OFFSET = 0.05;

const tankProfile: RecommendationVisualProfile = {
  primary: 'height',
  target: 0.24,
  secondaryMax: 0.34,
  minScale: 0.75,
  maxScale: 1.5,
  fallbackScale: 1,
};
const shirtProfile: RecommendationVisualProfile = {
  primary: 'height',
  target: 0.255,
  secondaryMax: 0.36,
  minScale: 0.75,
  maxScale: 1.5,
  fallbackScale: 1.03,
};
const sweaterProfile: RecommendationVisualProfile = {
  primary: 'height',
  target: 0.27,
  secondaryMax: 0.38,
  minScale: 0.75,
  maxScale: 1.5,
  fallbackScale: 1.08,
};
const genericTopProfile: RecommendationVisualProfile = {
  primary: 'height',
  target: 0.25,
  secondaryMax: 0.36,
  minScale: 0.75,
  maxScale: 1.5,
  fallbackScale: 1.03,
};
const longBottomProfile: RecommendationVisualProfile = {
  primary: 'height',
  target: 0.42,
  secondaryMax: 0.38,
  minScale: 0.75,
  maxScale: 1.5,
  fallbackScale: 1.22,
};
const shortsProfile: RecommendationVisualProfile = {
  primary: 'height',
  target: 0.26,
  secondaryMax: 0.36,
  minScale: 0.75,
  maxScale: 1.5,
  fallbackScale: 1.05,
};
const skirtProfile: RecommendationVisualProfile = {
  primary: 'height',
  target: 0.33,
  secondaryMax: 0.38,
  minScale: 0.75,
  maxScale: 1.5,
  fallbackScale: 1.12,
};
const genericBottomProfile: RecommendationVisualProfile = {
  primary: 'height',
  target: 0.38,
  secondaryMax: 0.38,
  minScale: 0.75,
  maxScale: 1.5,
  fallbackScale: 1.16,
};
const dressProfile: RecommendationVisualProfile = {
  primary: 'height',
  target: 0.55,
  secondaryMax: 0.44,
  minScale: 0.75,
  maxScale: 1.5,
  fallbackScale: 1.18,
};
const jumpsuitProfile: RecommendationVisualProfile = {
  primary: 'height',
  target: 0.56,
  secondaryMax: 0.42,
  minScale: 0.75,
  maxScale: 1.5,
  fallbackScale: 1.2,
};
const romperProfile: RecommendationVisualProfile = {
  primary: 'height',
  target: 0.43,
  secondaryMax: 0.42,
  minScale: 0.75,
  maxScale: 1.5,
  fallbackScale: 1.1,
};
const genericOnePieceProfile: RecommendationVisualProfile = {
  primary: 'height',
  target: 0.52,
  secondaryMax: 0.44,
  minScale: 0.75,
  maxScale: 1.5,
  fallbackScale: 1.16,
};

const EXACT_SUBTYPE_PROFILES: Record<string, RecommendationVisualProfile> = {
  'core-top:tank top': tankProfile,
  'core-top:tank': tankProfile,
  'core-top:sleeveless top': tankProfile,
  'core-top:strapless': tankProfile,
  'core-top:bodysuit': tankProfile,
  'core-top:cami': tankProfile,
  'core-top:camisole': tankProfile,
  'core-top:shirt': shirtProfile,
  'core-top:blouse': shirtProfile,
  'core-top:button-up shirt': shirtProfile,
  'core-top:button up shirt': shirtProfile,
  'core-top:sweater': sweaterProfile,
  'core-top:sweatshirt': sweaterProfile,
  'core-top:hoodie': sweaterProfile,
  'core-top:cardigan': sweaterProfile,
  'core-top:knit vest': sweaterProfile,
  'core-bottom:jeans': longBottomProfile,
  'core-bottom:pants': longBottomProfile,
  'core-bottom:trousers': longBottomProfile,
  'core-bottom:leggings': longBottomProfile,
  'core-bottom:shorts': shortsProfile,
  'core-bottom:skirt': skirtProfile,
  'core-bottom:mini skirt': skirtProfile,
  'core-bottom:midi skirt': skirtProfile,
  'core-bottom:maxi skirt': skirtProfile,
  'core-one-piece:dress': dressProfile,
  'core-one-piece:jumpsuit': jumpsuitProfile,
  'core-one-piece:romper': romperProfile,
};

const ROLE_PROFILES: Partial<Record<RecommendationLayoutRole, RecommendationVisualProfile>> = {
  'core-top': genericTopProfile,
  'core-bottom': genericBottomProfile,
  'core-one-piece': genericOnePieceProfile,
};

const CATEGORY_PROFILES: Partial<Record<Category, RecommendationVisualProfile>> = {
  tops: genericTopProfile,
  knitwear: sweaterProfile,
  bottoms: genericBottomProfile,
  dresses: genericOnePieceProfile,
};

const GENERIC_PROFILE: RecommendationVisualProfile = {
  primary: 'height',
  target: 0.38,
  secondaryMax: 0.42,
  minScale: 0.75,
  maxScale: 1.5,
  fallbackScale: 1,
};

const normalizeSubtype = (value?: string) => value?.trim().toLowerCase().replace(/\s+/g, ' ') ?? '';

interface CoreTopSizingAdjustment {
  multiplier: number;
  allowNarrowBoost: boolean;
  minVisibleWidth?: number;
  maxVisibleHeight?: number;
}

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

function coreTopSizingAdjustment(entry: RecommendationLayoutItem): CoreTopSizingAdjustment {
  if (entry.role !== 'core-top') return { multiplier: 1, allowNarrowBoost: false };

  if (isBodysuit(entry)) {
    return {
      multiplier: 1.18,
      allowNarrowBoost: true,
      minVisibleWidth: 0.18,
      maxVisibleHeight: 0.38,
    };
  }

  if (isTrulyLongOrAsymmetricalTop(entry)) {
    return { multiplier: 1.2, allowNarrowBoost: false };
  }

  return { multiplier: 1, allowNarrowBoost: false };
}

function coreTopVisualBoost(
  entry: RecommendationLayoutItem,
  baseVisibleWidth?: number,
  baseVisibleHeight?: number,
): number {
  const adjustment = coreTopSizingAdjustment(entry);
  if (!adjustment.allowNarrowBoost || !baseVisibleWidth || !baseVisibleHeight)
    return adjustment.multiplier;
  const occupiedAspect = (baseVisibleWidth * CANVAS_ASPECT_RATIO) / baseVisibleHeight;
  const narrowBoost =
    occupiedAspect < NARROW_TOP_ASPECT_TARGET
      ? clamp(1 + (NARROW_TOP_ASPECT_TARGET - occupiedAspect) * 0.5, 1, MAX_NARROW_TOP_BOOST)
      : 1;
  return clamp(adjustment.multiplier * narrowBoost, 1, MAX_COMBINED_TOP_BOOST);
}

function subtypeProfileKey(entry: RecommendationLayoutItem): string {
  const { item, role } = entry;
  const subtype = normalizeSubtype(item.sub_category);
  if (role === 'core-top') {
    const sleeve = normalizeSubtype(item.sleeve_length);
    if (['sleeveless', 'thin straps', 'halter', 'strapless'].includes(sleeve))
      return `${role}:sleeveless top`;
    if (
      normalizeCategory(item.category) === 'knitwear' &&
      !EXACT_SUBTYPE_PROFILES[`${role}:${subtype}`]
    )
      return `${role}:sweater`;
  }
  return `${role}:${subtype}`;
}

export function getRecommendationVisualProfile(
  entry: RecommendationLayoutItem,
): RecommendationVisualProfile {
  return (
    EXACT_SUBTYPE_PROFILES[subtypeProfileKey(entry)] ??
    ROLE_PROFILES[entry.role] ??
    CATEGORY_PROFILES[normalizeCategory(entry.item.category)] ??
    GENERIC_PROFILE
  );
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function getRecommendationVisualMetrics(
  entry: RecommendationLayoutItem,
  visibleBounds: RecommendationVisibleBounds,
): RecommendationVisualMetrics {
  const { item } = entry;
  const profile = getRecommendationVisualProfile(entry);
  const canvasSize = getOutfitCanvasSizeForCategory(item.category);
  const wrapperWidth = canvasSize.width / 100;
  const wrapperHeight = canvasSize.height / 100;
  const bounds = visibleBounds[item.id];

  if (!bounds?.sourceWidth || !bounds.sourceHeight || bounds.width <= 0 || bounds.height <= 0) {
    const boost = coreTopVisualBoost(entry);
    return {
      scale: profile.fallbackScale * boost,
      visibleWidth: wrapperWidth * profile.fallbackScale * boost,
      visibleHeight: wrapperHeight * profile.fallbackScale * boost,
      visibleCenterOffsetX: 0,
      visibleCenterOffsetY: 0,
    };
  }

  const wrapperAspect = (wrapperWidth * CANVAS_ASPECT_RATIO) / wrapperHeight;
  const sourceAspect = bounds.sourceWidth / bounds.sourceHeight;
  const fittedWidth = sourceAspect >= wrapperAspect ? 1 : sourceAspect / wrapperAspect;
  const fittedHeight = sourceAspect >= wrapperAspect ? wrapperAspect / sourceAspect : 1;
  const baseVisibleWidth = wrapperWidth * fittedWidth * bounds.width;
  const baseVisibleHeight = wrapperHeight * fittedHeight * bounds.height;
  const primarySize = profile.primary === 'width' ? baseVisibleWidth : baseVisibleHeight;
  const secondarySize = profile.primary === 'width' ? baseVisibleHeight : baseVisibleWidth;
  const visualBoost = coreTopVisualBoost(entry, baseVisibleWidth, baseVisibleHeight);
  const maxScale = profile.maxScale + (visualBoost > 1 ? BOOSTED_TOP_MAX_SCALE_HEADROOM : 0);
  const topAdjustment = coreTopSizingAdjustment(entry);
  let desiredScale =
    Math.min(profile.target / primarySize, profile.secondaryMax / secondarySize) * visualBoost;
  if (entry.role === 'core-top' && topAdjustment.minVisibleWidth) {
    desiredScale = Math.max(desiredScale, topAdjustment.minVisibleWidth / baseVisibleWidth);
  }
  if (entry.role === 'core-top' && topAdjustment.maxVisibleHeight) {
    desiredScale = Math.min(desiredScale, topAdjustment.maxVisibleHeight / baseVisibleHeight);
  }
  const scale = clamp(desiredScale, profile.minScale, maxScale);

  const visibleCenterInWrapperX =
    (1 - fittedWidth) / 2 + fittedWidth * (bounds.x + bounds.width / 2);
  const visibleCenterInWrapperY =
    (1 - fittedHeight) / 2 + fittedHeight * (bounds.y + bounds.height / 2);

  return {
    scale,
    visibleWidth: baseVisibleWidth * scale,
    visibleHeight: baseVisibleHeight * scale,
    visibleCenterOffsetX: wrapperWidth * (visibleCenterInWrapperX - 0.5) * scale,
    visibleCenterOffsetY: wrapperHeight * (visibleCenterInWrapperY - 0.5) * scale,
  };
}

function layoutAtVisibleCenter(
  centerX: number,
  centerY: number,
  metrics: RecommendationVisualMetrics,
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
    const metrics = getRecommendationVisualMetrics(onePiece, visibleBounds);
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

  const topMetrics = getRecommendationVisualMetrics(top, visibleBounds);
  const bottomMetrics = getRecommendationVisualMetrics(bottom, visibleBounds);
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
