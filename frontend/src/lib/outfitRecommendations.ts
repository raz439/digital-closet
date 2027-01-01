import {
  ClothingItem,
  COLOR_VALUES,
  STYLE_OPTIONS,
  normalizeCategory,
  normalizeHeelHeight,
} from './wardrobe';

export interface RecommendationContext {
  rawOccasion?: string;
  occasionSignals?: string[];
  season?: string;
  temperatureC?: number;
  occasion?: string;
  desiredStyles?: string[];
  weatherIntent?: 'rainy' | 'hot' | 'warm' | 'cold';
  mandatoryItemId?: string;
}

export interface RecommendationScoreBreakdown {
  structure: number;
  color: number;
  proportion: number;
  pattern: number;
  style: number;
  weather: number;
  occasion: number;
  shoes: number;
  layering: number;
}

export interface RecommendedOutfit {
  top?: ClothingItem;
  bottom?: ClothingItem;
  dress?: ClothingItem;
  shoes: ClothingItem;
  bag?: ClothingItem;
  jacket?: ClothingItem;
  knitwearLayer?: ClothingItem;
  accessories: ClothingItem[];
  score: number;
  reasons: string[];
  scoreBreakdown: RecommendationScoreBreakdown;
  rejectedReasons: string[];
  occasionProfileApplied?: OccasionProfile;
  occasionProfileSatisfied: boolean;
  occasionValidationNotes: string[];
  occasionProfileBonuses: string[];
  occasionProfilePenalties: string[];
}

type CoreOutfit = Pick<RecommendedOutfit, 'top' | 'bottom' | 'dress' | 'shoes'>;
type PairCache = Map<string, number | undefined>;
type Dimension = { value: number; reason?: string };
export type OccasionProfile = 'beach' | 'university' | 'work' | 'dinner-date';
type OccasionProfileResult = {
  profile?: OccasionProfile;
  value: number;
  satisfied: boolean;
  rejectedReasons: string[];
  notes: string[];
  bonuses: string[];
  penalties: string[];
};

const KNOWN_COLORS = new Set(COLOR_VALUES.map((value) => value.toLowerCase()));
const KNOWN_STYLES = new Set(STYLE_OPTIONS.map((value) => value.toLowerCase()));
const NEUTRALS = new Set(['black', 'white', 'beige', 'gray', 'brown']);
const METALLICS = new Set(['gold', 'silver']);
const ACCENTS = new Set(['blue', 'green', 'yellow', 'orange', 'red', 'pink', 'purple', 'burgundy']);
const COLOR_RELATIONS = [
  ['blue', 'orange'],
  ['red', 'green'],
  ['purple', 'yellow'],
  ['blue', 'green'],
  ['red', 'pink'],
  ['pink', 'purple'],
  ['brown', 'green'],
  ['brown', 'blue'],
  ['burgundy', 'pink'],
  ['burgundy', 'gray'],
];
const STYLE_FAMILIES = [
  ['casual', 'basic', 'minimal'],
  ['elegant', 'classic', 'business'],
  ['going out', 'elegant', 'edgy'],
  ['girly', 'romantic'],
  ['beachy', 'casual'],
  ['sporty', 'casual', 'streetwear'],
  ['cozy', 'casual'],
  ['bohemian', 'romantic', 'beachy'],
];
const OCCASION_STYLES: Record<string, string[]> = {
  casual: ['casual', 'basic', 'minimal', 'sporty'],
  university: ['casual', 'basic', 'cozy', 'minimal', 'sporty'],
  work: ['business', 'classic', 'minimal', 'elegant'],
  'going out': ['going out', 'elegant', 'edgy'],
  date: ['romantic', 'elegant', 'going out', 'girly'],
  dinner: ['elegant', 'classic', 'going out', 'romantic'],
  event: ['elegant', 'classic', 'going out', 'romantic'],
  beach: ['beachy', 'casual'],
  errands: ['casual', 'basic', 'sporty', 'cozy'],
};
const STATEMENT_PATTERNS = new Set([
  'floral',
  'animal print',
  'graphic',
  'plaid',
  'polka dots',
  'sequins / glitter',
  'stripes',
]);

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const average = (values: number[], fallback = 0.5) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : fallback;
const unique = <T>(values: T[]) => [...new Set(values)];
const subtype = (item?: ClothingItem) => item?.sub_category?.trim().toLowerCase() || '';
const category = (item?: ClothingItem) => (item ? normalizeCategory(item.category) : '');
const SINGLE_USE_ACCESSORY_SUBTYPES = new Set([
  'belt',
  'scarf',
  'hat',
  'sunglasses',
  'watch',
  'tie / bow tie',
]);

/** Accessories may coexist, but physically single-use types cannot be repeated. */
export const canAddAccessory = (existing: ClothingItem[], candidate: ClothingItem): boolean => {
  if (existing.some((item) => item.id === candidate.id)) return false;
  const candidateSubtype = subtype(candidate);
  return (
    !SINGLE_USE_ACCESSORY_SUBTYPES.has(candidateSubtype) ||
    !existing.some((item) => subtype(item) === candidateSubtype)
  );
};

const getColors = (item: ClothingItem) => {
  const values = item.colors?.length ? item.colors : item.color ? [item.color] : [];
  return unique(
    values.map((value) => value.trim().toLowerCase()).filter((value) => KNOWN_COLORS.has(value)),
  );
};
const getStyles = (item: ClothingItem) => {
  const values = Array.isArray(item.style) ? item.style : item.style ? [item.style] : [];
  return unique(
    values.map((value) => value.trim().toLowerCase()).filter((value) => KNOWN_STYLES.has(value)),
  );
};
const getSeasons = (item: ClothingItem) => {
  const values = Array.isArray(item.season) ? item.season : item.season ? [item.season] : [];
  return unique(values.map((value) => value.trim().toLowerCase()).filter(Boolean));
};
const getPattern = (item: ClothingItem) => {
  const value = item.pattern?.trim().toLowerCase();
  if (!value) return undefined;
  return ({ striped: 'stripes', dots: 'polka dots' } as Record<string, string>)[value] ?? value;
};
const coreItems = (outfit: RecommendedOutfit | CoreOutfit) =>
  [outfit.top, outfit.bottom, outfit.dress, outfit.shoes].filter(Boolean) as ClothingItem[];
