import { Category, ClothingItem, normalizeCategory } from './wardrobe';
import type { VisibleImageBounds } from './imageStorage';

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
type DefaultLookLayoutItem = Pick<ClothingItem, 'id' | 'category'> &
  Pick<Partial<ClothingItem>, 'sub_category'>;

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
  categoryIndex = 0,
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
      return {
        ...ACCESSORY_POSITIONS[categoryIndex % ACCESSORY_POSITIONS.length],
        scale: 0.85,
        zIndex: 20,
        rotation: 0,
      };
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

const itemType = (item: DefaultLookLayoutItem) => item.sub_category?.trim().toLowerCase() ?? '';
const isShortBottom = (item: DefaultLookLayoutItem) =>
  ['shorts', 'skirt', 'mini skirt', 'midi skirt', 'maxi skirt'].some((type) =>
    itemType(item).includes(type),
  );

function getSharedDefaultLayout(
  item: DefaultLookLayoutItem,
  selectedItems: DefaultLookLayoutItem[],
): OutfitCanvasLayout {
  const category = normalizeCategory(item.category);
  const sameCategoryCount = selectedItems.filter(
    (candidate) => normalizeCategory(candidate.category) === category,
  ).length;
  const hasTop = selectedItems.some(
    (candidate) => normalizeCategory(candidate.category) === 'tops',
  );
  const hasDress = selectedItems.some(
    (candidate) => normalizeCategory(candidate.category) === 'dresses',
  );
  const bottom = selectedItems.find(
    (candidate) => normalizeCategory(candidate.category) === 'bottoms',
  );
  const layerCount = selectedItems.filter(
    (candidate) =>
      ['jackets-coats', 'outerwear'].includes(normalizeCategory(candidate.category)) ||
      (normalizeCategory(candidate.category) === 'knitwear' && hasTop),
  ).length;

  if (category === 'tops') {
    if (sameCategoryCount === 0) return { x: 0.5, y: 0.28, scale: 1.2, zIndex: 10, rotation: 0 };
    return {
      x: sameCategoryCount % 2 ? 0.27 : 0.73,
      y: 0.31 + Math.min(sameCategoryCount - 1, 2) * 0.025,
      scale: 1.1,
      zIndex: 4,
      rotation: 0,
    };
  }
  if (category === 'knitwear' && !hasTop && sameCategoryCount === 0) {
    return { x: 0.5, y: 0.28, scale: 1.2, zIndex: 10, rotation: 0 };
  }
  if (category === 'bottoms') {
    const shortBottom = isShortBottom(item);
    return {
      x: 0.5,
      y: shortBottom ? 0.54 : 0.57,
      scale: shortBottom ? 1.18 : 1.26,
      zIndex: 9,
      rotation: 0,
    };
  }
  if (category === 'dresses') return { x: 0.5, y: 0.46, scale: 1.2, zIndex: 9, rotation: 0 };
  if (category === 'shoes') {
    const y = hasDress ? 0.84 : bottom && isShortBottom(bottom) ? 0.8 : 0.84;
    return {
      x: 0.5 + Math.min(sameCategoryCount, 2) * 0.025,
      y,
      scale: 0.92,
      zIndex: 20,
      rotation: 0,
    };
  }
  if (category === 'jackets-coats' || category === 'outerwear' || category === 'knitwear') {
    const sideIndex = layerCount;
    return {
      x: sideIndex % 2 ? 0.74 : 0.26,
      y: hasDress ? 0.39 : 0.33,
      scale: 1.12,
      zIndex: 3 + sideIndex,
      rotation: 0,
    };
  }
  if (category === 'bags')
    return {
      x: 0.76 - Math.min(sameCategoryCount, 2) * 0.035,
      y: hasDress ? 0.55 : 0.56,
      scale: 0.86,
      zIndex: 20,
      rotation: 0,
    };
  if (category === 'accessories') {
    const type = itemType(item);
    const subtypeLayout = type.includes('belt')
      ? { x: 0.72, y: 0.49, scale: 0.6 }
      : type.includes('necklace') || type.includes('jewellery') || type.includes('jewelry')
        ? { x: 0.73, y: 0.2, scale: 0.62 }
        : type.includes('sunglasses') || type.includes('hat')
          ? { x: 0.75, y: 0.16, scale: 0.62 }
          : type.includes('watch')
            ? { x: 0.74, y: 0.39, scale: 0.56 }
            : type.includes('scarf')
              ? { x: 0.25, y: 0.34, scale: 0.66 }
              : {
                  ...ACCESSORY_POSITIONS[sameCategoryCount % ACCESSORY_POSITIONS.length],
                  scale: 0.62,
                };
    const offsetDirection = sameCategoryCount % 2 ? -1 : 1;
    const offset = Math.floor(sameCategoryCount / 2) * 0.035 * offsetDirection;
    return {
      ...subtypeLayout,
      x: Math.min(0.82, Math.max(0.18, subtypeLayout.x + offset)),
      y: Math.min(0.76, Math.max(0.14, subtypeLayout.y + offset / 2)),
      zIndex: 20,
      rotation: 0,
    };
  }
  return { x: 0.72, y: 0.5, scale: 0.9, zIndex: 15, rotation: 0 };
}

