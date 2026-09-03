import { Category, ClothingItem, normalizeCategory } from './supabase';

export interface OutfitCanvasLayout {
  x: number;
  y: number;
  scale: number;
  zIndex: number;
  rotation: number;
}

export interface OutfitCanvasSize {
  width: number;
  height: number;
}

const ACCESSORY_POSITIONS = [
  { x: 0.82, y: 0.18 },
  { x: 0.17, y: 0.34 },
  { x: 0.82, y: 0.74 },
];

export function getDefaultOutfitLayout(item: ClothingItem, categoryIndex = 0): OutfitCanvasLayout {
  return getDefaultOutfitLayoutForCategory(item.category, categoryIndex);
}

export function getDefaultOutfitLayoutForCategory(
  category: Category | string,
  categoryIndex = 0
): OutfitCanvasLayout {
  const offset = Math.min(categoryIndex, 2) * 0.035;

  switch (normalizeCategory(category)) {
    case 'tops':
    case 'knitwear':
      return { x: 0.5 + offset / 2, y: 0.24 + offset, scale: 1, zIndex: 10, rotation: 0 };
    case 'bottoms':
      return { x: 0.5 - offset / 2, y: 0.61 + offset, scale: 1, zIndex: 10, rotation: 0 };
    case 'dresses':
      return { x: 0.5 + offset / 2, y: 0.46 + offset, scale: 1, zIndex: 10, rotation: 0 };
    case 'shoes':
      return { x: 0.5 + offset, y: 0.87 - offset / 2, scale: 1, zIndex: 20, rotation: 0 };
    case 'bags':
      return { x: 0.81 - offset, y: 0.58 + offset, scale: 1, zIndex: 20, rotation: 0 };
    case 'jackets-coats':
    case 'outerwear':
      return { x: 0.2 + offset, y: 0.43 + offset, scale: 1, zIndex: 0, rotation: 0 };
    case 'accessories':
      return { ...ACCESSORY_POSITIONS[categoryIndex % ACCESSORY_POSITIONS.length], scale: 0.85, zIndex: 20, rotation: 0 };
    default:
      return { x: 0.5 + offset, y: 0.46 + offset, scale: 1, zIndex: 10, rotation: 0 };
  }
}

export function getOutfitCanvasSize(item: ClothingItem): OutfitCanvasSize {
  return getOutfitCanvasSizeForCategory(item.category);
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

export function clampOutfitLayout(layout: OutfitCanvasLayout): OutfitCanvasLayout {
  return {
    x: Math.min(0.94, Math.max(0.06, layout.x)),
    y: Math.min(0.94, Math.max(0.06, layout.y)),
    scale: Math.min(1.6, Math.max(0.6, layout.scale)),
    zIndex: Math.round(layout.zIndex),
    rotation: layout.rotation,
  };
}