const outfitItems = (outfit: RecommendedOutfit) =>
  [
    ...coreItems(outfit),
    outfit.bag,
    outfit.jacket,
    outfit.knitwearLayer,
    ...outfit.accessories,
  ].filter(Boolean) as ClothingItem[];
const garmentItems = (outfit: RecommendedOutfit) =>
  [outfit.top, outfit.bottom, outfit.dress, outfit.jacket, outfit.knitwearLayer].filter(
    Boolean,
  ) as ClothingItem[];

const inferWarmth = (item: ClothingItem): number => {
  const type = subtype(item);
  if (['strapless', 'tank top', 'shorts', 'flip flops'].includes(type)) return 0;
  if (['t-shirt', 'skirt', 'sandals', 'ballet flats'].includes(type)) return 1;
  if (
    [
      'button-up shirt',
      'blouse',
      'jeans',
      'pants',
      'sneakers',
      'loafers',
      'dress',
      'jumpsuit',
    ].includes(type)
  )
    return 2;
  if (
    ['cardigan', 'jacket', 'blazer', 'boots'].includes(type) ||
    item.sleeve_length === 'long sleeve'
  )
    return 3;
  if (['sweater', 'hoodie', 'leather jacket', 'denim jacket'].includes(type)) return 4;
  if (['coat', 'trench coat', 'puffer'].includes(type)) return 5;
  if (category(item) === 'knitwear') return 4;
  if (category(item) === 'jackets-coats') return 3;
  return 2;
};
const isHeavy = (item?: ClothingItem) => Boolean(item && inferWarmth(item) >= 4);
const isCoat = (item?: ClothingItem) =>
  Boolean(item && ['coat', 'trench coat', 'puffer'].includes(subtype(item)));
const isShorts = (item?: ClothingItem) => subtype(item) === 'shorts';
const isExposedTop = (item?: ClothingItem) =>
  Boolean(item && ['strapless', 'tank top'].includes(subtype(item)));
const isOpenShoe = (item: ClothingItem) => ['sandals', 'flip flops'].includes(subtype(item));
const profileFor = (context: RecommendationContext): OccasionProfile | undefined => {
  const occasion = context.occasion?.trim().toLowerCase();
  if (['beach', 'sea', 'pool', 'vacation', 'vacation-beach'].includes(occasion || ''))
    return 'beach';
  if (occasion === 'university') return 'university';
  if (occasion === 'work') return 'work';
  if (['dinner', 'date'].includes(occasion || '')) return 'dinner-date';
  return undefined;
};
const isWarmBeach = (context: RecommendationContext) =>
  context.temperatureC === undefined
    ? ['hot', 'warm'].includes(context.weatherIntent || '')
    : context.temperatureC >= 24;
const isBreezyLongBottom = (item?: ClothingItem) =>
  Boolean(
    item &&
    ['pants', 'jeans', 'leggings'].includes(subtype(item)) &&
    ['flowy', 'loose'].includes(item.fit?.trim().toLowerCase() || '') &&
    getStyles(item).some((style) => ['beachy', 'casual', 'bohemian'].includes(style)),
  );

