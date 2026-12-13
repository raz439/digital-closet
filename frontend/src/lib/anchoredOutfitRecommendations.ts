import { ClothingItem, normalizeCategory } from './wardrobe';
import { canAddAccessory, generateOutfits } from './outfitRecommendations';
import type { RecommendedOutfit, RecommendationContext } from './outfitRecommendations';

function recommendationItems(outfit: RecommendedOutfit): ClothingItem[] {
  return [
    outfit.top,
    outfit.bottom,
    outfit.dress,
    outfit.shoes,
    outfit.bag,
    outfit.jacket,
    outfit.knitwearLayer,
    ...outfit.accessories,
  ].filter((item): item is ClothingItem => Boolean(item));
}

function constrainClosetToAnchor(items: ClothingItem[], anchor: ClothingItem): ClothingItem[] {
  const anchorCategory = normalizeCategory(anchor.category);

  return items.filter((item) => {
    if (item.id === anchor.id) return true;
    const category = normalizeCategory(item.category);

    if (['tops', 'knitwear'].includes(anchorCategory)) {
      return !['tops', 'knitwear', 'dresses'].includes(category);
    }
    if (anchorCategory === 'bottoms') return category !== 'bottoms' && category !== 'dresses';
    if (anchorCategory === 'dresses')
      return !['tops', 'knitwear', 'bottoms', 'dresses'].includes(category);
    return category !== anchorCategory;
  });
}

function lockOptionalAnchor(outfit: RecommendedOutfit, anchor: ClothingItem): RecommendedOutfit {
  const category = normalizeCategory(anchor.category);
  if (category === 'bags') return { ...outfit, bag: anchor };
  if (category === 'jackets-coats') return { ...outfit, jacket: anchor };
  if (category === 'accessories') {
    const companions = outfit.accessories.filter((item) => item.id !== anchor.id);
    return {
      ...outfit,
      accessories: [anchor, ...companions.filter((item) => canAddAccessory([anchor], item))].slice(
        0,
        2,
      ),
    };
  }
  return outfit;
}

export function anchoredOutfitCombinationKey(outfit: RecommendedOutfit): string {
  return recommendationItems(outfit)
    .map((item) => item.id)
    .sort()
    .join('|');
}

/**
 * Workflow-only wrapper around the existing recommendation engine. Core-item
 * categories constrain their existing slot; optional categories are locked
 * into the engine-selected companion look after generation.
 */
export function generateAnchoredOutfits(
  items: ClothingItem[],
  anchor: ClothingItem,
  limit = 4,
  context: RecommendationContext = {},
  excludedCombinationKeys: ReadonlySet<string> = new Set(),
): RecommendedOutfit[] {
  const availableAnchor = items.find((item) => item.id === anchor.id);
  if (!availableAnchor) return [];

  const pool = constrainClosetToAnchor(items, availableAnchor);
  const generated = generateOutfits(pool, Math.max(limit * 8, 24), {
    ...context,
    mandatoryItemId: availableAnchor.id,
  });
  const unique = new Set<string>();

  const candidates = generated
    .map((outfit) => lockOptionalAnchor(outfit, availableAnchor))
    .filter((outfit) => recommendationItems(outfit).some((item) => item.id === availableAnchor.id))
    .filter((outfit) => {
      const key = anchoredOutfitCombinationKey(outfit);
      if (unique.has(key)) return false;
      unique.add(key);
      return true;
    });
  const fresh = candidates.filter(
    (outfit) => !excludedCombinationKeys.has(anchoredOutfitCombinationKey(outfit)),
  );
  const repeats = candidates.filter((outfit) =>
    excludedCombinationKeys.has(anchoredOutfitCombinationKey(outfit)),
  );
  return [...fresh, ...repeats].slice(0, limit);
}
