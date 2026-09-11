import { ClothingItem, normalizeCategory } from './supabase';
import type { Category } from './supabase';
import type { VisibleImageBounds } from './imageStorage';
import { getOutfitCanvasSizeForCategory } from './outfitLayout';
import type { OutfitCanvasLayout } from './outfitLayout';

export type RecommendationLayoutRole =
  | 'core-top'
  | 'core-bottom'
  | 'core-one-piece'
  | 'layer'
  | 'shoes'
  | 'bag'
  | 'accessory';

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

const tankProfile: RecommendationVisualProfile = {
  primary: 'height', target: 0.24, secondaryMax: 0.34, minScale: 0.75, maxScale: 1.5, fallbackScale: 1,
};
const shirtProfile: RecommendationVisualProfile = {
  primary: 'height', target: 0.255, secondaryMax: 0.36, minScale: 0.75, maxScale: 1.5, fallbackScale: 1.03,
};
const sweaterProfile: RecommendationVisualProfile = {
  primary: 'height', target: 0.27, secondaryMax: 0.38, minScale: 0.75, maxScale: 1.5, fallbackScale: 1.08,
};
const genericTopProfile: RecommendationVisualProfile = {
  primary: 'height', target: 0.25, secondaryMax: 0.36, minScale: 0.75, maxScale: 1.5, fallbackScale: 1.03,
};
const longBottomProfile: RecommendationVisualProfile = {
  primary: 'height', target: 0.42, secondaryMax: 0.38, minScale: 0.75, maxScale: 1.5, fallbackScale: 1.22,
};
const shortsProfile: RecommendationVisualProfile = {
  primary: 'height', target: 0.26, secondaryMax: 0.36, minScale: 0.75, maxScale: 1.5, fallbackScale: 1.05,
};
const skirtProfile: RecommendationVisualProfile = {
  primary: 'height', target: 0.33, secondaryMax: 0.38, minScale: 0.75, maxScale: 1.5, fallbackScale: 1.12,
};
const genericBottomProfile: RecommendationVisualProfile = {
  primary: 'height', target: 0.38, secondaryMax: 0.38, minScale: 0.75, maxScale: 1.5, fallbackScale: 1.16,
};
const dressProfile: RecommendationVisualProfile = {
  primary: 'height', target: 0.55, secondaryMax: 0.44, minScale: 0.75, maxScale: 1.5, fallbackScale: 1.18,
};
const jumpsuitProfile: RecommendationVisualProfile = {
  primary: 'height', target: 0.56, secondaryMax: 0.42, minScale: 0.75, maxScale: 1.5, fallbackScale: 1.2,
};
const romperProfile: RecommendationVisualProfile = {
  primary: 'height', target: 0.43, secondaryMax: 0.42, minScale: 0.75, maxScale: 1.5, fallbackScale: 1.1,
};
const genericOnePieceProfile: RecommendationVisualProfile = {
  primary: 'height', target: 0.52, secondaryMax: 0.44, minScale: 0.75, maxScale: 1.5, fallbackScale: 1.16,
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
  primary: 'height', target: 0.38, secondaryMax: 0.42, minScale: 0.75, maxScale: 1.5, fallbackScale: 1,
};

const normalizeSubtype = (value?: string) => value?.trim().toLowerCase().replace(/\s+/g, ' ') ?? '';

function subtypeProfileKey(entry: RecommendationLayoutItem): string {
  const { item, role } = entry;
  const subtype = normalizeSubtype(item.sub_category);
  if (role === 'core-top') {
    const sleeve = normalizeSubtype(item.sleeve_length);
    if (['sleeveless', 'thin straps', 'halter', 'strapless'].includes(sleeve)) return `${role}:sleeveless top`;
    if (normalizeCategory(item.category) === 'knitwear' && !EXACT_SUBTYPE_PROFILES[`${role}:${subtype}`]) return `${role}:sweater`;
  }
  return `${role}:${subtype}`;
}

export function getRecommendationVisualProfile(entry: RecommendationLayoutItem): RecommendationVisualProfile {
  return EXACT_SUBTYPE_PROFILES[subtypeProfileKey(entry)]
    ?? ROLE_PROFILES[entry.role]
    ?? CATEGORY_PROFILES[normalizeCategory(entry.item.category)]
    ?? GENERIC_PROFILE;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function getRecommendationVisualMetrics(
  entry: RecommendationLayoutItem,
  visibleBounds: RecommendationVisibleBounds
): RecommendationVisualMetrics {
  const { item } = entry;
  const profile = getRecommendationVisualProfile(entry);
  const canvasSize = getOutfitCanvasSizeForCategory(item.category);
  const wrapperWidth = canvasSize.width / 100;
  const wrapperHeight = canvasSize.height / 100;
  const bounds = visibleBounds[item.id];

  if (!bounds?.sourceWidth || !bounds.sourceHeight || bounds.width <= 0 || bounds.height <= 0) {
    return {
      scale: profile.fallbackScale,
      visibleWidth: wrapperWidth * profile.fallbackScale,
      visibleHeight: wrapperHeight * profile.fallbackScale,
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
  const scale = clamp(
    Math.min(profile.target / primarySize, profile.secondaryMax / secondarySize),
    profile.minScale,
    profile.maxScale
  );

  const visibleCenterInWrapperX = (1 - fittedWidth) / 2 + fittedWidth * (bounds.x + bounds.width / 2);
  const visibleCenterInWrapperY = (1 - fittedHeight) / 2 + fittedHeight * (bounds.y + bounds.height / 2);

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
  zIndex: number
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
  visibleBounds: RecommendationVisibleBounds = {}
): Record<string, OutfitCanvasLayout> {
  const layouts: Record<string, OutfitCanvasLayout> = {};
  const onePiece = entries.find((entry) => entry.role === 'core-one-piece');

  if (onePiece) {
    const metrics = getRecommendationVisualMetrics(onePiece, visibleBounds);
    const centerY = clamp(
      ONE_PIECE_CENTER_Y,
      CORE_MIN_Y + metrics.visibleHeight / 2,
      CORE_MAX_Y - metrics.visibleHeight / 2
    );
    layouts[onePiece.item.id] = layoutAtVisibleCenter(CORE_CENTER_X, centerY, metrics, 30);
    return layouts;
  }

  const top = entries.find((entry) => entry.role === 'core-top');
  const bottom = entries.find((entry) => entry.role === 'core-bottom');
  if (!top || !bottom) return layouts;

  const topMetrics = getRecommendationVisualMetrics(top, visibleBounds);
  const bottomMetrics = getRecommendationVisualMetrics(bottom, visibleBounds);
  let topCenterY = CORE_TOP_CENTER_Y;
  let bottomCenterY = topCenterY + topMetrics.visibleHeight / 2 + CORE_VERTICAL_GAP + bottomMetrics.visibleHeight / 2;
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

  layouts[top.item.id] = layoutAtVisibleCenter(CORE_CENTER_X, topCenterY, topMetrics, 25);
  layouts[bottom.item.id] = layoutAtVisibleCenter(CORE_CENTER_X, bottomCenterY, bottomMetrics, 30);
  return layouts;
}