const evaluateOccasionProfile = (
  outfit: RecommendedOutfit,
  context: RecommendationContext,
): OccasionProfileResult => {
  const profile = profileFor(context);
  const result: OccasionProfileResult = {
    profile,
    value: 0.35,
    satisfied: true,
    rejectedReasons: [],
    notes: [],
    bonuses: [],
    penalties: [],
  };
  if (!profile) return result;
  const temperature = context.temperatureC;
  const shoe = subtype(outfit.shoes);
  const layers = [outfit.jacket, outfit.knitwearLayer].filter(Boolean) as ClothingItem[];
  const mains = [outfit.top, outfit.bottom, outfit.dress].filter(Boolean) as ClothingItem[];
  const mainStyles = unique(mains.flatMap(getStyles));
  const add = (amount: number, message: string) => {
    result.value += amount;
    result.bonuses.push(message);
  };
  const subtract = (amount: number, message: string) => {
    result.value -= amount;
    result.penalties.push(message);
  };
  const reject = (message: string) => result.rejectedReasons.push(message);

  if (profile === 'beach') {
    const warm = isWarmBeach(context);
    if (warm && !['flip flops', 'sandals', 'ballet flats'].includes(shoe))
      reject('Warm beach requires open or light flat footwear');
    if (['heels', 'boots'].includes(shoe)) reject('Heels and boots are unsuitable for the beach');
    if (['flip flops', 'sandals'].includes(shoe)) add(0.28, 'Beach-appropriate open footwear');
    else if (shoe === 'ballet flats') add(0.12, 'Light flat footwear');
    if (warm && layers.length) reject('Warm beach outfits cannot include unnecessary layers');
    if (
      layers.some(
        (item) =>
          [
            'coat',
            'trench coat',
            'puffer',
            'leather jacket',
            'denim jacket',
            'blazer',
            'sweater',
            'hoodie',
          ].includes(subtype(item)) || isHeavy(item),
      )
    )
      reject('Heavy or structured outerwear is unsuitable for the beach');
    if (
      warm &&
      mains.some((item) =>
        [
          'cardigan',
          'sweater',
          'hoodie',
          'blazer',
          'jacket',
          'coat',
          'trench coat',
          'puffer',
        ].includes(subtype(item)),
      )
    )
      reject('Warm beach main garments must remain light and unlayered');
    if (mains.some(isHeavy)) reject('Heavy main garments are unsuitable for the beach');
    if (
      temperature !== undefined &&
      temperature >= 30 &&
      outfit.bottom &&
      ['pants', 'jeans', 'leggings'].includes(subtype(outfit.bottom)) &&
      !isBreezyLongBottom(outfit.bottom)
    )
      reject('Hot beach long bottoms must be clearly light and breezy');
    else if (
      temperature !== undefined &&
      temperature >= 28 &&
      outfit.bottom &&
      ['pants', 'jeans', 'leggings'].includes(subtype(outfit.bottom))
    )
      subtract(
        isBreezyLongBottom(outfit.bottom) ? 0.08 : 0.38,
        'Long bottoms are less suitable for hot beach weather',
      );
    if (
      mains.some(
        (item) =>
          ['tank top', 'strapless', 't-shirt', 'shorts', 'skirt', 'dress'].includes(
            subtype(item),
          ) && inferWarmth(item) <= 1,
      )
    )
      add(0.2, 'Light beach-ready main garments');
    if (mainStyles.includes('beachy')) add(0.28, 'Strong Beachy style match');
    if (mainStyles.some((style) => ['casual', 'bohemian', 'basic'].includes(style)))
      add(0.14, 'Relaxed beach-compatible styling');
    if (mainStyles.includes('business'))
      subtract(0.48, 'Business styling conflicts with the beach profile');
    if (outfit.bag && subtype(outfit.bag).includes('tote')) add(0.06, 'Casual beach tote');
    else if (
      outfit.bag &&
      getStyles(outfit.bag).some((style) => ['business', 'elegant'].includes(style))
    )
      subtract(0.12, 'Structured bag is not beach-first');
    result.notes.push(
      'Beach footwear, garment weight, layers, and styling passed strict validation',
    );
  } else if (profile === 'university') {
    if (context.weatherIntent === 'rainy' && (isOpenShoe(outfit.shoes) || shoe === 'heels'))
      reject('Rainy university requires practical closed footwear');
    if (
      context.weatherIntent === 'rainy' &&
      (temperature === undefined || temperature <= 22) &&
      isShorts(outfit.bottom)
    )
      reject('Cool rainy university excludes shorts');
    if (
      context.weatherIntent === 'rainy' &&
      (temperature === undefined || temperature <= 20) &&
      layers.length === 0
    )
      reject('Cool rainy university requires a practical layer');
    if (['sneakers', 'loafers', 'boots', 'ballet flats'].includes(shoe))
      add(0.2, 'Practical university footwear');
    if (mainStyles.some((style) => ['casual', 'basic'].includes(style)))
      add(0.28, 'Strong casual/basic university style match');
    if (mainStyles.some((style) => ['cozy', 'minimal', 'sporty', 'streetwear'].includes(style)))
      add(0.14, 'Comfortable university-compatible styling');
    if (
      mainStyles.some((style) => ['edgy', 'bohemian'].includes(style)) &&
      context.desiredStyles?.some((style) => ['edgy', 'bohemian'].includes(style.toLowerCase()))
    )
      add(0.08, 'Requested expressive university styling');
    if (context.weatherIntent === 'rainy' && layers.length)
      add(0.2, 'Practical rainy-weather layer');
    const universityFriendly = mainStyles.some((style) =>
      ['casual', 'basic', 'cozy', 'minimal', 'sporty', 'streetwear', 'edgy', 'bohemian'].includes(
        style,
      ),
    );
    const eventHeavy =
      mainStyles.includes('going out') &&
      mainStyles.some((style) => ['elegant', 'romantic', 'girly'].includes(style));
    if (
      eventHeavy ||
      (mainStyles.length > 1 &&
        !universityFriendly &&
        mainStyles.every((style) =>
          ['business', 'classic', 'elegant', 'going out', 'romantic'].includes(style),
        ))
    )
      subtract(0.45, 'Strongly formal or event-heavy styling is less practical for university');
    result.notes.push('University practicality and weather support were checked');
  } else if (profile === 'work') {
    if (shoe === 'flip flops') reject('Flip flops are unsuitable for work');
    if (['loafers', 'ballet flats', 'heels', 'boots'].includes(shoe))
      add(0.22, 'Work-appropriate footwear');
    if (mainStyles.some((style) => ['business', 'classic'].includes(style)))
      add(0.32, 'Strong Business/Classic work style match');
    if (mainStyles.some((style) => ['minimal', 'elegant'].includes(style)))
      add(0.16, 'Polished work-compatible styling');
    if (mains.some((item) => item.fit?.trim().toLowerCase() === 'tailored'))
      add(0.18, 'Tailored work piece');
    if (
      outfit.jacket &&
      subtype(outfit.jacket) === 'blazer' &&
      (temperature === undefined || temperature <= 23)
    )
      add(0.12, 'Weather-appropriate blazer');
    if (mainStyles.includes('beachy')) subtract(0.48, 'Beachy styling conflicts with work');
    if (isShorts(outfit.bottom)) subtract(0.2, 'Shorts are less suitable for a standard work look');
    if (coreItems(outfit).filter((item) => statementIntensity(item) >= 1).length > 1)
      subtract(0.35, 'Too many statement pieces for a clean work look');
    result.notes.push('Work styling, tailoring, footwear, and visual restraint were checked');
  } else {
    if (
      temperature !== undefined &&
      temperature >= 23 &&
      layers.some((item) => isHeavy(item) || isCoat(item))
    )
      reject('Heavy outerwear is unsuitable for a warm dinner or date');
    if (['heels', 'ballet flats', 'loafers', 'sandals', 'boots'].includes(shoe))
      add(0.2, 'Dressier occasion-appropriate footwear');
    if (mainStyles.some((style) => ['romantic', 'elegant'].includes(style)))
      add(0.32, 'Strong Romantic/Elegant date style match');
    if (mainStyles.some((style) => ['going out', 'girly', 'classic'].includes(style)))
      add(0.16, 'Polished date-compatible styling');
    if (
      mainStyles.includes('edgy') &&
      context.desiredStyles?.some((style) => style.toLowerCase() === 'edgy')
    )
      add(0.1, 'Requested Edgy date styling');
    if (
      mainStyles.length &&
      mainStyles.every((style) => ['casual', 'basic', 'sporty', 'cozy'].includes(style))
    )
      subtract(0.4, 'Casual styling lacks a polished dinner/date direction');
    result.notes.push('Dinner/date polish, footwear, warmth, and style coherence were checked');
  }
  result.value = clamp(result.value);
  result.rejectedReasons = unique(result.rejectedReasons);
  const profileSignal =
    profile === 'beach'
      ? ['flip flops', 'sandals', 'ballet flats'].includes(shoe) &&
        result.bonuses.includes('Light beach-ready main garments') &&
        mainStyles.some((style) => ['beachy', 'casual', 'bohemian', 'basic'].includes(style))
      : profile === 'university'
        ? ['sneakers', 'loafers', 'boots', 'ballet flats'].includes(shoe) &&
          (context.weatherIntent !== 'rainy' || layers.length > 0)
        : profile === 'work'
          ? (mainStyles.some((style) =>
              ['business', 'classic', 'minimal', 'elegant'].includes(style),
            ) ||
              mains.some((item) => item.fit?.trim().toLowerCase() === 'tailored')) &&
            !result.penalties.includes('Beachy styling conflicts with work')
          : mainStyles.some((style) =>
              ['romantic', 'elegant', 'going out', 'girly', 'classic'].includes(style),
            ) ||
            (mainStyles.includes('edgy') &&
              context.desiredStyles?.some((style) => style.toLowerCase() === 'edgy'));
  result.satisfied =
    result.rejectedReasons.length === 0 && result.value >= 0.62 && Boolean(profileSignal);
  return result;
};