const defaultLayerPriority = (item: DefaultLookLayoutItem, allItems: DefaultLookLayoutItem[]) => {
  const category = normalizeCategory(item.category);
  const hasTop = allItems.some((candidate) => normalizeCategory(candidate.category) === 'tops');
  if (
    category === 'jackets-coats' ||
    category === 'outerwear' ||
    (category === 'knitwear' && hasTop)
  )
    return 0;
  if (category === 'bottoms' || category === 'dresses') return 10;
  if (category === 'tops' || category === 'knitwear') return 11;
  return 20;
};

export function addItemToDefaultLookLayout(
  currentLayouts: Record<string, OutfitCanvasLayout>,
  selectedItems: DefaultLookLayoutItem[],
  item: DefaultLookLayoutItem,
): Record<string, OutfitCanvasLayout> {
  const nextItems = [...selectedItems, item];
  const nextLayouts = { ...currentLayouts, [item.id]: getSharedDefaultLayout(item, selectedItems) };
  const itemOrder = new Map(nextItems.map((candidate, index) => [candidate.id, index]));
  const orderedIds = nextItems
    .map((candidate) => candidate.id)
    .sort((left, right) => {
      const leftItem = nextItems[itemOrder.get(left)!];
      const rightItem = nextItems[itemOrder.get(right)!];
      const difference =
        defaultLayerPriority(leftItem, nextItems) - defaultLayerPriority(rightItem, nextItems);
      return difference || itemOrder.get(left)! - itemOrder.get(right)!;
    });
  return orderedIds.reduce<Record<string, OutfitCanvasLayout>>(
    (layouts, id, zIndex) => ({ ...layouts, [id]: { ...nextLayouts[id], zIndex } }),
    { ...nextLayouts },
  );
}

export function createDefaultLookLayouts(
  items: DefaultLookLayoutItem[],
): Record<string, OutfitCanvasLayout> {
  return items.reduce<Record<string, OutfitCanvasLayout>>(
    (layouts, item, index) => addItemToDefaultLookLayout(layouts, items.slice(0, index), item),
    {},
  );
}

type RecommendationSlot =
  | 'TOP_MAIN'
  | 'BOTTOM_LONG'
  | 'BOTTOM_SHORT'
  | 'DRESS_MAIN'
  | 'SHOES_MAIN'
  | 'LAYER_LEFT'
  | 'LAYER_RIGHT'
  | 'BAG_RIGHT'
  | 'BAG_LEFT'
  | 'ACCESSORY_TOP_LEFT'
  | 'ACCESSORY_TOP_RIGHT'
  | 'ACCESSORY_SIDE_LEFT'
  | 'ACCESSORY_SIDE_RIGHT'
  | 'BELT_WAIST';
type RecommendationTemplate = 'TOP_BOTTOM' | 'TOP_BOTTOM_LAYER' | 'DRESS';

