import { ClothingItem, Style, Season, normalizeCategory } from './supabase';

export interface Outfit {
  top?: ClothingItem;
  bottom?: ClothingItem;
  dress?: ClothingItem;
  shoes: ClothingItem;
  bag?: ClothingItem;
  jacket?: ClothingItem;
  score: number;
  reasons: string[];
}

interface ColorCompatibility {
  [key: string]: string[];
}

const COLOR_HARMONY: ColorCompatibility = {
  white: ['white', 'black', 'cream', 'beige', 'brown', 'blue', 'green', 'pink', 'red', 'yellow', 'gold', 'gray', 'nude', 'silver', 'purple'],
  black: ['black', 'white', 'cream', 'beige', 'brown', 'blue', 'green', 'pink', 'red', 'yellow', 'gold', 'gray', 'nude', 'silver', 'purple'],
  cream: ['white', 'cream', 'beige', 'brown', 'blue', 'green', 'pink', 'red', 'yellow', 'gold', 'gray', 'nude', 'silver'],
  beige: ['white', 'cream', 'beige', 'brown', 'blue', 'green', 'pink', 'red', 'yellow', 'gold', 'gray', 'nude'],
  brown: ['white', 'cream', 'beige', 'brown', 'blue', 'green', 'yellow', 'gold', 'gray', 'nude'],
  blue: ['white', 'black', 'cream', 'beige', 'brown', 'blue', 'green', 'pink', 'yellow', 'gold', 'gray', 'nude', 'silver', 'purple'],
  green: ['white', 'black', 'cream', 'beige', 'brown', 'blue', 'green', 'yellow', 'gray', 'nude', 'brown'],
  pink: ['white', 'black', 'cream', 'beige', 'pink', 'red', 'gold', 'gray', 'nude', 'silver', 'purple'],
  red: ['white', 'black', 'cream', 'beige', 'brown', 'pink', 'red', 'gold', 'gray', 'nude', 'silver'],
  yellow: ['white', 'cream', 'beige', 'brown', 'blue', 'green', 'yellow', 'gold', 'gray'],
  gold: ['white', 'cream', 'beige', 'brown', 'blue', 'green', 'pink', 'red', 'yellow', 'gold', 'gray', 'nude'],
  gray: ['white', 'black', 'cream', 'beige', 'brown', 'blue', 'green', 'pink', 'red', 'yellow', 'gold', 'gray', 'nude', 'silver', 'purple'],
  nude: ['white', 'cream', 'beige', 'brown', 'blue', 'green', 'pink', 'red', 'yellow', 'gold', 'gray', 'nude', 'silver'],
  silver: ['white', 'black', 'gray', 'blue', 'pink', 'purple', 'silver'],
  purple: ['white', 'black', 'pink', 'purple', 'gray', 'silver', 'blue'],
};

const STYLE_COMPATIBILITY: { [key: string]: string[] } = {
  casual: ['casual', 'basic', 'minimal', 'sporty'],
  basic: ['casual', 'basic', 'minimal', 'elegant', 'classic'],
  elegant: ['elegant', 'classic', 'romantic', 'business', 'going out'],
  classic: ['basic', 'classic', 'elegant', 'business', 'minimal'],
  sporty: ['casual', 'sporty', 'streetwear'],
  streetwear: ['casual', 'streetwear', 'sporty', 'edgy'],
  'going out': ['elegant', 'going out', 'romantic', 'girly'],
  girly: ['romantic', 'girly', 'going out', 'cozy'],
  romantic: ['elegant', 'romantic', 'girly', 'bohemian'],
  minimal: ['basic', 'minimal', 'classic', 'casual'],
  business: ['classic', 'business', 'elegant', 'basic'],
  bohemian: ['bohemian', 'romantic', 'casual', 'cozy'],
  edgy: ['edgy', 'streetwear', 'casual'],
  cozy: ['cozy', 'casual', 'bohemian', 'romantic'],
};