const validateCore = (core: CoreOutfit, context: RecommendationContext): string[] => {
  const reasons: string[] = [];
  const temperature = context.temperatureC;
  const occasion = context.occasion?.toLowerCase();
  const isMandatory = (item?: ClothingItem) => Boolean(item && item.id === context.mandatoryItemId);
  if (core.dress && core.bottom) reasons.push('Dress or jumpsuit cannot be combined with a bottom');
  if (
    context.weatherIntent === 'rainy' &&
    subtype(core.shoes) === 'flip flops' &&
    !isMandatory(core.shoes)
  )
    reasons.push('Flip flops are unsuitable for rain');
  if (
    context.weatherIntent === 'rainy' &&
    isShorts(core.bottom) &&
    !isMandatory(core.bottom) &&
    (temperature === undefined || temperature <= 22)
  )
    reasons.push('Shorts are unsuitable for cool rain');
  if (
    temperature !== undefined &&
    temperature <= 15 &&
    isShorts(core.bottom) &&
    !isMandatory(core.bottom) &&
    occasion !== 'beach'
  )
    reasons.push('Shorts are too exposed for the temperature');
  if (
    temperature !== undefined &&
    temperature >= 30 &&
    core.top &&
    isHeavy(core.top) &&
    !isMandatory(core.top)
  )
    reasons.push('Heavy knitwear is unsuitable for very hot weather');
  if (occasion === 'beach' && core.top && isHeavy(core.top) && !isMandatory(core.top))
    reasons.push('Heavy knitwear is unsuitable for the beach');
  return reasons;
};

const validateCandidate = (outfit: RecommendedOutfit, context: RecommendationContext): string[] => {
  const reasons = validateCore(outfit, context);
  const layers = [outfit.jacket, outfit.knitwearLayer].filter(Boolean) as ClothingItem[];
  const temperature = context.temperatureC;
  const occasion = context.occasion?.toLowerCase();
  if (layers.filter((item) => category(item) === 'jackets-coats').length > 1)
    reasons.push('More than one outer jacket');
  if (layers.length > 1 && !(temperature !== undefined && temperature < 12))
    reasons.push('Multiple layers are not justified by the weather');
  if (outfit.top && isHeavy(outfit.top) && outfit.knitwearLayer && isHeavy(outfit.knitwearLayer))
    reasons.push('Heavy knitwear cannot be stacked');
  if (
    ['hoodie', 'sweater'].includes(subtype(outfit.top)) &&
    ['cardigan', 'hoodie', 'sweater'].includes(subtype(outfit.knitwearLayer))
  )
    reasons.push('Incompatible knitwear layers');
  if (temperature !== undefined && temperature >= 27 && layers.some(isCoat))
    reasons.push('Coat is unsuitable for hot weather');
  if (temperature !== undefined && temperature >= 30 && layers.some(isHeavy))
    reasons.push('Heavy layers are unsuitable for very hot weather');
  if (temperature !== undefined && temperature >= 30 && layers.length > 0)
    reasons.push('Layers are unnecessary in very hot weather');
  if (occasion === 'beach' && layers.some((item) => isCoat(item) || isHeavy(item)))
    reasons.push('Heavy outerwear is unsuitable for the beach');
  if (
    temperature !== undefined &&
    temperature <= 15 &&
    isExposedTop(outfit.top) &&
    layers.length === 0
  )
    reasons.push('Exposed top needs a layer in cold weather');
  for (const accessorySubtype of SINGLE_USE_ACCESSORY_SUBTYPES) {
    if (outfit.accessories.filter((item) => subtype(item) === accessorySubtype).length > 1) {
      reasons.push(`More than one ${accessorySubtype}`);
    }
  }
  reasons.push(...evaluateOccasionProfile(outfit, context).rejectedReasons);
  return unique(reasons);
};

const colorPair = (left: string, right: string) => {
  if (left === right) return 1;
  if (NEUTRALS.has(left) && NEUTRALS.has(right)) return 0.95;
  if (NEUTRALS.has(left) || NEUTRALS.has(right)) return 0.9;
  if (METALLICS.has(left) || METALLICS.has(right)) return 0.78;
  return COLOR_RELATIONS.some(
    ([a, b]) => (a === left && b === right) || (a === right && b === left),
  )
    ? 0.75
    : 0.2;
};
const compareColors = (left: ClothingItem, right: ClothingItem) => {
  const a = getColors(left);
  const b = getColors(right);
  if (!a.length || !b.length) return undefined;
  return average([
    ...a.map((color) => Math.max(...b.map((other) => colorPair(color, other)))),
    ...b.map((color) => Math.max(...a.map((other) => colorPair(color, other)))),
  ]);
};
const shareStyleFamily = (left: string, right: string) =>
  STYLE_FAMILIES.some((family) => family.includes(left) && family.includes(right));
const compareStyles = (left: ClothingItem, right: ClothingItem) => {
  const a = getStyles(left);
  const b = getStyles(right);
  if (!a.length || !b.length) return undefined;
  return Math.max(
    ...a.flatMap((one) =>
      b.map((two) => (one === two ? 1 : shareStyleFamily(one, two) ? 0.8 : 0.25)),
    ),
  );
};
const pairScores = (
  items: ClothingItem[],
  cache: PairCache,
  compare: (a: ClothingItem, b: ClothingItem) => number | undefined,
  weights?: number[],
) => {
  const scores: number[] = [];
  for (let left = 0; left < items.length; left += 1) {
    for (let right = left + 1; right < items.length; right += 1) {
      const a = items[left].id;
      const b = items[right].id;
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (!cache.has(key)) cache.set(key, compare(items[left], items[right]));
      const score = cache.get(key);
      if (score === undefined) continue;
      const repetitions = Math.max(
        1,
        Math.round((weights?.[left] ?? 1) * (weights?.[right] ?? 1) * 2),
      );
      for (let index = 0; index < repetitions; index += 1) scores.push(score);
    }
  }
  return scores;
};