const RECOMMENDATION_SLOTS: Record<RecommendationSlot, OutfitCanvasLayout> = {
  TOP_MAIN: { x: 0.5, y: 0.27, scale: 1, zIndex: 25, rotation: 0 },
  BOTTOM_LONG: { x: 0.5, y: 0.59, scale: 1, zIndex: 30, rotation: 0 },
  BOTTOM_SHORT: { x: 0.5, y: 0.56, scale: 1, zIndex: 30, rotation: 0 },
  DRESS_MAIN: { x: 0.48, y: 0.46, scale: 1, zIndex: 30, rotation: 0 },
  SHOES_MAIN: { x: 0.37, y: 0.85, scale: 1, zIndex: 40, rotation: 0 },
  LAYER_LEFT: { x: 0.26, y: 0.3, scale: 1, zIndex: 10, rotation: 0 },
  LAYER_RIGHT: { x: 0.76, y: 0.3, scale: 1, zIndex: 11, rotation: 0 },
  BAG_RIGHT: { x: 0.77, y: 0.55, scale: 1, zIndex: 41, rotation: 0 },
  BAG_LEFT: { x: 0.23, y: 0.55, scale: 1, zIndex: 41, rotation: 0 },
  ACCESSORY_TOP_LEFT: { x: 0.76, y: 0.2, scale: 1, zIndex: 50, rotation: 0 },
  ACCESSORY_TOP_RIGHT: { x: 0.88, y: 0.2, scale: 1, zIndex: 51, rotation: 0 },
  ACCESSORY_SIDE_LEFT: { x: 0.8, y: 0.32, scale: 1, zIndex: 52, rotation: 0 },
  ACCESSORY_SIDE_RIGHT: { x: 0.9, y: 0.34, scale: 1, zIndex: 53, rotation: 0 },
  BELT_WAIST: { x: 0.72, y: 0.47, scale: 1, zIndex: 54, rotation: 0 },
};

const RECOMMENDATION_TEMPLATE_SLOTS: Record<
  RecommendationTemplate,
  Partial<Record<RecommendationSlot, OutfitCanvasLayout>>
> = {
  TOP_BOTTOM: {},
  TOP_BOTTOM_LAYER: {
    TOP_MAIN: { x: 0.52, y: 0.27, scale: 1, zIndex: 25, rotation: 0 },
    BOTTOM_LONG: { x: 0.52, y: 0.59, scale: 1, zIndex: 30, rotation: 0 },
    BOTTOM_SHORT: { x: 0.52, y: 0.56, scale: 1, zIndex: 30, rotation: 0 },
    SHOES_MAIN: { x: 0.36, y: 0.86, scale: 1, zIndex: 40, rotation: 0 },
  },
  DRESS: {
    DRESS_MAIN: { x: 0.48, y: 0.46, scale: 1, zIndex: 30, rotation: 0 },
    SHOES_MAIN: { x: 0.34, y: 0.86, scale: 1, zIndex: 40, rotation: 0 },
    LAYER_LEFT: { x: 0.25, y: 0.29, scale: 1, zIndex: 10, rotation: 0 },
    LAYER_RIGHT: { x: 0.75, y: 0.29, scale: 1, zIndex: 11, rotation: 0 },
    BAG_RIGHT: { x: 0.78, y: 0.56, scale: 1, zIndex: 41, rotation: 0 },
  },
};

interface RecommendationVisualTarget {
  primary: 'width' | 'height';
  target: number;
  secondaryMax: number;
  minScale: number;
  maxScale: number;
  fallbackScale: number;
}

const RECOMMENDATION_VISUAL_TARGETS: Record<RecommendationSlot, RecommendationVisualTarget> = {
  TOP_MAIN: {
    primary: 'height',
    target: 0.27,
    secondaryMax: 0.37,
    minScale: 0.78,
    maxScale: 1.55,
    fallbackScale: 1.05,
  },
  BOTTOM_LONG: {
    primary: 'height',
    target: 0.43,
    secondaryMax: 0.38,
    minScale: 0.75,
    maxScale: 1.5,
    fallbackScale: 1.26,
  },
  BOTTOM_SHORT: {
    primary: 'height',
    target: 0.3,
    secondaryMax: 0.38,
    minScale: 0.75,
    maxScale: 1.5,
    fallbackScale: 1.1,
  },
  DRESS_MAIN: {
    primary: 'height',
    target: 0.56,
    secondaryMax: 0.48,
    minScale: 0.75,
    maxScale: 1.5,
    fallbackScale: 1.22,
  },
  SHOES_MAIN: {
    primary: 'width',
    target: 0.28,
    secondaryMax: 0.16,
    minScale: 0.7,
    maxScale: 1.45,
    fallbackScale: 0.92,
  },
  LAYER_LEFT: {
    primary: 'height',
    target: 0.41,
    secondaryMax: 0.42,
    minScale: 0.75,
    maxScale: 1.5,
    fallbackScale: 1.2,
  },
  LAYER_RIGHT: {
    primary: 'height',
    target: 0.41,
    secondaryMax: 0.42,
    minScale: 0.75,
    maxScale: 1.5,
    fallbackScale: 1.2,
  },
  BAG_RIGHT: {
    primary: 'width',
    target: 0.2,
    secondaryMax: 0.22,
    minScale: 0.7,
    maxScale: 1.45,
    fallbackScale: 0.84,
  },
  BAG_LEFT: {
    primary: 'width',
    target: 0.2,
    secondaryMax: 0.22,
    minScale: 0.7,
    maxScale: 1.45,
    fallbackScale: 0.84,
  },
  ACCESSORY_TOP_LEFT: {
    primary: 'width',
    target: 0.135,
    secondaryMax: 0.15,
    minScale: 0.65,
    maxScale: 1.35,
    fallbackScale: 0.68,
  },
  ACCESSORY_TOP_RIGHT: {
    primary: 'width',
    target: 0.135,
    secondaryMax: 0.15,
    minScale: 0.65,
    maxScale: 1.35,
    fallbackScale: 0.68,
  },
  ACCESSORY_SIDE_LEFT: {
    primary: 'width',
    target: 0.135,
    secondaryMax: 0.15,
    minScale: 0.65,
    maxScale: 1.35,
    fallbackScale: 0.68,
  },
  ACCESSORY_SIDE_RIGHT: {
    primary: 'width',
    target: 0.135,
    secondaryMax: 0.15,
    minScale: 0.65,
    maxScale: 1.35,
    fallbackScale: 0.68,
  },
  BELT_WAIST: {
    primary: 'width',
    target: 0.24,
    secondaryMax: 0.11,
    minScale: 0.65,
    maxScale: 1.35,
    fallbackScale: 0.66,
  },
};

