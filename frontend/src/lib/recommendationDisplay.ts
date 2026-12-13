import type { LookbookCompositionPiece } from '../components/LookbookComposition';
import { getVisibleImageBounds } from './imageStorage';
import { hasWhiteColor } from './lookImageRendering';
import { createRecommendationTemplateLayouts } from './outfitLayout';
import type { OutfitCanvasLayout } from './outfitLayout';
import type { RecommendationContext, RecommendedOutfit } from './outfitRecommendations';
import { createRecommendationCoreLayouts } from './recommendationLayout';
import type { RecommendationLayoutItem } from './recommendationLayout';
import { normalizeCategory } from './wardrobe';
import type { ClothingItem } from './wardrobe';

// Helpers that turn a recommended outfit into what the screens show:
// its pieces, their layout on the canvas, and a short label.
// They live here, not in OutfitRecommendations.tsx, so that file only exports
// React components (needed for fast refresh while developing).

export const getRecommendationLayoutItems = (
  outfit: RecommendedOutfit,
): RecommendationLayoutItem[] => {
  const entries: RecommendationLayoutItem[] = [];
  if (outfit.top) entries.push({ item: outfit.top, role: 'core-top' });
  if (outfit.bottom) entries.push({ item: outfit.bottom, role: 'core-bottom' });
  if (outfit.dress) entries.push({ item: outfit.dress, role: 'core-one-piece' });
  if (outfit.shoes) entries.push({ item: outfit.shoes, role: 'shoes' });
  if (outfit.bag) entries.push({ item: outfit.bag, role: 'bag' });
  if (outfit.jacket) entries.push({ item: outfit.jacket, role: 'layer' });
  if (outfit.knitwearLayer) entries.push({ item: outfit.knitwearLayer, role: 'layer' });
  outfit.accessories.forEach((item) => entries.push({ item, role: 'accessory' }));
  return entries;
};

export const getItemsFromRecommendation = (outfit: RecommendedOutfit): ClothingItem[] =>
  getRecommendationLayoutItems(outfit).map(({ item }) => item);

export const getRecommendationPieces = async (
  outfit: RecommendedOutfit,
): Promise<LookbookCompositionPiece[]> => {
  const layoutItems = getRecommendationLayoutItems(outfit);
  const items = layoutItems.map(({ item }) => item);
  const bounds = Object.fromEntries(
    await Promise.all(
      items.map(
        async (item) =>
          [
            item.id,
            await getVisibleImageBounds(
              item.high_quality_cutout_url || item.image_url,
              item.high_quality_cutout_url ? item.image_url : '',
            ),
          ] as const,
      ),
    ),
  );
  const templateLayouts = createRecommendationTemplateLayouts(items, bounds);
  const coreLayouts = createRecommendationCoreLayouts(layoutItems, bounds);
  const layouts = { ...templateLayouts, ...coreLayouts };
  return items.map((item) => ({
    id: item.id,
    imageRef: item.high_quality_cutout_url || item.image_url,
    fallbackImageRef: item.high_quality_cutout_url ? item.image_url : undefined,
    category: normalizeCategory(item.category),
    alt: item.name,
    isWhite: hasWhiteColor(item.colors, item.color),
    layout: layouts[item.id],
  }));
};

export const layoutsFromPieces = (pieces: LookbookCompositionPiece[]) =>
  Object.fromEntries(pieces.map((piece) => [piece.id, piece.layout as OutfitCanvasLayout]));

export function getLookLabel(outfit: RecommendedOutfit, context?: RecommendationContext): string {
  const contextOccasion = context?.occasion?.trim();
  const contextSeason = context?.season && context.season !== 'all year' ? context.season : '';
  if (contextOccasion || contextSeason || context?.weatherIntent) {
    const occasionTitles: Record<string, string> = {
      university: 'University Day',
      work: 'Workday',
      'going out': 'Evening Out',
      date: 'Dinner Date',
      dinner: 'Dinner Look',
      event: 'Event Look',
      beach: 'Beach Vacation Look',
      errands: 'Casual City Day',
      casual: 'Casual Day',
    };
    const weatherPrefix =
      context?.weatherIntent === 'rainy'
        ? 'Rainy'
        : context?.weatherIntent === 'warm' || context?.weatherIntent === 'hot'
          ? 'Warm'
          : context?.weatherIntent === 'cold'
            ? 'Cold-Weather'
            : '';
    const protectedProfile = ['beach', 'university', 'work', 'date', 'dinner'].includes(
      contextOccasion || '',
    );
    if (protectedProfile && !outfit.occasionProfileSatisfied) {
      if (context?.temperatureC !== undefined && context.temperatureC >= 28)
        return 'Light Summer Look';
      if (context?.weatherIntent === 'warm' || context?.weatherIntent === 'hot')
        return 'Casual Warm Day';
      return 'Closet Edit';
    }
    const base = contextOccasion
      ? (occasionTitles[contextOccasion] ?? `${contextOccasion} Look`)
      : contextSeason
        ? `${contextSeason} Look`
        : 'Styled Look';
    const title = [weatherPrefix, base].filter(Boolean).join(' ');
    return title[0].toUpperCase() + title.slice(1);
  }
  const coreGarments = [outfit.top, outfit.bottom, outfit.dress].filter(Boolean) as ClothingItem[];
  const consensus = (values: string[]) => {
    if (!values.length) return undefined;
    const counts = values.reduce<Record<string, number>>(
      (result, value) => ({ ...result, [value]: (result[value] ?? 0) + 1 }),
      {},
    );
    const [winner, count] = Object.entries(counts).sort((left, right) => right[1] - left[1])[0];
    return coreGarments.length === 1 || count > coreGarments.length / 2 ? winner : undefined;
  };
  const style = consensus(
    coreGarments.flatMap((item) =>
      Array.isArray(item.style) ? item.style : item.style ? [item.style] : [],
    ),
  );
  const season = consensus(
    coreGarments.flatMap((item) =>
      (Array.isArray(item.season) ? item.season : item.season ? [item.season] : []).filter(
        (value) => value !== 'all year',
      ),
    ),
  );
  const label = [style, season]
    .filter(Boolean)
    .map((part) => part![0].toUpperCase() + part!.slice(1))
    .join(' · ');
  return label || 'Closet Edit';
}