const scoreColor = (outfit: RecommendedOutfit, cache: PairCache): Dimension => {
  const items = outfitItems(outfit);
  const weights = items.map((item) =>
    category(item) === 'accessories' ? 0.25 : category(item) === 'bags' ? 0.5 : 1,
  );
  const scores = pairScores(items, cache, compareColors, weights);
  if (!scores.length) return { value: 0.5 };
  const garmentColors = unique(
    coreItems(outfit)
      .flatMap(getColors)
      .filter((color) => !METALLICS.has(color)),
  );
  const accents = garmentColors.filter((color) => ACCENTS.has(color));
  let value = average(scores);
  if (garmentColors.length === 1) value = Math.max(value, 1);
  else if (garmentColors.every((color) => NEUTRALS.has(color))) value = Math.max(value, 0.94);
  else if (accents.length === 1 && garmentColors.some((color) => NEUTRALS.has(color)))
    value = Math.max(value, 0.95);
  else if (new Set(accents).size >= 3) value = Math.min(value, 0.12);
  return {
    value,
    reason:
      value >= 0.9
        ? accents.length === 1
          ? 'Neutral palette with one accent'
          : 'Cohesive color palette'
        : undefined,
  };
};

const statementIntensity = (item: ClothingItem) => {
  let intensity = STATEMENT_PATTERNS.has(getPattern(item) || '') ? 1 : 0;
  if (getColors(item).filter((color) => ACCENTS.has(color)).length >= 2) intensity += 0.7;
  if (getStyles(item).some((style) => ['edgy', 'going out'].includes(style))) intensity += 0.5;
  return intensity;
};
const scorePatternStatement = (outfit: RecommendedOutfit): Dimension => {
  const mainItems = coreItems(outfit).filter((item) => category(item) !== 'shoes');
  const knownPatterns = mainItems
    .map(getPattern)
    .filter((value): value is string => Boolean(value));
  const statements = mainItems.filter((item) => statementIntensity(item) >= 1);
  if (!knownPatterns.length && !statements.length) return { value: 0.5 };
  if (statements.length === 1) {
    const quietBase = mainItems.some(
      (item) =>
        getPattern(item) === 'solid' || getColors(item).every((color) => NEUTRALS.has(color)),
    );
    return quietBase
      ? { value: 0.92, reason: 'Statement piece with a quiet base' }
      : { value: 0.65 };
  }
  if (statements.length >= 3) return { value: 0.1 };
  if (statements.length === 2) {
    const patterns = statements.map(getPattern).filter(Boolean);
    return new Set(patterns).size <= 1 ? { value: 0.65 } : { value: 0.3 };
  }
  return { value: 0.6 };
};

const scoreProportion = (outfit: RecommendedOutfit, context: RecommendationContext): Dimension => {
  if (outfit.dress || !outfit.top || !outfit.bottom) return { value: 0.5 };
  const topFit = outfit.top.fit?.toLowerCase();
  const bottomFit = outfit.bottom.fit?.toLowerCase();
  const topLength = outfit.top.item_length?.toLowerCase();
  const bottomLength = outfit.bottom.item_length?.toLowerCase();
  const loose = new Set(['loose', 'oversized', 'flowy']);
  const trim = new Set(['slim', 'regular', 'tailored']);
  const intentionalLoose = context.desiredStyles?.some((style) =>
    ['streetwear', 'cozy'].includes(style.toLowerCase()),
  );
  if (topFit === 'tailored' && bottomFit === 'tailored')
    return { value: 0.95, reason: 'Polished tailored proportions' };
  if (loose.has(bottomFit || '') && (trim.has(topFit || '') || topLength === 'cropped'))
    return { value: 0.95, reason: 'Balanced proportions' };
  if (loose.has(topFit || '') && trim.has(bottomFit || ''))
    return { value: 0.92, reason: 'Balanced proportions' };
  if (loose.has(topFit || '') && loose.has(bottomFit || ''))
    return { value: intentionalLoose ? 0.6 : 0.15 };
  if (
    topLength === 'cropped' &&
    ['ankle length', 'full length', 'midi', 'maxi'].includes(bottomLength || '')
  )
    return { value: 0.95, reason: 'Balanced proportions' };
  if (topLength === 'long' && trim.has(bottomFit || ''))
    return { value: 0.85, reason: 'Balanced long-line proportions' };
  if (
    topLength === 'long' &&
    loose.has(bottomFit || '') &&
    ['full length', 'maxi', 'long'].includes(bottomLength || '')
  )
    return { value: intentionalLoose ? 0.55 : 0.12 };
  return topFit || bottomFit || topLength || bottomLength ? { value: 0.55 } : { value: 0.5 };
};

const scoreStyle = (outfit: RecommendedOutfit, cache: PairCache): Dimension => {
  const mains = coreItems(outfit);
  const scores = pairScores(mains, cache, compareStyles);
  if (!scores.length) return { value: 0.5 };
  const value = average(scores);
  return { value, reason: value >= 0.8 ? 'Consistent style direction' : undefined };
};