export type RecommendationVisibleBounds = Record<string, VisibleImageBounds>;

function recommendationScale(
  item: ClothingItem,
  slot: RecommendationSlot,
  visibleBounds: RecommendationVisibleBounds,
): number {
  const bounds = visibleBounds[item.id];
  const target = RECOMMENDATION_VISUAL_TARGETS[slot];
  if (!bounds?.sourceWidth || !bounds.sourceHeight || bounds.width <= 0 || bounds.height <= 0)
    return target.fallbackScale;

  const canvasSize = getOutfitCanvasSizeForCategory(item.category);
  const wrapperAspect = canvasSize.width / ((canvasSize.height * 4) / 3);
  const sourceAspect = bounds.sourceWidth / bounds.sourceHeight;
  const fittedWidth = sourceAspect >= wrapperAspect ? 1 : sourceAspect / wrapperAspect;
  const fittedHeight = sourceAspect >= wrapperAspect ? wrapperAspect / sourceAspect : 1;
  const visibleWidth = (canvasSize.width / 100) * fittedWidth * bounds.width;
  const visibleHeight = (canvasSize.height / 100) * fittedHeight * bounds.height;
  const primarySize = target.primary === 'width' ? visibleWidth : visibleHeight;
  const secondarySize = target.primary === 'width' ? visibleHeight : visibleWidth;
  const primaryScale = target.target / primarySize;
  const secondaryScale = target.secondaryMax / secondarySize;
  return Math.max(target.minScale, Math.min(target.maxScale, primaryScale, secondaryScale));
}