const PATTERN_BALANCE: { [key: string]: string[] } = {
  solid: ['solid', 'striped', 'plaid', 'dots', 'geometric'],
  striped: ['solid', 'striped', 'dots'],
  plaid: ['solid', 'plaid'],
  floral: ['solid', 'floral'],
  geometric: ['solid', 'geometric', 'striped'],
  dots: ['solid', 'dots', 'striped'],
  'animal print': ['solid', 'animal print'],
  'tie-dye': ['solid', 'tie-dye'],
  checkered: ['solid', 'checkered'],
};

const getItemStyles = (item: ClothingItem): Style[] => {
  return Array.isArray(item.style) ? item.style : [item.style];
};

const getItemSeasons = (item: ClothingItem): Season[] => {
  return Array.isArray(item.season) ? item.season : [item.season];
};

const getItemColors = (item: ClothingItem): string[] => {
  return item.colors && item.colors.length > 0 ? item.colors : [item.color || 'neutral'];
};

const normalizePattern = (pattern?: string): string => {
  return pattern?.toLowerCase() || 'solid';
};

const hasColorHarmony = (color1: string, color2: string): boolean => {
  const harmony = COLOR_HARMONY[color1.toLowerCase()] || [];
  return harmony.includes(color2.toLowerCase());
};

const calculateColorScore = (colors: string[]): number => {
  if (colors.length <= 1) return 10;

  let score = 10;
  for (let i = 0; i < colors.length - 1; i++) {
    if (!hasColorHarmony(colors[i], colors[i + 1])) {
      score -= 3;
    }
  }
  return Math.max(0, score);
};

const calculateStyleCompatibility = (styles1: Style[], styles2: Style[]): number => {
  let maxScore = 0;
  for (const s1 of styles1) {
    for (const s2 of styles2) {
      const compatible = STYLE_COMPATIBILITY[s1] || [];
      if (compatible.includes(s2)) {
        maxScore = Math.max(maxScore, 10);
      } else if (s1 === s2) {
        maxScore = Math.max(maxScore, 10);
      } else {
        maxScore = Math.max(maxScore, 5);
      }
    }
  }
  return maxScore > 0 ? maxScore : 3;
};

const calculateSeasonMatch = (seasons1: Season[], seasons2: Season[]): number => {
  const hasAllYear1 = seasons1.includes('all year' as Season);
  const hasAllYear2 = seasons2.includes('all year' as Season);

  if (hasAllYear1 || hasAllYear2) return 8;

  const overlap = seasons1.filter(s => seasons2.includes(s));
  if (overlap.length > 0) return 10;

  return 3;
};

const calculatePatternBalance = (pattern1: string, pattern2: string): number => {
  const p1 = normalizePattern(pattern1);
  const p2 = normalizePattern(pattern2);

  if (p1 === p2) return 8;

  const compatible = PATTERN_BALANCE[p1] || [];
  if (compatible.includes(p2)) return 10;

  return 5;
};

const scoreOutfitPairing = (item1: ClothingItem, item2: ClothingItem): { score: number; reasons: string[] } => {
  const reasons: string[] = [];
  let score = 0;

  const colors1 = getItemColors(item1);
  const colors2 = getItemColors(item2);
  const colorScore = calculateColorScore([...colors1, ...colors2]);
  score += colorScore;
  if (colorScore >= 9) reasons.push('Great color harmony');

  const styles1 = getItemStyles(item1);
  const styles2 = getItemStyles(item2);
  const styleScore = calculateStyleCompatibility(styles1, styles2);
  score += styleScore;
  if (styleScore >= 9) reasons.push('Style match');

  const seasons1 = getItemSeasons(item1);
  const seasons2 = getItemSeasons(item2);
  const seasonScore = calculateSeasonMatch(seasons1, seasons2);
  score += seasonScore;
  if (seasonScore >= 9) reasons.push('Season appropriate');

  const patternScore = calculatePatternBalance(item1.pattern || '', item2.pattern || '');
  score += patternScore;
  if (patternScore >= 9) reasons.push('Pattern balance');

  return { score, reasons };
};