const temperatureTarget = (context: RecommendationContext) => {
  if (context.temperatureC !== undefined) {
    if (context.temperatureC >= 28) return 0.8;
    if (context.temperatureC >= 23) return 1.6;
    if (context.temperatureC >= 18) return 2.5;
    if (context.temperatureC >= 12) return 3.4;
    return 4.2;
  }
  if (context.weatherIntent === 'hot') return 0.9;
  if (context.weatherIntent === 'warm') return 1.7;
  if (context.weatherIntent === 'cold') return 3.8;
  if (context.weatherIntent === 'rainy') return 2.8;
  return undefined;
};
const scoreWeather = (outfit: RecommendedOutfit, context: RecommendationContext): Dimension => {
  const target = temperatureTarget(context);
  const garments = garmentItems(outfit);
  const knownWeather = target !== undefined;
  let temperatureScore = knownWeather
    ? clamp(1 - Math.abs(average(garments.map(inferWarmth), target) - target) / 3)
    : 0.5;
  if (context.temperatureC !== undefined && context.temperatureC <= 18 && isShorts(outfit.bottom))
    temperatureScore = Math.min(temperatureScore, 0.12);
  if (context.weatherIntent === 'rainy') {
    if (isOpenShoe(outfit.shoes))
      temperatureScore = Math.min(
        temperatureScore,
        context.temperatureC !== undefined && context.temperatureC <= 22 ? 0.08 : 0.25,
      );
    if (
      context.temperatureC !== undefined &&
      context.temperatureC <= 20 &&
      !outfit.jacket &&
      !outfit.knitwearLayer
    )
      temperatureScore = Math.min(temperatureScore, 0.3);
  }
  const requestedSeason = context.season?.toLowerCase();
  const seasonScores =
    requestedSeason && requestedSeason !== 'all year'
      ? outfitItems(outfit)
          .map(getSeasons)
          .filter((values) => values.length)
          .map((values) =>
            values.includes(requestedSeason) ? 1 : values.includes('all year') ? 0.75 : 0.25,
          )
      : [];
  const value = knownWeather
    ? temperatureScore * 0.88 + average(seasonScores, 0.5) * 0.12
    : seasonScores.length
      ? average(seasonScores)
      : 0.5;
  const layer = Boolean(outfit.jacket || outfit.knitwearLayer);
  return {
    value,
    reason:
      value >= 0.78 && knownWeather
        ? target! >= 2.8 && layer
          ? 'Weather-ready layering'
          : target! <= 1.7 && !layer
            ? 'Light for warm weather'
            : 'Temperature-appropriate'
        : undefined,
  };
};

const scoreOccasion = (outfit: RecommendedOutfit, context: RecommendationContext): Dimension => {
  const profile = evaluateOccasionProfile(outfit, context);
  if (profile.profile)
    return {
      value: profile.value,
      reason: profile.satisfied ? `Passed ${profile.profile} profile` : undefined,
    };
  const occasion = context.occasion?.toLowerCase();
  const targets = unique([
    ...(occasion ? (OCCASION_STYLES[occasion] ?? []) : []),
    ...(context.desiredStyles ?? []).map((value) => value.toLowerCase()),
  ]);
  if (!targets.length) return { value: 0.5 };
  const styledMainItems = coreItems(outfit)
    .filter((item) => category(item) !== 'shoes')
    .map(getStyles)
    .filter((styles) => styles.length);
  if (!styledMainItems.length) return { value: 0.5 };
  let value = average(
    styledMainItems.map((styles) =>
      Math.max(
        ...styles.map((style) =>
          targets.some((target) => target === style || shareStyleFamily(target, style)) ? 1 : 0.2,
        ),
      ),
    ),
  );
  const mainStyles = unique(styledMainItems.flat());
  if (occasion === 'beach' && mainStyles.some((style) => ['business', 'going out'].includes(style)))
    value = Math.min(value, 0.1);
  if (occasion === 'work' && mainStyles.some((style) => ['beachy', 'going out'].includes(style)))
    value = Math.min(value, 0.15);
  if (
    ['university', 'errands'].includes(occasion || '') &&
    mainStyles.some((style) => ['elegant', 'going out'].includes(style)) &&
    !targets.includes('elegant')
  )
    value = Math.min(value, 0.35);
  return { value, reason: value >= 0.8 && occasion ? `Suited to ${occasion}` : undefined };
};

const scoreShoes = (outfit: RecommendedOutfit, context: RecommendationContext): Dimension => {
  const occasion = context.occasion?.toLowerCase();
  const type = subtype(outfit.shoes);
  const heel = normalizeHeelHeight(outfit.shoes.heel_height);
  const preferred: Record<string, string[]> = {
    university: ['sneakers', 'ballet flats', 'loafers', 'boots'],
    errands: ['sneakers', 'ballet flats', 'loafers'],
    casual: ['sneakers', 'ballet flats', 'loafers', 'sandals'],
    beach: ['sandals', 'flip flops', 'ballet flats'],
    work: ['loafers', 'ballet flats', 'heels', 'boots'],
    date: ['heels', 'ballet flats', 'boots', 'sandals'],
    dinner: ['heels', 'ballet flats', 'boots', 'loafers', 'sandals'],
    'going out': ['heels', 'boots', 'ballet flats'],
    event: ['heels', 'ballet flats', 'boots'],
  };
  const values: number[] = [];
  if (occasion && type && preferred[occasion])
    values.push(preferred[occasion].includes(type) ? 0.95 : 0.2);
  if (context.weatherIntent === 'rainy' && type)
    values.push(
      isOpenShoe(outfit.shoes) ? 0.05 : ['boots', 'sneakers', 'loafers'].includes(type) ? 1 : 0.65,
    );
  if (
    (context.weatherIntent === 'cold' ||
      (context.temperatureC !== undefined && context.temperatureC < 12)) &&
    type
  )
    values.push(type === 'boots' ? 1 : isOpenShoe(outfit.shoes) ? 0.05 : 0.6);
  if (heel && occasion) {
    const formal = ['work', 'date', 'dinner', 'going out', 'event'].includes(occasion);
    values.push(
      formal && ['mid heel', 'high heel'].includes(heel)
        ? 0.8
        : ['casual', 'university', 'errands'].includes(occasion) &&
            ['flat', 'low heel'].includes(heel)
          ? 0.8
          : 0.55,
    );
  }
  if (!values.length) return { value: 0.5 };
  const value = average(values);
  return { value, reason: value >= 0.82 ? 'Practical shoe choice' : undefined };
};

