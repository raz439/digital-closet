import { ClothingItem, normalizeCategory } from './supabase';
import { generateOutfits } from './outfitRecommendations';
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
    if (anchorCategory === 'dresses') return !['tops', 'knitwear', 'bottoms', 'dresses'].includes(category);
    return category !== anchorCategory;
  });
}

function lockOptionalAnchor(outfit: RecommendedOutfit, anchor: ClothingItem): RecommendedOutfit {
  const category = normalizeCategory(anchor.category);
  if (category === 'bags') return { ...outfit, bag: anchor };
  if (category === 'jackets-coats') return { ...outfit, jacket: anchor };
  if (category === 'accessories') {
    return {
      ...outfit,
      accessories: [anchor, ...outfit.accessories.filter((item) => item.id !== anchor.id)].slice(0, 2),
    };
  }
  return outfit;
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
  context: RecommendationContext = {}
): RecommendedOutfit[] {
  const availableAnchor = items.find((item) => item.id === anchor.id);
  if (!availableAnchor) return [];

  const pool = constrainClosetToAnchor(items, availableAnchor);
  const generated = generateOutfits(pool, Math.max(limit * 4, 12), {
    ...context,
    mandatoryItemId: availableAnchor.id,
  });
  const unique = new Set<string>();

  return generated
    .map((outfit) => lockOptionalAnchor(outfit, availableAnchor))
    .filter((outfit) => recommendationItems(outfit).some((item) => item.id === availableAnchor.id))
    .filter((outfit) => {
      const key = recommendationItems(outfit).map((item) => item.id).sort().join('|');
      if (unique.has(key)) return false;
      unique.add(key);
      return true;
    })
    .slice(0, limit);
}