export const generateOutfits = (items: ClothingItem[], limit: number = 10): Outfit[] => {
  const tops = items.filter(i => ['tops', 'knitwear'].includes(normalizeCategory(i.category)));
  const bottoms = items.filter(i => normalizeCategory(i.category) === 'bottoms');
  const dresses = items.filter(i => normalizeCategory(i.category) === 'dresses');
  const shoes = items.filter(i => normalizeCategory(i.category) === 'shoes');
  const bags = items.filter(i => normalizeCategory(i.category) === 'bags');
  const jackets = items.filter(i => normalizeCategory(i.category) === 'jackets-coats');

  const outfits: Outfit[] = [];

  if (shoes.length === 0) return outfits;

  // Top + Bottom + Shoes combinations
  for (const top of tops) {
    for (const bottom of bottoms) {
      for (const shoe of shoes) {
        const pairing1 = scoreOutfitPairing(top, bottom);
        const pairing2 = scoreOutfitPairing(bottom, shoe);
        const pairing3 = scoreOutfitPairing(top, shoe);

        const baseScore = (pairing1.score + pairing2.score + pairing3.score) / 3;
        const reasons = [...new Set([...pairing1.reasons, ...pairing2.reasons, ...pairing3.reasons])];

        const outfit: Outfit = {
          top,
          bottom,
          shoes: shoe,
          score: baseScore,
          reasons,
        };

        if (bags.length > 0) {
          const bestBag = bags.reduce((best, bag) => {
            const bagScore = scoreOutfitPairing(shoe, bag).score;
            return bagScore > (best.score || 0) ? { bag, score: bagScore } : best;
          }, { bag: undefined as ClothingItem | undefined, score: 0 });
          if (bestBag.bag) {
            outfit.bag = bestBag.bag;
            outfit.score += bestBag.score;
          }
        }

        if (jackets.length > 0) {
          const bestJacket = jackets.reduce((best, jacket) => {
            const jacketScore = scoreOutfitPairing(top, jacket).score;
            return jacketScore > (best.score || 0) ? { jacket, score: jacketScore } : best;
          }, { jacket: undefined as ClothingItem | undefined, score: 0 });
          if (bestJacket.jacket) {
            outfit.jacket = bestJacket.jacket;
            outfit.score += bestJacket.score;
          }
        }

        outfits.push(outfit);
      }
    }
  }

  // Dress + Shoes combinations
  for (const dress of dresses) {
    for (const shoe of shoes) {
      const pairing = scoreOutfitPairing(dress, shoe);

      const outfit: Outfit = {
        dress,
        shoes: shoe,
        score: pairing.score,
        reasons: pairing.reasons,
      };

      if (bags.length > 0) {
        const bestBag = bags.reduce((best, bag) => {
          const bagScore = scoreOutfitPairing(shoe, bag).score;
          return bagScore > (best.score || 0) ? { bag, score: bagScore } : best;
        }, { bag: undefined as ClothingItem | undefined, score: 0 });
        if (bestBag.bag) {
          outfit.bag = bestBag.bag;
          outfit.score += bestBag.score;
        }
      }

      if (jackets.length > 0) {
        const bestJacket = jackets.reduce((best, jacket) => {
          const jacketScore = scoreOutfitPairing(dress, jacket).score;
          return jacketScore > (best.score || 0) ? { jacket, score: jacketScore } : best;
        }, { jacket: undefined as ClothingItem | undefined, score: 0 });
        if (bestJacket.jacket) {
          outfit.jacket = bestJacket.jacket;
          outfit.score += bestJacket.score;
        }
      }

      outfits.push(outfit);
    }
  }

  outfits.sort((a, b) => b.score - a.score);
  return outfits.slice(0, limit);
};