const scoreLayering = (outfit: RecommendedOutfit, context: RecommendationContext): Dimension => {
  const layers = [outfit.jacket, outfit.knitwearLayer].filter(Boolean) as ClothingItem[];
  if (!layers.length)
    return temperatureTarget(context) !== undefined && temperatureTarget(context)! >= 3
      ? { value: 0.2 }
      : { value: 0.5 };
  if (!outfit.top && !outfit.dress) return { value: 0.3 };
  const base = outfit.top ?? outfit.dress!;
  if (isHeavy(base) && layers.some(isHeavy)) return { value: 0.05 };
  if (
    ['hoodie', 'sweater'].includes(subtype(base)) &&
    layers.some((item) => ['cardigan', 'hoodie', 'sweater'].includes(subtype(item)))
  )
    return { value: 0.05 };
  const goodPair =
    (['t-shirt', 'tank top'].includes(subtype(base)) &&
      layers.some((item) => ['jacket', 'cardigan'].includes(subtype(item)))) ||
    (subtype(base) === 'blouse' && layers.some((item) => subtype(item) === 'blazer'));
  const target = temperatureTarget(context);
  const value = goodPair
    ? 0.95
    : target !== undefined && target >= 2.8
      ? 0.88
      : target !== undefined && target <= 1.6
        ? 0.15
        : 0.62;
  return { value, reason: value >= 0.85 ? 'Purposeful layering' : undefined };
};

const scoreOutfit = (
  outfit: RecommendedOutfit,
  context: RecommendationContext,
  colorCache: PairCache,
  styleCache: PairCache,
): RecommendedOutfit => {
  const color = scoreColor(outfit, colorCache);
  const proportion = scoreProportion(outfit, context);
  const pattern = scorePatternStatement(outfit);
  const style = scoreStyle(outfit, styleCache);
  const weather = scoreWeather(outfit, context);
  const occasion = scoreOccasion(outfit, context);
  const shoes = scoreShoes(outfit, context);
  const layering = scoreLayering(outfit, context);
  const profile = evaluateOccasionProfile(outfit, context);
  const scoreBreakdown = {
    structure: 15,
    color: color.value * 15,
    proportion: proportion.value * 10,
    pattern: pattern.value * 10,
    style: style.value * 10,
    weather: weather.value * 20,
    occasion: occasion.value * 10,
    shoes: shoes.value * 7,
    layering: layering.value * 8,
  };
  const score = Object.values(scoreBreakdown).reduce((sum, value) => sum + value, 0);
  return {
    ...outfit,
    score: Math.round(score * 10) / 10,
    scoreBreakdown: Object.fromEntries(
      Object.entries(scoreBreakdown).map(([key, value]) => [key, Math.round(value * 10) / 10]),
    ) as unknown as RecommendationScoreBreakdown,
    rejectedReasons: [],
    occasionProfileApplied: profile.profile,
    occasionProfileSatisfied: profile.satisfied,
    occasionValidationNotes: profile.notes,
    occasionProfileBonuses: profile.bonuses,
    occasionProfilePenalties: profile.penalties,
    reasons: unique(
      [
        color.reason,
        proportion.reason,
        pattern.reason,
        style.reason,
        weather.reason,
        occasion.reason,
        shoes.reason,
        layering.reason,
      ].filter((value): value is string => Boolean(value)),
    ),
  };
};

const optionalAffinity = (
  anchor: ClothingItem,
  optional: ClothingItem,
  context: RecommendationContext,
  colorCache: PairCache,
  styleCache: PairCache,
) => {
  const key = [anchor.id, optional.id].sort().join('|');
  if (!colorCache.has(key)) colorCache.set(key, compareColors(anchor, optional));
  if (!styleCache.has(key)) styleCache.set(key, compareStyles(anchor, optional));
  const known = [colorCache.get(key), styleCache.get(key)].filter(
    (value): value is number => value !== undefined,
  );
  let value = average(known);
  const layer = ['jackets-coats', 'knitwear'].includes(category(optional));
  const target = temperatureTarget(context);
  if (layer && target !== undefined) value += target >= 3 ? 0.25 : target <= 1.6 ? -0.35 : 0;
  if (layer && context.occasion?.toLowerCase() === 'beach') value -= 0.4;
  return clamp(value);
};
const rankOptional = (
  anchor: ClothingItem,
  options: ClothingItem[],
  context: RecommendationContext,
  colorCache: PairCache,
  styleCache: PairCache,
) =>
  options
    .map((item) => ({
      item,
      affinity: optionalAffinity(anchor, item, context, colorCache, styleCache),
    }))
    .sort((a, b) => b.affinity - a.affinity || a.item.id.localeCompare(b.item.id));

const diversitySelect = (ranked: RecommendedOutfit[], limit: number) => {
  const weights = (outfit: RecommendedOutfit) =>
    new Map<string, number>([
      ...(outfit.top ? [[outfit.top.id, 3] as [string, number]] : []),
      ...(outfit.bottom ? [[outfit.bottom.id, 3] as [string, number]] : []),
      ...(outfit.dress ? [[outfit.dress.id, 6] as [string, number]] : []),
      [outfit.shoes.id, 1],
      ...(outfit.bag ? [[outfit.bag.id, 0.4] as [string, number]] : []),
      ...(outfit.jacket ? [[outfit.jacket.id, 1] as [string, number]] : []),
      ...(outfit.knitwearLayer ? [[outfit.knitwearLayer.id, 1] as [string, number]] : []),
      ...outfit.accessories.map((item) => [item.id, 0.25] as [string, number]),
    ]);
  const total = (weight: Map<string, number>) =>
    [...weight.values()].reduce((sum, value) => sum + value, 0);
  // A big closet has tens of thousands of candidates, so each one is weighed once and
  // remembers its closest match among the selected looks.
  const remaining = ranked.map((outfit) => {
    const weight = weights(outfit);
    return { outfit, weight, total: total(weight), overlap: 0 };
  });
  type Candidate = (typeof remaining)[number];
  const similarity = (a: Candidate, b: Candidate) => {
    let shared = 0;
    for (const [id, weight] of a.weight) {
      const other = b.weight.get(id);
      if (other !== undefined) shared += Math.min(weight, other);
    }
    const smaller = Math.min(a.total, b.total);
    return smaller ? shared / smaller : 0;
  };
  const selected: RecommendedOutfit[] = [];
  while (selected.length < limit && remaining.length) {
    let bestIndex = 0;
    let bestScore = Number.NEGATIVE_INFINITY;
    remaining.forEach((candidate, index) => {
      const adjusted = candidate.outfit.score - candidate.overlap * 22;
      if (adjusted > bestScore) {
        bestScore = adjusted;
        bestIndex = index;
      }
    });
    const [chosen] = remaining.splice(bestIndex, 1);
    selected.push(chosen.outfit);
    for (const candidate of remaining) {
      candidate.overlap = Math.max(candidate.overlap, similarity(candidate, chosen));
    }
  }
  return selected;
};