/** Fixed slots used only for transient AI recommendation previews. */
export function createRecommendationTemplateLayouts(
  items: ClothingItem[],
  visibleBounds: RecommendationVisibleBounds = {},
): Record<string, OutfitCanvasLayout> {
  const layouts: Record<string, OutfitCanvasLayout> = {};
  const byCategory = (category: Category) =>
    items.filter((item) => normalizeCategory(item.category) === category);
  const tops = byCategory('tops');
  const knitwear = byCategory('knitwear');
  const jackets = items.filter((item) =>
    ['jackets-coats', 'outerwear'].includes(normalizeCategory(item.category)),
  );
  const bottoms = byCategory('bottoms');
  const dresses = byCategory('dresses');
  const shoes = byCategory('shoes');
  const bags = byCategory('bags');
  const accessories = byCategory('accessories');
  const mainTop = tops[0] ?? (dresses.length === 0 ? knitwear[0] : undefined);
  const layers = [
    ...tops.slice(1),
    ...(tops.length || dresses.length ? knitwear : knitwear.slice(1)),
    ...jackets,
  ];
  const template: RecommendationTemplate =
    dresses.length > 0
      ? 'DRESS'
      : mainTop && bottoms.length > 0 && layers.length > 0
        ? 'TOP_BOTTOM_LAYER'
        : 'TOP_BOTTOM';
  const assign = (item: ClothingItem | undefined, slot: RecommendationSlot, positionOffset = 0) => {
    if (!item) return;
    const base = RECOMMENDATION_TEMPLATE_SLOTS[template][slot] ?? RECOMMENDATION_SLOTS[slot];
    layouts[item.id] = {
      ...base,
      x: base.x + positionOffset,
      y: base.y + Math.abs(positionOffset) / 2,
      scale: recommendationScale(item, slot, visibleBounds),
      rotation: 0,
    };
  };

  assign(mainTop, 'TOP_MAIN');
  assign(bottoms[0], bottoms[0] && isShortBottom(bottoms[0]) ? 'BOTTOM_SHORT' : 'BOTTOM_LONG');
  assign(dresses[0], 'DRESS_MAIN');
  assign(shoes[0], 'SHOES_MAIN');

  layers.forEach((item, index) => {
    const slot = index % 2 ? 'LAYER_RIGHT' : 'LAYER_LEFT';
    const tier = Math.floor(index / 2);
    assign(item, slot, (slot === 'LAYER_LEFT' ? 1 : -1) * tier * 0.035);
  });
  bags.forEach((item, index) =>
    assign(
      item,
      index % 2 ? 'BAG_LEFT' : 'BAG_RIGHT',
      (index > 1 ? Math.floor(index / 2) * 0.035 : 0) * (index % 2 ? 1 : -1),
    ),
  );

  const claimed = new Set<RecommendationSlot>();
  const claimAccessorySlot = (item: ClothingItem): RecommendationSlot => {
    const type = itemType(item);
    const preferred: RecommendationSlot[] = type.includes('belt')
      ? ['BELT_WAIST', 'ACCESSORY_SIDE_RIGHT', 'ACCESSORY_SIDE_LEFT']
      : type.includes('watch')
        ? ['ACCESSORY_SIDE_RIGHT', 'ACCESSORY_SIDE_LEFT', 'ACCESSORY_TOP_RIGHT']
        : type.includes('sunglasses') || type.includes('hat')
          ? ['ACCESSORY_TOP_LEFT', 'ACCESSORY_TOP_RIGHT', 'ACCESSORY_SIDE_LEFT']
          : type.includes('scarf')
            ? ['ACCESSORY_SIDE_LEFT', 'ACCESSORY_TOP_LEFT', 'ACCESSORY_SIDE_RIGHT']
            : [
                'ACCESSORY_TOP_LEFT',
                'ACCESSORY_TOP_RIGHT',
                'ACCESSORY_SIDE_LEFT',
                'ACCESSORY_SIDE_RIGHT',
              ];
    return (
      preferred.find((slot) => !claimed.has(slot)) ??
      (
        [
          'ACCESSORY_TOP_LEFT',
          'ACCESSORY_TOP_RIGHT',
          'ACCESSORY_SIDE_LEFT',
          'ACCESSORY_SIDE_RIGHT',
        ] as RecommendationSlot[]
      ).find((slot) => !claimed.has(slot)) ??
      'ACCESSORY_SIDE_RIGHT'
    );
  };
  accessories.forEach((item, index) => {
    const slot = claimAccessorySlot(item);
    const repeated = claimed.has(slot);
    claimed.add(slot);
    assign(item, slot, repeated ? (Math.floor(index / 4) + 1) * -0.035 : 0);
    if (repeated) layouts[item.id].zIndex += index;
  });

  const assigned = new Set(Object.keys(layouts));
  items
    .filter((item) => !assigned.has(item.id))
    .forEach((item, index) => {
      const fallback = getDefaultOutfitLayoutForCategory(item.category, index);
      const category = normalizeCategory(item.category);
      const fallbackSlot: RecommendationSlot =
        category === 'bottoms'
          ? isShortBottom(item)
            ? 'BOTTOM_SHORT'
            : 'BOTTOM_LONG'
          : category === 'dresses'
            ? 'DRESS_MAIN'
            : category === 'shoes'
              ? 'SHOES_MAIN'
              : category === 'bags'
                ? 'BAG_RIGHT'
                : category === 'accessories'
                  ? 'ACCESSORY_SIDE_RIGHT'
                  : category === 'jackets-coats' || category === 'outerwear'
                    ? 'LAYER_LEFT'
                    : 'TOP_MAIN';
      layouts[item.id] = {
        ...fallback,
        scale: recommendationScale(item, fallbackSlot, visibleBounds),
        rotation: 0,
        zIndex: 60 + index,
      };
    });
  return layouts;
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