const emptyCandidate = (core: CoreOutfit): RecommendedOutfit => ({
  ...core,
  accessories: [],
  score: 0,
  reasons: [],
  rejectedReasons: [],
  occasionProfileSatisfied: true,
  occasionValidationNotes: [],
  occasionProfileBonuses: [],
  occasionProfilePenalties: [],
  scoreBreakdown: {
    structure: 0,
    color: 0,
    proportion: 0,
    pattern: 0,
    style: 0,
    weather: 0,
    occasion: 0,
    shoes: 0,
    layering: 0,
  },
});

export const generateOutfits = (
  items: ClothingItem[],
  limit = 10,
  context: RecommendationContext = {},
): RecommendedOutfit[] => {
  const tops = items.filter((item) => ['tops', 'knitwear'].includes(category(item)));
  const bottoms = items.filter((item) => category(item) === 'bottoms');
  const dresses = items.filter((item) => category(item) === 'dresses');
  const shoes = items.filter((item) => category(item) === 'shoes');
  const bags = items.filter((item) => category(item) === 'bags');
  const jackets = items.filter((item) => category(item) === 'jackets-coats');
  const knitwear = items.filter((item) => category(item) === 'knitwear');
  const accessories = items.filter((item) => category(item) === 'accessories');
  if (!shoes.length) return [];

  const cores: CoreOutfit[] = [];
  for (const top of tops)
    for (const bottom of bottoms)
      for (const shoe of shoes) {
        const core = { top, bottom, shoes: shoe };
        if (!validateCore(core, context).length) cores.push(core);
      }
  for (const dress of dresses)
    for (const shoe of shoes) {
      const core = { dress, shoes: shoe };
      if (!validateCore(core, context).length) cores.push(core);
    }

  const colorCache: PairCache = new Map();
  const styleCache: PairCache = new Map();
  const optionalCache = new Map<string, ClothingItem[]>();
  const candidates: RecommendedOutfit[] = [];

  for (const core of cores) {
    const anchor = core.top ?? core.dress!;
    const cacheOptions = (kind: string, options: ClothingItem[]) => {
      const key = `${kind}:${anchor.id}`;
      if (!optionalCache.has(key))
        optionalCache.set(
          key,
          rankOptional(anchor, options, context, colorCache, styleCache).map(({ item }) => item),
        );
      return optionalCache.get(key)!;
    };
    const layerOptions = [
      undefined,
      ...cacheOptions('jacket', jackets).slice(0, 2),
      ...cacheOptions(
        'knitwear',
        knitwear.filter((item) => item.id !== anchor.id),
      ).slice(0, 2),
    ];
    let best: RecommendedOutfit | undefined;
    for (const layer of layerOptions) {
      const trial = emptyCandidate({ ...core });
      if (layer) {
        if (category(layer) === 'jackets-coats') trial.jacket = layer;
        else trial.knitwearLayer = layer;
      }
      const rejected = validateCandidate(trial, context);
      if (rejected.length) continue;
      const scored = scoreOutfit(trial, context, colorCache, styleCache);
      if (!best || scored.score > best.score) best = scored;
    }
    if (!best) continue;

    const target = temperatureTarget(context);
    if (target !== undefined && target >= 4 && best.jacket && !best.knitwearLayer) {
      const knit = cacheOptions(
        'knitwear',
        knitwear.filter((item) => item.id !== anchor.id),
      ).find((item) => !isHeavy(anchor) && !isHeavy(item));
      if (knit) {
        const layered = { ...best, knitwearLayer: knit };
        if (!validateCandidate(layered, context).length) {
          const scored = scoreOutfit(layered, context, colorCache, styleCache);
          if (scored.score > best.score) best = scored;
        }
      }
    }

    const tryOptional = (addition: Partial<RecommendedOutfit>) => {
      const trial = { ...best!, ...addition };
      if (validateCandidate(trial, context).length) return;
      const scored = scoreOutfit(trial, context, colorCache, styleCache);
      if (scored.score > best!.score) best = scored;
    };
    const shoeKey = `bag:${core.shoes.id}`;
    if (!optionalCache.has(shoeKey))
      optionalCache.set(
        shoeKey,
        rankOptional(core.shoes, bags, context, colorCache, styleCache).map(({ item }) => item),
      );
    const bag = optionalCache.get(shoeKey)![0];
    if (bag && optionalAffinity(core.shoes, bag, context, colorCache, styleCache) >= 0.72)
      tryOptional({ bag });

    for (const accessory of cacheOptions('accessory', accessories).slice(0, 3)) {
      if (best.accessories.length >= 2) break;
      if (!canAddAccessory(best.accessories, accessory)) continue;
      if (optionalAffinity(anchor, accessory, context, colorCache, styleCache) >= 0.74) {
        tryOptional({ accessories: [...best.accessories, accessory] });
      }
    }
    candidates.push(best);
  }

  const profileQualified =
    profileFor(context) && candidates.some((candidate) => candidate.occasionProfileSatisfied)
      ? candidates.filter((candidate) => candidate.occasionProfileSatisfied)
      : candidates;
  const strictCandidates =
    profileFor(context) === 'beach' &&
    context.temperatureC !== undefined &&
    context.temperatureC >= 30 &&
    profileQualified.some(
      (candidate) =>
        !candidate.bottom || !['pants', 'jeans', 'leggings'].includes(subtype(candidate.bottom)),
    )
      ? profileQualified.filter(
          (candidate) =>
            !candidate.bottom ||
            !['pants', 'jeans', 'leggings'].includes(subtype(candidate.bottom)),
        )
      : profileQualified;
  strictCandidates.sort(
    (a, b) =>
      b.score - a.score ||
      outfitItems(a)
        .map((item) => item.id)
        .join('|')
        .localeCompare(
          outfitItems(b)
            .map((item) => item.id)
            .join('|'),
        ),
  );
  const qualityFloor = strictCandidates.length ? strictCandidates[0].score - 12 : 0;
  return diversitySelect(
    strictCandidates.filter((candidate) => candidate.score >= qualityFloor),
    limit,
  );
};
